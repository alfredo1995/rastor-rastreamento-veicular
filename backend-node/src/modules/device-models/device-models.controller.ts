import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './device-models.service.js'
import { success, errors } from '../../core/response.js'

const createSchema = z.object({
  nome: z.string().min(1).max(100),
  fabricante: z.string().max(100).optional().nullable(),
  modelo: z.string().max(100).optional().nullable(),
  tipo: z.string().max(50).optional().nullable(),
  protocolo: z.string().max(50).optional().nullable(),
  com_bateria: z.union([z.number(), z.string(), z.boolean()]).optional().nullable(),
  vida_util_anos: z.union([z.number(), z.string()]).optional().nullable(),
  alimentacao: z.string().max(100).optional().nullable(),
  caracteristicas: z.string().optional().nullable(),
  portas: z.string().max(50).optional().nullable(),
  observacao: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
})
const updateSchema = createSchema.partial()

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

export const list: RequestHandler = async (req, res, next) => {
  try {
    const tipo = typeof req.query.tipo === 'string' ? req.query.tipo : undefined
    const status = typeof req.query.status === 'string' ? req.query.status : undefined
    const tech = typeof req.query.tech === 'string' ? req.query.tech : undefined
    const r = await svc.list(tid(req), { tipo, status, tech })
    res.json({ success: true, data: r.items, meta: { counts: r.counts, typeCounts: r.typeCounts, techCounts: r.techCounts } })
  } catch (err) { next(err) }
}

export const show: RequestHandler = async (req, res, next) => {
  try {
    const m = await svc.findOrFail(Number(req.params.id))
    success(res, m)
  } catch (err) { next(err) }
}

export const create: RequestHandler = async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body)
    const m = await svc.create(input, tid(req))
    success(res, m, 'Modelo cadastrado.', 201)
  } catch (err) { next(err) }
}

export const update: RequestHandler = async (req, res, next) => {
  try {
    const input = updateSchema.parse(req.body ?? {})
    const m = await svc.update(Number(req.params.id), input)
    success(res, m, 'Modelo atualizado.')
  } catch (err) { next(err) }
}

export const destroy: RequestHandler = async (req, res, next) => {
  try {
    await svc.remove(Number(req.params.id))
    success(res, null, 'Modelo removido.')
  } catch (err) { next(err) }
}
