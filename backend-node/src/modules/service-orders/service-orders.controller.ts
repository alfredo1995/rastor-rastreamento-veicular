import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './service-orders.service.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'

const TIPO_SERVICO = z.enum([
  'instalacao', 'manutencao', 'retirada', 'troca_equipamento', 'vistoria', 'suporte_tecnico',
])

const listSchema = paginationSchema.extend({
  search: z.string().optional(),
  status: z.string().optional(),
  tipo_servico: z.string().optional(),
  client_id: z.coerce.number().int().positive().optional(),
})

const createSchema = z.object({
  tipo_servico: TIPO_SERVICO,
  client_id: z.coerce.number().int().positive(),
  vehicle_id: z.coerce.number().int().positive().optional().nullable(),
  device_id: z.coerce.number().int().positive().optional().nullable(),
  installer_id: z.coerce.number().int().positive().optional().nullable(),
  endereco: z.string().max(255).optional().nullable(),
  valor: z.coerce.number().nonnegative().optional().nullable(),
  data_agendada: z.string().optional().nullable(),
  descricao_problema: z.string().optional().nullable(),
  observacoes: z.string().optional().nullable(),
})
const updateSchema = createSchema.partial().extend({ status: z.string().optional() })

const itemSchema = z.object({
  descricao: z.string().min(1).max(255),
  valor: z.coerce.number().nonnegative().optional().nullable(),
  quantidade: z.coerce.number().int().min(1).optional().nullable(),
})
const removeItemSchema = z.object({ item_id: z.coerce.number().int().positive() })
const removePhotoSchema = z.object({ photo_id: z.coerce.number().int().positive() })

const checklistSchema = z.object({
  items: z.array(z.object({
    item: z.string(),
    status: z.union([z.boolean(), z.number(), z.string()]).optional(),
    observacao: z.string().optional().nullable(),
  })).min(1),
})

const photoSchema = z.object({
  arquivo: z.string().min(1),
  descricao: z.string().max(255).optional().nullable(),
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
    success(res, await svc.create(input as Record<string, unknown>, tid(req)), 'Ordem de servico criada com sucesso.', 201)
  } catch (e) { next(e) }
}
export const update: RequestHandler = async (req, res, next) => {
  try {
    const input = updateSchema.parse(req.body ?? {})
    success(res, await svc.update(Number(req.params.id), tid(req), input as Record<string, unknown>), 'Ordem de servico atualizada com sucesso.')
  } catch (e) { next(e) }
}
export const finish: RequestHandler = async (req, res, next) => {
  try { success(res, await svc.finish(Number(req.params.id), tid(req)), 'Ordem de servico concluida com sucesso.') } catch (e) { next(e) }
}
export const cancel: RequestHandler = async (req, res, next) => {
  try { await svc.cancel(Number(req.params.id), tid(req)); success(res, null, 'Ordem de servico cancelada.') } catch (e) { next(e) }
}
export const destroy: RequestHandler = async (req, res, next) => {
  try { await svc.cancel(Number(req.params.id), tid(req)); success(res, null, 'Ordem de servico cancelada.') } catch (e) { next(e) }
}
export const addItem: RequestHandler = async (req, res, next) => {
  try {
    const input = itemSchema.parse(req.body)
    const item = await svc.addItem(Number(req.params.id), tid(req), {
      descricao: input.descricao,
      valor: input.valor ?? undefined,
      quantidade: input.quantidade ?? undefined,
    })
    success(res, item, 'Item adicionado.', 201)
  } catch (e) { next(e) }
}
export const removeItem: RequestHandler = async (req, res, next) => {
  try {
    const input = removeItemSchema.parse(req.body ?? {})
    await svc.removeItem(Number(req.params.id), tid(req), input.item_id)
    success(res, null, 'Item removido.')
  } catch (e) { next(e) }
}
export const saveChecklist: RequestHandler = async (req, res, next) => {
  try {
    const input = checklistSchema.parse(req.body ?? {})
    const list = await svc.saveChecklist(Number(req.params.id), tid(req), input.items)
    success(res, list, 'Checklist salvo.')
  } catch (e) { next(e) }
}
export const addPhoto: RequestHandler = async (req, res, next) => {
  try {
    const input = photoSchema.parse(req.body)
    const photo = await svc.addPhoto(Number(req.params.id), tid(req), input)
    success(res, photo, 'Foto adicionada.', 201)
  } catch (e) { next(e) }
}
export const removePhoto: RequestHandler = async (req, res, next) => {
  try {
    const input = removePhotoSchema.parse(req.body ?? {})
    await svc.removePhoto(Number(req.params.id), tid(req), input.photo_id)
    success(res, null, 'Foto removida.')
  } catch (e) { next(e) }
}
