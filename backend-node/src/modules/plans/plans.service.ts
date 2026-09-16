import type { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'
import { contem } from '../../core/busca.js'
import { exigirModeloDeContratoDoTenant } from '../../core/vinculos.js'

const FILLABLE = [
  'nome', 'descricao', 'valor', 'periodicidade', 'tempo_contrato',
  'modelo_contrato_id', 'carencia_dias', 'promocional',
] as const
const UPDATABLE = [...FILLABLE, 'status'] as const

function pick<K extends string>(input: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>
  for (const f of fields) if (f in input) out[f] = input[f]
  return out
}

function coerceTypes(data: Record<string, unknown>): void {
  if (data.modelo_contrato_id != null && typeof data.modelo_contrato_id !== 'bigint') {
    data.modelo_contrato_id = BigInt(data.modelo_contrato_id as number | string)
  }
  if ('promocional' in data) {
    const p = data.promocional
    data.promocional = p === true || p === 1 || p === '1' ? 1 : 0
  }
}

function enrich<T extends { promocional?: number | null }>(plan: T): T & { promocional_label: string } {
  return { ...plan, promocional_label: plan.promocional ? 'Sim' : 'Nao' }
}

export interface ListParams {
  tenantId: number
  page: number
  per_page: number
  search?: string
  status?: string
}

export async function list(p: ListParams) {
  const where: Prisma.plansWhereInput = { tenant_id: BigInt(p.tenantId) }
  if (p.search) where.nome = contem(p.search)
  if (p.status) where.status = p.status

  const [total, plans, counts] = await Promise.all([
    prisma.plans.count({ where }),
    prisma.plans.findMany({
      where, orderBy: { nome: 'asc' },
      skip: (p.page - 1) * p.per_page, take: p.per_page,
    }),
    statusCounts(prisma, 'plans', p.tenantId, ['ativo', 'inativo']),
  ])
  return { items: plans.map(enrich), total, counts }
}

export async function findOrFail(id: number, tenantId: number) {
  const p = await prisma.plans.findFirst({ where: { id: BigInt(id), tenant_id: BigInt(tenantId) } })
  if (!p) throw errors.notFound('Plano nao encontrado.')
  return p
}

export async function create(input: Record<string, unknown>, tenantId: number) {
  const data = pick(input, FILLABLE)
  coerceTypes(data)
  await exigirModeloDeContratoDoTenant(data.modelo_contrato_id as bigint | undefined, tenantId)
  return prisma.plans.create({
    data: {
      tenant_id: BigInt(tenantId), status: 'ativo',
      ...data,
      nome: data.nome as string, valor: data.valor as number,
      created_at: new Date(), updated_at: new Date(),
    } as Prisma.plansUncheckedCreateInput,
  })
}

export async function update(id: number, tenantId: number, input: Record<string, unknown>) {
  await findOrFail(id, tenantId)
  const data = pick(input, UPDATABLE)
  coerceTypes(data)
  await exigirModeloDeContratoDoTenant(data.modelo_contrato_id as bigint | undefined, tenantId)
  return prisma.plans.update({
    where: { id: BigInt(id) },
    data: { ...data, updated_at: new Date() } as Prisma.plansUncheckedUpdateInput,
  })
}

export async function softDelete(id: number, tenantId: number) {
  await findOrFail(id, tenantId)
  await prisma.plans.update({
    where: { id: BigInt(id) },
    data: { status: 'inativo', updated_at: new Date() },
  })
}
