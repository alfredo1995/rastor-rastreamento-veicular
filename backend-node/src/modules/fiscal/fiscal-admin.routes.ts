/**
 * Nota fiscal — lado da plataforma (super_admin).
 *
 * Aqui se vende o servico: o catalogo de pacotes e a contratacao por CNPJ.
 * Separado das rotas da empresa de proposito — quem emite nota nao decide
 * quanto ela custa nem por quanto tempo pode emitir.
 */

import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { usoDoPeriodo, periodoAtual } from '../../services/fiscal/nfse-service.js'

export const fiscalAdminRouter = Router()
fiscalAdminRouter.use('/admin/fiscal', requireAuth, requireProfile('super_admin'))

const pacoteSchema = z.object({
  nome: z.string().min(1).max(100),
  descricao: z.string().max(255).optional().nullable(),
  notas_incluidas: z.coerce.number().int().min(0),
  valor_mensal: z.coerce.number().min(0),
  /**
   * Ausente ou nulo = pacote NAO admite excedente. E uma decisao comercial com
   * efeito operacional forte (a emissao para no meio do mes), entao fica
   * explicita em vez de assumir um default.
   */
  valor_excedente: z.coerce.number().min(0).optional().nullable(),
  status: z.enum(['ativo', 'inativo']).optional(),
})

const contratoSchema = z.object({
  tenant_id: z.coerce.number().int().positive(),
  package_id: z.coerce.number().int().positive(),
  inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  observacao: z.string().max(1000).optional().nullable(),
})

const statusContratoSchema = z.object({
  status: z.enum(['ativo', 'suspenso', 'cancelado']),
})

// ── Pacotes ─────────────────────────────────────────────────

fiscalAdminRouter.get('/admin/fiscal/pacotes', async (_req, res, next) => {
  try {
    success(res, await prisma.fiscal_packages.findMany({ orderBy: { id: 'desc' } }))
  } catch (e) { next(e) }
})

fiscalAdminRouter.post('/admin/fiscal/pacotes', async (req, res, next) => {
  try {
    const p = pacoteSchema.parse(req.body)
    const agora = new Date()
    const pacote = await prisma.fiscal_packages.create({
      data: {
        nome: p.nome,
        descricao: p.descricao ?? null,
        notas_incluidas: p.notas_incluidas,
        valor_mensal: p.valor_mensal,
        valor_excedente: p.valor_excedente ?? null,
        status: p.status ?? 'ativo',
        created_at: agora,
        updated_at: agora,
      },
    })
    success(res, pacote, 'Pacote criado.')
  } catch (e) { next(e) }
})

fiscalAdminRouter.put('/admin/fiscal/pacotes/:id', async (req, res, next) => {
  try {
    const id = BigInt(req.params.id ?? '0')
    const p = pacoteSchema.partial().parse(req.body)
    const existe = await prisma.fiscal_packages.findUnique({ where: { id } })
    if (!existe) throw errors.notFound('Pacote nao encontrado.')

    const pacote = await prisma.fiscal_packages.update({
      where: { id },
      data: {
        ...(p.nome !== undefined ? { nome: p.nome } : {}),
        ...(p.descricao !== undefined ? { descricao: p.descricao } : {}),
        ...(p.notas_incluidas !== undefined ? { notas_incluidas: p.notas_incluidas } : {}),
        ...(p.valor_mensal !== undefined ? { valor_mensal: p.valor_mensal } : {}),
        ...(p.valor_excedente !== undefined ? { valor_excedente: p.valor_excedente } : {}),
        ...(p.status !== undefined ? { status: p.status } : {}),
        updated_at: new Date(),
      },
    })
    success(res, pacote, 'Pacote atualizado.')
  } catch (e) { next(e) }
})

// ── Contratos ───────────────────────────────────────────────

fiscalAdminRouter.get('/admin/fiscal/contratos', async (_req, res, next) => {
  try {
    const contratos = await prisma.fiscal_contracts.findMany({ orderBy: { id: 'desc' } })
    const tenantIds = [...new Set(contratos.map((c) => c.tenant_id))]
    const pacoteIds = [...new Set(contratos.map((c) => c.package_id))]

    const [empresas, pacotes] = await Promise.all([
      prisma.tenants.findMany({ where: { id: { in: tenantIds } }, select: { id: true, empresa_nome: true, cnpj: true } }),
      prisma.fiscal_packages.findMany({ where: { id: { in: pacoteIds } } }),
    ])

    const nomeEmpresa = new Map(empresas.map((t) => [String(t.id), t.empresa_nome]))
    const pacotePorId = new Map(pacotes.map((p) => [String(p.id), p]))

    const linhas = await Promise.all(contratos.map(async (c) => {
      const pacote = pacotePorId.get(String(c.package_id))
      const uso = c.status === 'ativo' ? await usoDoPeriodo(c.tenant_id) : 0
      return {
        ...c,
        empresa_nome: nomeEmpresa.get(String(c.tenant_id)) ?? null,
        pacote_nome: pacote?.nome ?? null,
        notas_incluidas: pacote?.notas_incluidas ?? 0,
        uso_periodo: uso,
        periodo: periodoAtual(),
      }
    }))

    success(res, linhas)
  } catch (e) { next(e) }
})

