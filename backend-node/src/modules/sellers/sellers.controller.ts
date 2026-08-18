import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './sellers.service.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'

const listSchema = paginationSchema.extend({
  search: z.string().optional(),
  status: z.string().optional(),
})

const createSchema = z.object({
  nome: z.string().min(1).max(255),
  telefone: z.string().max(20).optional().nullable(),
  cidade: z.string().max(100).optional().nullable(),
  comissao: z.coerce.number().min(0).max(100).optional().nullable(),
  meta_mensal: z.coerce.number().nonnegative().optional().nullable(),
  user_id: z.coerce.number().int().positive().optional().nullable(),
})
const updateSchema = createSchema.partial().extend({ status: z.string().optional() })

const rankingSchema = z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/).optional() })
const commissionsQuerySchema = z.object({ status: z.string().optional() })

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

export const list: RequestHandler = async (req, res, next) => {
  try {
    const params = listSchema.parse(req.query)
    const r = await svc.list({ tenantId: tid(req), ...params })
    paginated(res, r.items, r.total, params.page, params.per_page, { counts: r.counts })
  } catch (e) { next(e) }
}
export const show: RequestHandler = async (req, res, next) => {
  try { success(res, await svc.show(Number(req.params.id), tid(req))) } catch (e) { next(e) }
}
export const create: RequestHandler = async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body)
    success(res, await svc.create(input as Record<string, unknown>, tid(req)), 'Vendedor criado com sucesso.', 201)
  } catch (e) { next(e) }
}
export const update: RequestHandler = async (req, res, next) => {
  try {
    const input = updateSchema.parse(req.body ?? {})
    success(res, await svc.update(Number(req.params.id), tid(req), input as Record<string, unknown>), 'Vendedor atualizado com sucesso.')
  } catch (e) { next(e) }
}
export const destroy: RequestHandler = async (req, res, next) => {
  try { await svc.softDelete(Number(req.params.id), tid(req)); success(res, null, 'Vendedor desativado.') } catch (e) { next(e) }
}

export const ranking: RequestHandler = async (req, res, next) => {
  try {
    const params = rankingSchema.parse(req.query)
    success(res, await svc.ranking(tid(req), params.mes))
  } catch (e) { next(e) }
}

export const commissions: RequestHandler = async (req, res, next) => {
  try {
    const params = commissionsQuerySchema.parse(req.query)
    const data = await svc.commissions(Number(req.params.id), tid(req), params.status)
    success(res, data)
  } catch (e) { next(e) }
}

export const payCommissions: RequestHandler = async (req, res, next) => {
  try {
    const count = await svc.payCommissions(Number(req.params.id), tid(req))
    success(res, { comissoes_pagas: count }, `Comissoes pagas: ${count}.`)
  } catch (e) { next(e) }
}
