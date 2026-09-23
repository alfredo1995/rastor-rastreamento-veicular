// Funil de Vendas (Pipeline) - CRUD de leads + transicao de estagio +
// conversao lead-cliente + metricas do funil.
//
// Estagios: novo -> qualificado -> proposta -> negociacao -> ganho/perdido

import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { mesesAtras } from '../../core/dates.js'
import { contem } from '../../core/busca.js'
import { criarNaTransacao as criarClienteNaTransacao } from '../clients/clients.service.js'
import { motivoDeDocumentoInvalido } from '../../core/documento.js'
import { exigirUsuarioDoTenant } from '../../core/vinculos.js'

export const leadsRouter = Router()
leadsRouter.use('/leads', requireAuth, requireTenant, requireProfile('admin', 'supervisor', 'vendedor'))

const ESTAGIO = z.enum(['novo', 'qualificado', 'proposta', 'negociacao', 'ganho', 'perdido'])
const ORIGEM = z.enum(['site', 'whatsapp', 'indicacao', 'instagram', 'google_ads', 'facebook_ads', 'telefone', 'outdoor', 'outros'])
const MOTIVO_PERDA = z.enum(['preco', 'sem_interesse', 'concorrente', 'sem_contato', 'plano_nao_serve', 'outros'])

const ESTAGIOS_VALIDOS = ['novo', 'qualificado', 'proposta', 'negociacao', 'ganho', 'perdido'] as const

/**
 * Quem esta convertendo — vai para a linha de historico do cliente.
 *
 * Recusa em vez de cair para zero: `client_status_history.user_id` nao tem
 * chave estrangeira, entao um zero entraria calado e o historico passaria a
 * dizer que a conversao foi feita por um usuario que nao existe. `requireAuth`
 * sempre preenche isto, entao a recusa e uma rede, nao um caminho.
 */
function usuarioAtual(req: { auth?: { userId?: number } }): number {
  if (!req.auth?.userId) throw errors.forbidden('Usuario nao identificado.')
  return req.auth.userId
}

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

function toBigIntOrNull(v: unknown): bigint | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return null
  return BigInt(n)
}

/**
 * Lead aberto PELO vendedor e dele. A lista de responsaveis da tela vem de
 * `/users`, que o vendedor nao le — sem isto o lead nascia sem dono e, na
 * conversao, o cliente tambem (22/09/2026). Fora de `POST /leads` para nao
 * engordar uma funcao que ja passa do teto de complexidade.
 */
function responsavelDoLead(
  req: { auth?: { perfil?: string; userId?: number } },
  informado: number | string | null | undefined,
): number | string | null | undefined {
  if (req.auth?.perfil === 'vendedor' && !informado) return req.auth.userId
  return informado
}

const baseSchema = z.object({
  nome: z.string().min(1).max(255),
  // Mesma conferencia do cadastro de cliente, e pelo mesmo motivo: a conversao
  // do lead COPIA `cpf_cnpj` para `clients` sem passar pela validacao de la
  // (ver a criacao em `converter`). Sem esta linha, o lead seria a porta dos
  // fundos para o documento errado que o gateway recusa meses depois.
  // Vazio continua passando — lead novo quase sempre nasce sem documento.
  cpf_cnpj: z
    .string()
    .max(20)
    .optional()
    .nullable()
    .superRefine((v, ctx) => {
      const motivo = motivoDeDocumentoInvalido(v)
      if (motivo) ctx.addIssue({ code: z.ZodIssueCode.custom, message: motivo })
    }),
  telefone: z.string().max(20).optional().nullable(),
  whatsapp: z.string().max(20).optional().nullable(),
  email: z.string().max(255).optional().nullable(),
  email_secundario: z.string().max(255).optional().nullable(),
  endereco: z.string().max(255).optional().nullable(),
  cidade: z.string().max(255).optional().nullable(),
  estado: z.string().max(2).optional().nullable(),
  cep: z.string().max(10).optional().nullable(),
  veiculo_modelo: z.string().max(255).optional().nullable(),
  veiculo_marca: z.string().max(100).optional().nullable(),
  veiculo_ano: z.string().max(4).optional().nullable(),
  veiculo_quantidade: z.union([z.number(), z.string()]).optional(),
  veiculo_placa: z.string().max(10).optional().nullable(),
  plano: z.string().max(255).optional().nullable(),
  vendedor_id: z.union([z.number(), z.string()]).optional().nullable(),
  estagio: ESTAGIO.optional(),
  origem: ORIGEM.optional().nullable(),
  valor_estimado: z.union([z.number(), z.string()]).optional(),
  observacao: z.string().optional().nullable(),
  proxima_acao: z.string().optional().nullable(),
})