/**
 * Contrata o servico para uma empresa.
 *
 * O CNPJ e copiado do cadastro da empresa para dentro do contrato: e sob ele
 * que a nota sai, e se o cadastro mudar depois, o contrato continua dizendo o
 * que foi vendido. Empresa sem CNPJ e recusada aqui — descobrir isso na hora
 * de emitir seria descobrir tarde demais.
 */
fiscalAdminRouter.post('/admin/fiscal/contratos', async (req, res, next) => {
  try {
    const p = contratoSchema.parse(req.body)
    const agora = new Date()

    const tenant = await prisma.tenants.findUnique({
      where: { id: BigInt(p.tenant_id) },
      select: { id: true, cnpj: true, empresa_nome: true },
    })
    if (!tenant) throw errors.notFound('Empresa nao encontrada.')

    const cnpj = (tenant.cnpj ?? '').replace(/\D/g, '')
    if (cnpj.length !== 14) {
      throw errors.unprocessable(
        `A empresa ${tenant.empresa_nome} nao tem CNPJ valido no cadastro. O servico e contratado por CNPJ e a nota sai sob ele.`
      )
    }

    const pacote = await prisma.fiscal_packages.findUnique({ where: { id: BigInt(p.package_id) } })
    if (!pacote) throw errors.notFound('Pacote nao encontrado.')
    if (pacote.status !== 'ativo') throw errors.unprocessable('Pacote inativo nao pode ser contratado.')

    // Um contrato ativo por empresa: dois ativos tornariam a franquia
    // ambigua — qual das duas conta?
    const jaTem = await prisma.fiscal_contracts.findFirst({
      where: { tenant_id: BigInt(p.tenant_id), status: 'ativo' },
    })
    if (jaTem) {
      throw errors.unprocessable(
        `Esta empresa ja tem contrato ativo (#${jaTem.id}). Suspenda ou cancele antes de contratar outro pacote.`
      )
    }

    const contrato = await prisma.fiscal_contracts.create({
      data: {
        tenant_id: BigInt(p.tenant_id),
        cnpj: tenant.cnpj,
        package_id: BigInt(p.package_id),
        status: 'ativo',
        inicio: p.inicio ? new Date(p.inicio) : agora,
        fim: p.fim ? new Date(p.fim) : null,
        observacao: p.observacao ?? null,
        created_at: agora,
        updated_at: agora,
      },
    })
    success(res, contrato, `Pacote ${pacote.nome} contratado para ${tenant.empresa_nome}.`)
  } catch (e) { next(e) }
})

fiscalAdminRouter.put('/admin/fiscal/contratos/:id/status', async (req, res, next) => {
  try {
    const id = BigInt(req.params.id ?? '0')
    const { status } = statusContratoSchema.parse(req.body)
    const existe = await prisma.fiscal_contracts.findUnique({ where: { id } })
    if (!existe) throw errors.notFound('Contrato nao encontrado.')

    const contrato = await prisma.fiscal_contracts.update({
      where: { id },
      data: { status, updated_at: new Date() },
    })
    success(res, contrato, `Contrato ${status}.`)
  } catch (e) { next(e) }
})

/** Consumo de todas as empresas no periodo — base para faturar o servico. */
fiscalAdminRouter.get('/admin/fiscal/consumo', async (req, res, next) => {
  try {
    const periodo = typeof req.query.periodo === 'string' ? req.query.periodo : periodoAtual()
    const contratos = await prisma.fiscal_contracts.findMany({ where: { status: 'ativo' } })

    const linhas = await Promise.all(contratos.map(async (c) => {
      const pacote = await prisma.fiscal_packages.findUnique({ where: { id: c.package_id } })
      const [emitidas, excedentes] = await Promise.all([
        usoDoPeriodo(c.tenant_id, periodo),
        prisma.fiscal_notes.count({ where: { tenant_id: c.tenant_id, periodo, excedente: 1 } }),
      ])
      const unitario = pacote?.valor_excedente === null || pacote?.valor_excedente === undefined
        ? null : Number(pacote.valor_excedente)

      return {
        tenant_id: String(c.tenant_id),
        cnpj: c.cnpj,
        pacote: pacote?.nome ?? null,
        mensalidade: pacote ? Number(pacote.valor_mensal) : 0,
        incluidas: pacote?.notas_incluidas ?? 0,
        emitidas,
        excedentes,
        valor_excedente: unitario === null ? null : Number((excedentes * unitario).toFixed(2)),
      }
    }))

    success(res, { periodo, empresas: linhas })
  } catch (e) { next(e) }
})
