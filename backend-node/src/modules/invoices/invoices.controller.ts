import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './invoices.service.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'

const listSchema = paginationSchema.extend({
  search: z.string().optional(),
  status: z.string().optional(),
  client_id: z.coerce.number().int().positive().optional(),
  vencimento_de: z.string().optional(),
  vencimento_ate: z.string().optional(),
})

const createSchema = z.object({
  client_id: z.coerce.number().int().positive(),
  valor: z.coerce.number().nonnegative(),
  vencimento: z.string(),
  provider: z.string().max(30).optional().nullable(),
  cpf_cliente: z.string().max(20).optional().nullable(),
  telefone_cliente: z.string().max(20).optional().nullable(),
  recorrente: z.union([z.boolean(), z.coerce.number()]).optional().nullable(),
  proximo_vencimento: z.string().optional().nullable(),
})
const updateSchema = createSchema.partial().extend({
  status: z.enum(['pendente', 'pago', 'cancelado', 'atrasado']).optional(),
})

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

export const list: RequestHandler = async (req, res, next) => {
  try {
    const params = listSchema.parse(req.query)
    const r = await svc.list({ tenantId: tid(req), ...params })
    paginated(res, r.items as unknown[], r.total, params.page, params.per_page, { counts: r.counts })
  } catch (e) { next(e) }
}
export const show: RequestHandler = async (req, res, next) => {
  try { success(res, await svc.show(Number(req.params.id), tid(req))) } catch (e) { next(e) }
}
export const create: RequestHandler = async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body)
    success(res, await svc.create(input as Record<string, unknown>, tid(req)), 'Fatura criada com sucesso.', 201)
  } catch (e) { next(e) }
}
export const update: RequestHandler = async (req, res, next) => {
  try {
    const input = updateSchema.parse(req.body ?? {})
    success(res, await svc.update(Number(req.params.id), tid(req), input as Record<string, unknown>), 'Fatura atualizada com sucesso.')
  } catch (e) { next(e) }
}
export const markAsPaid: RequestHandler = async (req, res, next) => {
  try { success(res, await svc.markAsPaid(Number(req.params.id), tid(req)), 'Fatura marcada como paga.') } catch (e) { next(e) }
}
export const destroy: RequestHandler = async (req, res, next) => {
  try { await svc.softDelete(Number(req.params.id), tid(req)); success(res, null, 'Fatura cancelada.') } catch (e) { next(e) }
}
export const calculate: RequestHandler = async (req, res, next) => {
  try { success(res, await svc.calculate(Number(req.params.id), tid(req))) } catch (e) { next(e) }
}
export const overdue: RequestHandler = async (req, res, next) => {
  try { success(res, await svc.overdue(tid(req))) } catch (e) { next(e) }
}