// ============================================================
// GET /leads (lista com filtros)
// ============================================================
leadsRouter.get('/leads', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const estagio = typeof req.query.estagio === 'string' && (ESTAGIOS_VALIDOS as readonly string[]).includes(req.query.estagio) ? req.query.estagio : null
    const origem = typeof req.query.origem === 'string' ? req.query.origem : null
    const search = typeof req.query.search === 'string' ? req.query.search : null

    const where: Prisma.client_leadsWhereInput = { tenant_id: tenantId }
    if (estagio) where.estagio = estagio
    if (origem) where.origem = origem
    if (search) {
      where.OR = [
        { nome: contem(search) },
        { cpf_cnpj: contem(search) },
        { telefone: contem(search) },
        { email: contem(search) },
      ]
    }

    const items = await prisma.client_leads.findMany({
      where,
      orderBy: [{ proxima_acao: 'asc' }, { id: 'desc' }],
      take: 500,
    })

    // counts por estagio (sempre todos do tenant, ignora filtros aplicados)
    const counts = await prisma.$queryRaw<Array<{ estagio: string; qtd: bigint; total: unknown }>>`
      SELECT estagio, COUNT(*) AS qtd, COALESCE(SUM(valor_estimado), 0) AS total
      FROM client_leads WHERE tenant_id = ${tenantId}
      GROUP BY estagio
    `
    const stageCounts: Record<string, { qtd: number; total: number }> = {}
    for (const e of ESTAGIOS_VALIDOS) stageCounts[e] = { qtd: 0, total: 0 }
    for (const row of counts) {
      stageCounts[row.estagio] = { qtd: Number(row.qtd), total: Number(row.total ?? 0) }
    }

    res.json({ success: true, data: items, meta: { stageCounts, total: items.length } })
  } catch (e) { next(e) }
})

