import { Router } from 'express'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'
import * as svc from './chips.service.js'
import * as vinculo from './chips.vinculo.js'

export const chipsRouter = Router()
chipsRouter.use('/chips', requireAuth, requireTenant, requireProfile('admin', 'supervisor'))

const FILLABLE = ['iccid', 'numero', 'linha', 'operadora', 'multioperadora', 'fornecedor', 'valor', 'pacote_dados', 'apn'] as const
const UPDATABLE = [...FILLABLE, 'status'] as const

// `operadora` e `fornecedor` chegam como CHAVE DE GRUPO (ver chips.service),
// nao como o texto que aparece na tela: e a chave que junta TRACK MAX e
// TRACKMAX no mesmo filtro.
const filtrosSchema = z.object({
  search: z.string().optional(),
  status: z.string().optional(),
  operadora: z.string().optional(),
  fornecedor: z.string().optional(),
  pacote_dados: z.string().optional(),
})

const listSchema = paginationSchema.merge(filtrosSchema)

const createSchema = z.object({
  iccid: z.string().min(1).max(30),
  numero: z.string().max(20).optional().nullable(),
  linha: z.string().max(20).optional().nullable(),
  operadora: z.string().max(50).optional().nullable(),
  multioperadora: z.union([z.boolean(), z.string(), z.number()]).optional().nullable(),
  fornecedor: z.string().max(100).optional().nullable(),
  valor: z.coerce.number().nonnegative().optional().nullable(),
  pacote_dados: z.string().max(50).optional().nullable(),
  apn: z.string().max(100).optional().nullable(),
})
const updateSchema = createSchema.partial().extend({ status: z.string().optional() })

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

function toBool01(v: unknown): number {
  if (v == null || v === '' || v === '0' || v === 'nao' || v === false) return 0
  return 1
}

function pick<K extends string>(input: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>
  for (const f of fields) if (f in input) out[f] = input[f]
  return out
}

chipsRouter.get('/chips', async (req, res, next) => {
  try {
    const params = listSchema.parse(req.query)
    const r = await svc.list({ tenantId: tid(req), ...params })
    paginated(res, r.items, r.total, params.page, params.per_page, { counts: r.counts })
  } catch (e) { next(e) }
})

/**
 * Opcoes dos seletores de operadora, fornecedor e status, com a contagem de
 * cada uma dentro do recorte atual. Separado da listagem porque a tela so
 * precisa refaze-lo quando um filtro muda, nao a cada troca de pagina.
 */
chipsRouter.get('/chips/facets', async (req, res, next) => {
  try {
    const params = filtrosSchema.parse(req.query)
    success(res, await svc.facets({ tenantId: tid(req), ...params }))
  } catch (e) { next(e) }
})

/**
 * Os dois lados disponiveis para parear: chip sem rastreador e rastreador sem
 * chip.
 */
chipsRouter.get('/chips/para-vincular', async (req, res, next) => {
  try {
    success(res, await vinculo.paraVincular(tid(req)))
  } catch (e) { next(e) }
})

const paresSchema = z.object({
  pares: z.array(z.object({
    chip_id: z.coerce.number().int().positive(),
    device_id: z.coerce.number().int().positive(),
  })).min(1).max(500),
})

/**
 * Vincula chips a rastreadores em lote.
 *
 * Tudo ou nada: um lote gravado pela metade deixaria quem esta na bancada sem
 * saber quais dos vinte passaram.
 */
chipsRouter.post('/chips/vinculos', async (req, res, next) => {
  try {
    const { pares } = paresSchema.parse(req.body ?? {})
    const r = await vinculo.vincular(tid(req), pares)
    success(res, r, `${r.vinculados} chip(s) vinculado(s).`, 201)
  } catch (e) { next(e) }
})

chipsRouter.delete('/chips/:id/vinculo', async (req, res, next) => {
  try {
    const r = await vinculo.desvincular(tid(req), Number(req.params.id))
    success(res, r, 'Chip desvinculado do rastreador.')
  } catch (e) { next(e) }
})

chipsRouter.post('/chips', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const input = createSchema.parse(req.body)
    const data = pick(input as Record<string, unknown>, FILLABLE)
    if ('multioperadora' in data) data.multioperadora = toBool01(data.multioperadora)

    const item = await prisma.chips.create({
      data: {
        tenant_id: BigInt(tenantId),
        status: 'disponivel',
        ...data,
        iccid: data.iccid as string,
        created_at: new Date(),
      } as Prisma.chipsUncheckedCreateInput,
    })
    success(res, item, 'Chip cadastrado.', 201)
  } catch (e) { next(e) }
})

chipsRouter.get('/chips/:id', async (req, res, next) => {
  try {
    const item = await prisma.chips.findFirst({
      where: { id: BigInt(Number(req.params.id)), tenant_id: BigInt(tid(req)) },
    })
    if (!item) throw errors.notFound('Chip nao encontrado.')
    success(res, item)
  } catch (e) { next(e) }
})

chipsRouter.put('/chips/:id', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))
    const exists = await prisma.chips.findFirst({ where: { id, tenant_id: BigInt(tenantId) }, select: { id: true } })
    if (!exists) throw errors.notFound('Chip nao encontrado.')

    const input = updateSchema.parse(req.body ?? {})
    const data = pick(input as Record<string, unknown>, UPDATABLE)
    if ('multioperadora' in data) data.multioperadora = toBool01(data.multioperadora)
    const item = await prisma.chips.update({
      where: { id },
      data: { ...data, updated_at: new Date() } as Prisma.chipsUncheckedUpdateInput,
    })
    success(res, item, 'Chip atualizado.')
  } catch (e) { next(e) }
})

chipsRouter.delete('/chips/:id', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))
    const exists = await prisma.chips.findFirst({ where: { id, tenant_id: BigInt(tenantId) }, select: { id: true } })
    if (!exists) throw errors.notFound('Chip nao encontrado.')

    await prisma.chips.update({
      where: { id },
      data: { status: 'cancelado', updated_at: new Date() },
    })
    success(res, null, 'Chip cancelado.')
  } catch (e) { next(e) }
})
