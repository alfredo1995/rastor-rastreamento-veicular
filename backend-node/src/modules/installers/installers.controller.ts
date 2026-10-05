import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './installers.service.js'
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
  valor_instalacao: z.coerce.number().nonnegative().optional().nullable(),
  codigo: z.string().max(20).optional().nullable(),
  user_id: z.coerce.number().int().positive().optional().nullable(),
})
const updateSchema = createSchema.partial().extend({ status: z.string().optional() })

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant não definido.')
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
    success(res, await svc.create(input as Record<string, unknown>, tid(req)), 'Instalador criado com sucesso.', 201)
  } catch (e) { next(e) }
}
export const update: RequestHandler = async (req, res, next) => {
  try {
    const input = updateSchema.parse(req.body ?? {})
    success(res, await svc.update(Number(req.params.id), tid(req), input as Record<string, unknown>), 'Instalador atualizado com sucesso.')
  } catch (e) { next(e) }
}
export const destroy: RequestHandler = async (req, res, next) => {
  try { await svc.softDelete(Number(req.params.id), tid(req)); success(res, null, 'Instalador desativado.') } catch (e) { next(e) }
}