// ============================================================
// GET /leads/funnel (metricas agregadas)
// ============================================================
leadsRouter.get('/leads/funnel', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const meses = z.coerce.number().int().min(1).max(24).default(3).safeParse(req.query.meses)
    const m = meses.success ? meses.data : 3

    const [byStage, byOrigem, bySeller, conversao] = await Promise.all([
      // Por estagio (qtd + valor)
      prisma.$queryRaw<Array<{ estagio: string; qtd: bigint; total: unknown }>>`
        SELECT estagio, COUNT(*) AS qtd, COALESCE(SUM(valor_estimado), 0) AS total
        FROM client_leads
        WHERE tenant_id = ${tenantId}
          AND created_at >= ${mesesAtras(m)}
        GROUP BY estagio
      `,
      // Por origem (qtd, ganhos, taxa conversao)
      prisma.$queryRaw<Array<{ origem: string | null; qtd: bigint; ganhos: bigint }>>`
        SELECT origem, COUNT(*) AS qtd,
               SUM(CASE WHEN estagio = 'ganho' THEN 1 ELSE 0 END) AS ganhos
        FROM client_leads
        WHERE tenant_id = ${tenantId}
          AND created_at >= ${mesesAtras(m)}
        GROUP BY origem
        ORDER BY qtd DESC
      `,
      // Por vendedor
      prisma.$queryRaw<Array<{ vendedor_id: bigint | null; vendedor_nome: string | null; qtd: bigint; ganhos: bigint; total: unknown }>>`
        SELECT cl.vendedor_id, u.nome AS vendedor_nome,
               COUNT(*) AS qtd,
               SUM(CASE WHEN cl.estagio = 'ganho' THEN 1 ELSE 0 END) AS ganhos,
               COALESCE(SUM(CASE WHEN cl.estagio = 'ganho' THEN cl.valor_estimado ELSE 0 END), 0) AS total
        FROM client_leads cl
        LEFT JOIN users u ON u.id = cl.vendedor_id AND u.tenant_id = cl.tenant_id
        WHERE cl.tenant_id = ${tenantId}
          AND cl.created_at >= ${mesesAtras(m)}
        GROUP BY cl.vendedor_id, u.nome
        ORDER BY qtd DESC
      `,
      // Conversao geral
      prisma.$queryRaw<Array<{ total: bigint; ganhos: bigint; perdidos: bigint; em_andamento: bigint }>>`
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN estagio = 'ganho' THEN 1 ELSE 0 END) AS ganhos,
               SUM(CASE WHEN estagio = 'perdido' THEN 1 ELSE 0 END) AS perdidos,
               SUM(CASE WHEN estagio NOT IN ('ganho','perdido') THEN 1 ELSE 0 END) AS em_andamento
        FROM client_leads
        WHERE tenant_id = ${tenantId}
          AND created_at >= ${mesesAtras(m)}
      `,
    ])

    const stages: Record<string, { qtd: number; total: number }> = {}
    for (const e of ESTAGIOS_VALIDOS) stages[e] = { qtd: 0, total: 0 }
    for (const r of byStage) stages[r.estagio] = { qtd: Number(r.qtd), total: Number(r.total ?? 0) }

    const conv = conversao[0]
    const totalLeads = Number(conv?.total ?? 0)
    const totalGanhos = Number(conv?.ganhos ?? 0)
    const totalPerdidos = Number(conv?.perdidos ?? 0)
    const totalAndamento = Number(conv?.em_andamento ?? 0)
    const fechados = totalGanhos + totalPerdidos
    const winRate = fechados > 0 ? Math.round((totalGanhos / fechados) * 1000) / 10 : 0
    const conversaoTotal = totalLeads > 0 ? Math.round((totalGanhos / totalLeads) * 1000) / 10 : 0

    success(res, {
      meses: m,
      stages,
      por_origem: byOrigem.map((r) => ({
        origem: r.origem ?? '-',
        qtd: Number(r.qtd),
        ganhos: Number(r.ganhos),
        taxa_conv_pct: Number(r.qtd) > 0 ? Math.round((Number(r.ganhos) / Number(r.qtd)) * 1000) / 10 : 0,
      })),
      por_vendedor: bySeller.map((r) => ({
        vendedor_id: r.vendedor_id ? Number(r.vendedor_id) : null,
        vendedor_nome: r.vendedor_nome ?? 'Sem vendedor',
        qtd: Number(r.qtd),
        ganhos: Number(r.ganhos),
        valor_ganho: Number(r.total ?? 0),
        taxa_conv_pct: Number(r.qtd) > 0 ? Math.round((Number(r.ganhos) / Number(r.qtd)) * 1000) / 10 : 0,
      })),
      total_leads: totalLeads,
      ganhos: totalGanhos,
      perdidos: totalPerdidos,
      em_andamento: totalAndamento,
      win_rate_pct: winRate,
      conversao_total_pct: conversaoTotal,
    })
  } catch (e) { next(e) }
})

// ============================================================
// GET /leads/:id
// ============================================================
leadsRouter.get('/leads/:id', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const lead = await prisma.client_leads.findFirst({ where: { id, tenant_id: tenantId } })
    if (!lead) throw errors.notFound('Lead nao encontrado.')
    success(res, lead)
  } catch (e) { next(e) }
})

