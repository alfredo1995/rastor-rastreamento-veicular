import { Router } from 'express'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'

export const chipsRouter = Router()
chipsRouter.use('/chips', requireAuth, requireTenant, requireProfile('admin', 'supervisor'))

const FILLABLE = ['iccid', 'numero', 'linha', 'operadora', 'multioperadora', 'fornecedor', 'valor', 'pacote_dados', 'apn'] as const
const UPDATABLE = [...FILLABLE, 'status'] as const

const listSchema = paginationSchema.extend({
  search: z.string().optional(),
  status: z.string().optional(),
})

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
    const tenantId = tid(req)
    const params = listSchema.parse(req.query)
    const where: Prisma.chipsWhereInput = { tenant_id: BigInt(tenantId) }
    if (params.search) {
      where.OR = [
        { iccid: { contains: params.search } },
        { numero: { contains: params.search } },
        { linha: { contains: params.search } },
        { operadora: { contains: params.search } },
        { fornecedor: { contains: params.search } },
      ]
    }
    if (params.status) where.status = params.status

    const [total, items, counts] = await Promise.all([
      prisma.chips.count({ where }),
      prisma.chips.findMany({
        where, orderBy: { created_at: 'desc' },
        skip: (params.page - 1) * params.per_page, take: params.per_page,
      }),
      statusCounts(prisma, 'chips', tenantId, ['disponivel', 'em_uso', 'cancelado', 'defeito']),
    ])
    paginated(res, items, total, params.page, params.per_page, { counts })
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
