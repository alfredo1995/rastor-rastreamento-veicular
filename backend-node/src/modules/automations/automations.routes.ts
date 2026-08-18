import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { maybeDecrypt } from '../../core/crypto.js'
import { hojeComoDia, somarDias, formatarDia, diasDeAtraso } from '../../core/dates.js'
import { env } from '../../config/env.js'
import { WhatsAppService } from '../../services/whatsapp/whatsapp-service.js'

export const automationsRouter = Router()
automationsRouter.use('/automations', requireAuth, requireTenant, requireProfile('admin'))

function tid(req: { auth?: { tenantId: number | null; userId: number } }): { tenantId: number; userId: number } {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return { tenantId: req.auth.tenantId, userId: req.auth.userId }
}

function fmtMoney(n: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
// `vencimento` e coluna DATE, ancorada em meia-noite UTC. toLocaleDateString
// reinterpreta esse instante no fuso local e, a oeste de UTC, mostra o dia
// ANTERIOR — a mensagem enviada ao cliente saia com a data errada.
const fmtDate = formatarDia

// POST /automations/block-overdue
automationsRouter.post('/automations/block-overdue', async (req, res, next) => {
  try {
    const { tenantId, userId } = tid(req)
    const dias = Number((req.body as Record<string, unknown>)?.dias ?? 15) || 15
    // Corte comparado com a coluna DATE `vencimento`: precisa ser um dia civil
    // ancorado em UTC. Com meia-noite local, o limite escorregava e faturas do
    // dia de fronteira entravam na lista de bloqueio um dia antes.
    const corte = somarDias(hojeComoDia(), -dias)

    const clientes = await prisma.$queryRaw<Array<{ id: bigint; nome: string; telefone: string | null; faturas_atrasadas: bigint; vencimento_mais_antigo: Date | null }>>`
      SELECT c.id, c.nome, c.telefone,
             COUNT(inv.id) AS faturas_atrasadas,
             MIN(inv.vencimento) AS vencimento_mais_antigo
      FROM clients c
      JOIN invoices inv ON inv.client_id = c.id AND inv.tenant_id = c.tenant_id
      WHERE c.tenant_id = ${BigInt(tenantId)} AND c.status = 'ativo'
        AND inv.status = 'pendente' AND inv.vencimento < ${corte}
      GROUP BY c.id, c.nome, c.telefone
    `

    let bloqueados = 0
    for (const cli of clientes) {
      await prisma.$transaction([
        prisma.clients.update({
          where: { id: cli.id },
          data: { status: 'inadimplente', updated_at: new Date() },
        }),
        prisma.client_status_history.create({
          data: {
            tenant_id: BigInt(tenantId),
            client_id: cli.id,
            user_id: BigInt(userId),
            status_anterior: 'ativo',
            status_novo: 'inadimplente',
            motivo: `Bloqueio automatico: ${Number(cli.faturas_atrasadas)} fatura(s) vencida(s) ha mais de ${dias} dias`,
            created_at: new Date(),
          },
        }),
      ])
      bloqueados++
    }

    success(res, {
      bloqueados,
      dias_tolerancia: dias,
      clientes: clientes.map((c) => ({ ...c, id: Number(c.id), faturas_atrasadas: Number(c.faturas_atrasadas) })),
    }, `Bloqueio automatico: ${bloqueados} cliente(s) marcados como inadimplente.`)
  } catch (e) { next(e) }
})

// POST /automations/generate-invoices
automationsRouter.post('/automations/generate-invoices', async (req, res, next) => {
  try {
    const { tenantId } = tid(req)
    const today = new Date()
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
    const venc = new Date(today.getFullYear(), today.getMonth(), 10)

    const clientes = await prisma.$queryRaw<Array<{ id: bigint; nome: string; valor_mensal: unknown; desconto: unknown; cpf_cnpj: string | null; telefone: string | null }>>`
      SELECT c.id, c.nome, c.valor_mensal, c.desconto, c.cpf_cnpj, c.telefone
      FROM clients c
      WHERE c.tenant_id = ${BigInt(tenantId)} AND c.status = 'ativo' AND c.valor_mensal > 0
        AND c.id NOT IN (
          SELECT inv.client_id FROM invoices inv
          WHERE inv.tenant_id = ${BigInt(tenantId)} AND inv.vencimento >= ${monthStart}
            AND inv.status != 'cancelado'
        )
    `

    let geradas = 0
    for (const c of clientes) {
      const valor = Number(c.valor_mensal ?? 0) - Number(c.desconto ?? 0)
      if (valor <= 0) continue
      await prisma.invoices.create({
        data: {
          tenant_id: BigInt(tenantId),
          client_id: c.id,
          valor,
          vencimento: venc,
          status: 'pendente',
          cpf_cliente: c.cpf_cnpj,
          telefone_cliente: c.telefone,
          recorrente: 1,
          created_at: new Date(),
          updated_at: new Date(),
        },
      })
      geradas++
    }

    success(res, { faturas_geradas: geradas, vencimento: venc.toISOString().slice(0, 10) }, `Geradas ${geradas} fatura(s) recorrente(s).`)
  } catch (e) { next(e) }
})

// POST /automations/notify-overdue
automationsRouter.post('/automations/notify-overdue', async (req, res, next) => {
  try {
    const { tenantId } = tid(req)
    const hoje = hojeComoDia()

    // `DATEDIFF` e exclusivo do MySQL — os dias de atraso passam a ser
    // calculados aqui, com a mesma regra de dia civil do resto do sistema.
    const faturas = await prisma.$queryRaw<Array<{ id: bigint; nome: string; telefone: string | null; invoice_id: bigint; valor: unknown; vencimento: Date }>>`
      SELECT c.id, c.nome, c.telefone, inv.id AS invoice_id, inv.valor, inv.vencimento
      FROM invoices inv
      JOIN clients c ON c.id = inv.client_id
      WHERE inv.tenant_id = ${BigInt(tenantId)} AND inv.status = 'pendente' AND inv.vencimento < ${hoje}
        AND c.telefone IS NOT NULL AND c.telefone != ''
      ORDER BY inv.vencimento ASC
    `

    let enfileiradas = 0
    for (const f of faturas) {
      const valor = Number(f.valor ?? 0)
      const venc = f.vencimento ?? hoje
      const atraso = f.vencimento ? diasDeAtraso(f.vencimento, hoje) : 0
      const texto =
        `Ola ${f.nome}, identificamos que sua fatura no valor de R$ ${fmtMoney(valor)} ` +
        `venceu em ${fmtDate(venc)} (${atraso} dias). ` +
        `Por favor, regularize para evitar suspensao do servico.`
      await prisma.whatsapp_queue.create({
        data: {
          tenant_id: BigInt(tenantId),
          numero: f.telefone ?? '',
          cliente_nome: f.nome,
          texto,
          invoice_id: f.invoice_id,
          status: 'pendente',
          created_at: new Date(),
        },
      })
      enfileiradas++
    }

    success(res, { mensagens_enfileiradas: enfileiradas, faturas_vencidas: faturas.length },
      `${enfileiradas} mensagem(ns) adicionada(s) a fila do WhatsApp.`)
  } catch (e) { next(e) }
})

// POST /automations/notify-due-soon
automationsRouter.post('/automations/notify-due-soon', async (req, res, next) => {
  try {
    const { tenantId } = tid(req)
    const dias = Number((req.body as Record<string, unknown>)?.dias ?? 3) || 3

    const faturas = await prisma.$queryRaw<Array<{ id: bigint; nome: string; telefone: string | null; invoice_id: bigint; valor: unknown; vencimento: Date }>>`
      SELECT c.id, c.nome, c.telefone, inv.id AS invoice_id, inv.valor, inv.vencimento
      FROM invoices inv
      JOIN clients c ON c.id = inv.client_id
      WHERE inv.tenant_id = ${BigInt(tenantId)} AND inv.status = 'pendente'
        AND inv.vencimento BETWEEN ${hojeComoDia()} AND ${somarDias(hojeComoDia(), dias)}
        AND c.telefone IS NOT NULL AND c.telefone != ''
      ORDER BY inv.vencimento ASC
    `

    let enfileiradas = 0
    for (const f of faturas) {
      const valor = Number(f.valor ?? 0)
      const venc = f.vencimento ? new Date(f.vencimento) : new Date()
      const texto =
        `Ola ${f.nome}, lembramos que sua fatura no valor de R$ ${fmtMoney(valor)} ` +
        `vence em ${fmtDate(venc)}. ` +
        `Evite atrasos e mantenha seu servico ativo!`
      await prisma.whatsapp_queue.create({
        data: {
          tenant_id: BigInt(tenantId),
          numero: f.telefone ?? '',
          cliente_nome: f.nome,
          texto,
          invoice_id: f.invoice_id,
          status: 'pendente',
          created_at: new Date(),
        },
      })
      enfileiradas++
    }

    success(res, { mensagens_enfileiradas: enfileiradas, dias_antecedencia: dias },
      `${enfileiradas} lembrete(s) adicionado(s) a fila do WhatsApp.`)
  } catch (e) { next(e) }
})

// POST /automations/process-whatsapp-queue
automationsRouter.post('/automations/process-whatsapp-queue', async (req, res, next) => {
  try {
    const { tenantId } = tid(req)
    const integration = await prisma.tenant_integrations.findFirst({
      where: { tenant_id: BigInt(tenantId), tipo: 'whatsapp', status: 'ativo' },
    })
    if (!integration) throw errors.unprocessable('WhatsApp nao configurado.')

    const apiKey = maybeDecrypt(integration.api_key ?? '', env.APP_KEY)
    let session = 'default'
    try {
      const cfg = integration.config_extra ? JSON.parse(integration.config_extra) : null
      if (cfg && typeof cfg === 'object' && 'session' in cfg && typeof cfg.session === 'string') {
        session = cfg.session
      }
    } catch { /* default */ }

    const wpp = new WhatsAppService(integration.url ?? '', apiKey, session)

    const fila = await prisma.whatsapp_queue.findMany({
      where: { tenant_id: BigInt(tenantId), status: 'pendente' },
      orderBy: { created_at: 'asc' },
      take: 50,
    })

    let enviadas = 0, erros = 0
    for (const m of fila) {
      try {
        const r = await wpp.sendText(m.numero, m.texto)
        if (r.success) {
          await prisma.whatsapp_queue.update({
            where: { id: m.id },
            data: { status: 'enviado', enviado_em: new Date(), updated_at: new Date() },
          })
          enviadas++
        } else {
          throw new Error('HTTP ' + r.http_code)
        }
      } catch {
        await prisma.whatsapp_queue.update({
          where: { id: m.id },
          data: { status: 'erro', updated_at: new Date() },
        })
        erros++
      }
    }

    success(res, { total_fila: fila.length, enviadas, erros }, `Processadas ${enviadas} mensagem(ns), ${erros} erro(s).`)
  } catch (e) { next(e) }
})

// POST /automations/notify-payment
const notifyPaymentSchema = z.object({ invoice_id: z.coerce.number().int().positive() })

automationsRouter.post('/automations/notify-payment', async (req, res, next) => {
  try {
    const { tenantId } = tid(req)
    const input = notifyPaymentSchema.parse(req.body ?? {})

    const rows = await prisma.$queryRaw<Array<{ nome: string; telefone: string | null; valor: unknown; vencimento: Date | null }>>`
      SELECT c.nome, c.telefone, inv.valor, inv.vencimento
      FROM invoices inv JOIN clients c ON c.id = inv.client_id
      WHERE inv.id = ${BigInt(input.invoice_id)} AND inv.tenant_id = ${BigInt(tenantId)}
    `
    const data = rows[0]
    if (!data || !data.telefone) throw errors.unprocessable('Fatura ou telefone nao encontrado.')

    const valor = Number(data.valor ?? 0)
    const texto =
      `Ola ${data.nome}, confirmamos o recebimento do pagamento de R$ ${fmtMoney(valor)} ref. fatura #${input.invoice_id}. Obrigado!`

    await prisma.whatsapp_queue.create({
      data: {
        tenant_id: BigInt(tenantId),
        numero: data.telefone,
        cliente_nome: data.nome,
        texto,
        invoice_id: BigInt(input.invoice_id),
        status: 'pendente',
        created_at: new Date(),
      },
    })

    success(res, null, 'Notificacao de pagamento enfileirada.')
  } catch (e) { next(e) }
})
