import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './devices.service.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'

// `fabricante` e `modelo` chegam como CHAVE DE GRUPO (ver devices.service),
// nao como o texto que aparece na tela: e a chave que junta TRACKMAX e
// TRACK MAX no mesmo filtro.
const filtrosSchema = z.object({
  search: z.string().optional(),
  status: z.string().optional(),
  fabricante: z.string().optional(),
  modelo: z.string().optional(),
})

const listSchema = paginationSchema.merge(filtrosSchema)

const createSchema = z.object({
  imei: z.string().min(1).max(20),
  identificador: z.string().max(50).optional().nullable(),
  device_model_id: z.coerce.number().int().positive().optional().nullable(),
  modelo: z.string().max(50).optional().nullable(),
  fabricante: z.string().max(50).optional().nullable(),
  tecnologia: z.string().max(50).optional().nullable(),
  comodato: z.union([z.boolean(), z.string(), z.number()]).optional().nullable(),
  fornecedor: z.string().max(100).optional().nullable(),
  data_compra: z.string().optional().nullable(),
  valor: z.coerce.number().nonnegative().optional().nullable(),
  com_chip: z.union([z.boolean(), z.string(), z.number()]).optional().nullable(),
  contingencia: z.string().max(100).optional().nullable(),
  lote: z.string().max(50).optional().nullable(),
  observacoes: z.string().optional().nullable(),
})

const updateSchema = createSchema.partial().extend({
  status: z.string().optional(),
})

const assignSchema = z.object({
  vehicle_id: z.coerce.number().int().positive(),
  chip_id: z.coerce.number().int().positive().optional().nullable(),
  data_instalacao: z.string().min(1),
})

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

export const list: RequestHandler = async (req, res, next) => {
  try {
    const params = listSchema.parse(req.query)
    const r = await svc.list({ tenantId: tid(req), ...params })
    paginated(res, r.items, r.total, params.page, params.per_page, { counts: r.counts })
  } catch (err) { next(err) }
}

/**
 * Opcoes dos seletores de fabricante e modelo, com a contagem de cada uma
 * dentro do recorte atual. Separado da listagem porque a tela so precisa
 * refaze-lo quando um filtro muda, nao a cada troca de pagina.
 */
export const facets: RequestHandler = async (req, res, next) => {
  try {
    const params = filtrosSchema.parse(req.query)
    const data = await svc.facets({ tenantId: tid(req), ...params })
    success(res, data)
  } catch (err) { next(err) }
}

export const show: RequestHandler = async (req, res, next) => {
  try {
    const data = await svc.show(Number(req.params.id), tid(req))
    success(res, data)
  } catch (err) { next(err) }
}

export const create: RequestHandler = async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body)
    const d = await svc.create(input as Record<string, unknown>, tid(req))
    success(res, d, 'Dispositivo criado com sucesso.', 201)
  } catch (err) { next(err) }
}

export const update: RequestHandler = async (req, res, next) => {
  try {
    const input = updateSchema.parse(req.body ?? {})
    const d = await svc.update(Number(req.params.id), tid(req), input as Record<string, unknown>)
    success(res, d, 'Dispositivo atualizado com sucesso.')
  } catch (err) { next(err) }
}

export const destroy: RequestHandler = async (req, res, next) => {
  try {
    await svc.softDelete(Number(req.params.id), tid(req))
    success(res, null, 'Dispositivo cancelado com sucesso.')
  } catch (err) { next(err) }
}

export const assign: RequestHandler = async (req, res, next) => {
  try {
    const input = assignSchema.parse(req.body)
    const result = await svc.assign(Number(req.params.id), tid(req), input)
    success(res, result, 'Dispositivo vinculado com sucesso.', 201)
  } catch (err) { next(err) }
}
