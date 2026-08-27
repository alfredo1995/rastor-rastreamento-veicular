import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './vehicles.service.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'

const listSchema = paginationSchema.extend({
  search: z.string().optional(),
  status: z.string().optional(),
  client_id: z.coerce.number().int().positive().optional(),
})

const createSchema = z.object({
  client_id: z.coerce.number().int().positive().optional().nullable(),
  placa: z.string().min(1).max(10),
  marca: z.string().max(100).optional().nullable(),
  modelo: z.string().max(100).optional().nullable(),
  ano: z.string().optional().nullable(),
  ano_fabricacao: z.string().optional().nullable(),
  ano_modelo: z.string().optional().nullable(),
  cor: z.string().max(30).optional().nullable(),
  municipio: z.string().max(100).optional().nullable(),
  uf: z.string().max(2).optional().nullable(),
  chassi: z.string().max(50).optional().nullable(),
  renavam: z.string().max(20).optional().nullable(),
  tipo: z.string().max(50).optional().nullable(),
  tipo_veiculo: z.string().max(50).optional().nullable(),
  combustivel: z.string().max(50).optional().nullable(),
  /**
   * O plano da placa — etapa 1 do fluxo ("cliente e venda: escolha do plano").
   *
   * Nao e coluna de `vehicles`: vai para `plan_vehicle`, e e de la que sai o
   * preco da fatura. `null` significa "sem plano", e a AUSENCIA da chave
   * significa "esta edicao nao fala de plano" — ver `aplicarPlano`.
   */
  plan_id: z.coerce.number().int().positive().nullable().optional(),
  vendedor_id: z.coerce.number().int().positive().nullable().optional(),
})

const updateSchema = createSchema.partial().extend({
  status: z.enum(['ativo', 'inativo', 'suspenso', 'cancelado']).optional(),
})

const destroyQuerySchema = z.object({
  action: z.enum(['inativar', 'excluir', 'excluir_api']).default('inativar'),
})

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

export const list: RequestHandler = async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const params = listSchema.parse(req.query)
    const r = await svc.list({ tenantId, ...params })
    paginated(res, r.items, r.total, params.page, params.per_page, { counts: r.counts })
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
    const v = await svc.create(input as Record<string, unknown>, tid(req))
    success(res, v, 'Veiculo criado com sucesso.', 201)
  } catch (err) { next(err) }
}

export const update: RequestHandler = async (req, res, next) => {
  try {
    const input = updateSchema.parse(req.body ?? {})
    const v = await svc.update(Number(req.params.id), tid(req), input as Record<string, unknown>)
    success(res, v, 'Veiculo atualizado com sucesso.')
  } catch (err) { next(err) }
}

export const destroy: RequestHandler = async (req, res, next) => {
  try {
    const { action } = destroyQuerySchema.parse(req.query)
    const msg = await svc.destroy(Number(req.params.id), tid(req), action)
    success(res, null, msg)
  } catch (err) { next(err) }
}