// ============================================================
// POST /leads
// ============================================================
leadsRouter.post('/leads', async (req, res, next) => {
  try {
    const input = baseSchema.parse(req.body)
    const tenantId = BigInt(tid(req))
    input.vendedor_id = responsavelDoLead(req, input.vendedor_id)
    // O responsavel do funil e um `users`, e vinha do corpo sem dono
    // conferido. A listagem resolve o nome por JOIN — oraculo enumeravel.
    await exigirUsuarioDoTenant(input.vendedor_id, tenantId)
    const lead = await prisma.client_leads.create({
      data: {
        tenant_id: tenantId,
        nome: input.nome,
        cpf_cnpj: input.cpf_cnpj ?? null,
        telefone: input.telefone ?? null,
        whatsapp: input.whatsapp ?? null,
        email: input.email ?? null,
        email_secundario: input.email_secundario ?? null,
        endereco: input.endereco ?? null,
        cidade: input.cidade ?? null,
        estado: input.estado ?? null,
        cep: input.cep ?? null,
        veiculo_modelo: input.veiculo_modelo ?? null,
        veiculo_marca: input.veiculo_marca ?? null,
        veiculo_ano: input.veiculo_ano ?? null,
        veiculo_quantidade: Number(input.veiculo_quantidade ?? 1),
        veiculo_placa: input.veiculo_placa ?? null,
        plano: input.plano ?? null,
        vendedor_id: toBigIntOrNull(input.vendedor_id),
        estagio: input.estagio ?? 'novo',
        origem: input.origem ?? null,
        valor_estimado: Number(input.valor_estimado ?? 0),
        observacao: input.observacao ?? null,
        proxima_acao: input.proxima_acao ? new Date(input.proxima_acao) : null,
        status: input.estagio === 'ganho' ? 'convertido' : input.estagio === 'perdido' ? 'descartado' : 'novo',
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    success(res, lead, 'Lead cadastrado.', 201)
  } catch (e) { next(e) }
})

// ============================================================
// PUT /leads/:id
// ============================================================
leadsRouter.put('/leads/:id', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const exists = await prisma.client_leads.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } })
    if (!exists) throw errors.notFound('Lead nao encontrado.')

    const input = baseSchema.partial().parse(req.body ?? {})
    const data: Record<string, unknown> = { updated_at: new Date() }
    for (const f of ['nome', 'cpf_cnpj', 'telefone', 'whatsapp', 'email', 'email_secundario',
                     'endereco', 'cidade', 'estado', 'cep',
                     'veiculo_modelo', 'veiculo_marca', 'veiculo_ano', 'veiculo_placa',
                     'plano', 'estagio', 'origem', 'observacao'] as const) {
      if (f in input) data[f] = input[f]
    }
    if ('veiculo_quantidade' in input && input.veiculo_quantidade !== undefined) data.veiculo_quantidade = Number(input.veiculo_quantidade)
    if ('valor_estimado' in input && input.valor_estimado !== undefined) data.valor_estimado = Number(input.valor_estimado)
    if ('vendedor_id' in input) {
      await exigirUsuarioDoTenant(input.vendedor_id, BigInt(tid(req)))
      data.vendedor_id = toBigIntOrNull(input.vendedor_id)
    }
    if ('proxima_acao' in input) data.proxima_acao = input.proxima_acao ? new Date(input.proxima_acao) : null
    if ('estagio' in input) {
      data.status = input.estagio === 'ganho' ? 'convertido' : input.estagio === 'perdido' ? 'descartado' : 'novo'
    }

    const lead = await prisma.client_leads.update({ where: { id }, data })
    success(res, lead, 'Lead atualizado.')
  } catch (e) { next(e) }
})

// ============================================================
// POST /leads/:id/transition - move estagio
// ============================================================
const transitionSchema = z.object({
  estagio: ESTAGIO,
  motivo_perda: MOTIVO_PERDA.optional().nullable(),
  motivo_detalhe: z.string().optional().nullable(),
})

