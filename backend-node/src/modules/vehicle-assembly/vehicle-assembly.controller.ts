import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './vehicle-assembly.service.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'

const listSchema = paginationSchema.extend({
  search: z.string().optional(),
  status: z.string().optional(),
})

const createSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  device_id: z.coerce.number().int().positive(),
  chip_id: z.coerce.number().int().positive().optional().nullable(),
  data_instalacao: z.string().min(1),
  /**
   * A ordem de servico em que o tecnico esta montando este conjunto.
   *
   * A tela Montar Veiculo passa este id quando foi aberta a partir de uma OS.
   * Opcional: a mesma tela continua servindo para montagem avulsa.
   */
  service_order_id: z.coerce.number().int().positive().optional().nullable(),
})

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

export const list: RequestHandler = async (req, res, next) => {
  try {
    const params = listSchema.parse(req.query)
    const r = await svc.list({ tenantId: tid(req), ...params })
    paginated(res, r.items as unknown[], r.total, params.page, params.per_page)
  } catch (err) { next(err) }
}

export const available: RequestHandler = async (req, res, next) => {
  try {
    const data = await svc.available(tid(req))
    success(res, data)
  } catch (err) { next(err) }
}

export const create: RequestHandler = async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body)
    const data = await svc.create(input, tid(req))
    success(res, data, 'Montagem criada com sucesso.', 201)
  } catch (err) { next(err) }
}

export const destroy: RequestHandler = async (req, res, next) => {
  try {
    await svc.destroy(Number(req.params.id), tid(req))
    success(res, null, 'Montagem removida com sucesso.')
  } catch (err) { next(err) }
}