leadsRouter.post('/leads/:id/transition', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const exists = await prisma.client_leads.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } })
    if (!exists) throw errors.notFound('Lead nao encontrado.')
    const input = transitionSchema.parse(req.body ?? {})

    const data: Record<string, unknown> = {
      estagio: input.estagio,
      status: input.estagio === 'ganho' ? 'convertido' : input.estagio === 'perdido' ? 'descartado' : 'novo',
      updated_at: new Date(),
    }
    if (input.estagio === 'perdido') {
      data.motivo_perda = input.motivo_perda ?? null
      data.motivo_detalhe = input.motivo_detalhe ?? null
    }
    if (input.estagio === 'ganho') {
      data.data_conversao = new Date()
    }

    const lead = await prisma.client_leads.update({ where: { id }, data })
    success(res, lead, 'Estagio atualizado.')
  } catch (e) { next(e) }
})

// ============================================================
// POST /leads/:id/convert - converte em client (cria registro em clients)
// ============================================================
leadsRouter.post('/leads/:id/convert', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const lead = await prisma.client_leads.findFirst({ where: { id, tenant_id: tenantId } })
    if (!lead) throw errors.notFound('Lead nao encontrado.')
    if (lead.client_id) {
      const existing = await prisma.clients.findFirst({ where: { id: lead.client_id, tenant_id: tenantId } })
      if (existing) {
        success(res, { client: existing, lead }, 'Lead ja convertido.')
        return
      }
    }

    // ─── UMA TRANSACAO, E O MESMO CADASTRO DE CLIENTE DE SEMPRE ────────
    //
    // Eram duas escritas soltas: criava o cliente, depois marcava o lead. Se a
    // segunda falhasse, o cliente existia e o lead continuava aberto — e
    // converter de novo criaria um SEGUNDO cliente para a mesma pessoa, porque
    // a guarda de "ja convertido" depende justamente do `client_id` que a
    // escrita perdida gravaria.
    //
    // E o cliente nascia PIOR do que pelo cadastro normal: sem codigo de
    // indicacao (a pagina publica `/portal/indique/:code` depende dele), sem
    // linha de historico e sem o registro da venda do vendedor que trouxe o
    // negocio. Agora passa por `clients.service.criarNaTransacao`, que e o
    // mesmo caminho do cadastro — inclusive os padroes comerciais da empresa.
    const client = await prisma.$transaction(async (tx) => {
      const criado = await criarClienteNaTransacao(tx, {
        nome: lead.nome,
        cpf_cnpj: lead.cpf_cnpj ?? undefined,
        telefone: lead.telefone ?? undefined,
        whatsapp: lead.whatsapp ?? undefined,
        email: lead.email ?? undefined,
        endereco: lead.endereco ?? undefined,
        cidade: lead.cidade ?? undefined,
        estado: lead.estado ?? undefined,
        cep: lead.cep ?? undefined,
        valor_mensal: lead.valor_estimado ?? undefined,
        vendedor_id: lead.vendedor_id ?? undefined,
        modelo_contrato: lead.plano ?? undefined,
        tipo_cadastro: 'completo',
      }, Number(tenantId), usuarioAtual(req))

      await tx.client_leads.update({
        where: { id },
        data: {
          estagio: 'ganho',
          status: 'convertido',
          client_id: criado.id,
          data_conversao: new Date(),
          updated_at: new Date(),
        },
      })

      return criado
    })

    success(res, { client, lead_id: Number(id), client_id: Number(client.id) }, 'Lead convertido em cliente.', 201)
  } catch (e) { next(e) }
})

// ============================================================
// DELETE /leads/:id
// ============================================================
leadsRouter.delete('/leads/:id', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const removidos = await prisma.client_leads.deleteMany({ where: { id, tenant_id: tenantId } })
    // 404 quando nada foi apagado: id inexistente OU de outra empresa, com a
    // mesma resposta. Antes devolvia 200 "removido" sem ter removido nada.
    if (removidos.count === 0) throw errors.notFound('Registro nao encontrado.')
    success(res, null, 'Lead removido.')
  } catch (e) { next(e) }
})
