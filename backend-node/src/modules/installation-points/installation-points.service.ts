import type { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'
import { contem } from '../../core/busca.js'

const FILLABLE = ['nome', 'responsavel', 'endereco', 'cidade', 'estado', 'telefone', 'valor_por_instalacao'] as const
const UPDATABLE = [...FILLABLE, 'status'] as const

function pick<K extends string>(input: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>
  for (const f of fields) if (f in input) out[f] = input[f]
  return out
}

export interface ListParams {
  tenantId: number
  page: number
  per_page: number
  search?: string
  status?: string
}

export async function list(p: ListParams) {
  const where: Prisma.installation_pointsWhereInput = { tenant_id: BigInt(p.tenantId) }
  if (p.search) {
    where.OR = [
      { nome: contem(p.search) },
      { responsavel: contem(p.search) },
      { cidade: contem(p.search) },
    ]
  }
  if (p.status) where.status = p.status

  const [total, items, counts] = await Promise.all([
    prisma.installation_points.count({ where }),
    prisma.installation_points.findMany({
      where, orderBy: { nome: 'asc' },
      skip: (p.page - 1) * p.per_page, take: p.per_page,
    }),
    statusCounts(prisma, 'installation_points', p.tenantId, ['ativo', 'inativo']),
  ])
  return { items, total, counts }
}

export async function findOrFail(id: number, tenantId: number) {
  const p = await prisma.installation_points.findFirst({
    where: { id: BigInt(id), tenant_id: BigInt(tenantId) },
  })
  if (!p) throw errors.notFound('Ponto de instalação não encontrado.')
  return p
}

export async function show(id: number, tenantId: number) {
  const point = await findOrFail(id, tenantId)
  // Stats de OS por endereco/nome do ponto
  const like = `%${point.nome}%`
  const stats = await prisma.$queryRaw<Array<{ total_os: bigint; concluidas: bigint; pendentes: bigint }>>`
    SELECT COUNT(*) AS total_os,
           SUM(CASE WHEN status = 'concluida' THEN 1 ELSE 0 END) AS concluidas,
           SUM(CASE WHEN status IN ('aberta','agendada','em_andamento') THEN 1 ELSE 0 END) AS pendentes
    FROM service_orders WHERE tenant_id = ${BigInt(tenantId)} AND UPPER(endereco) LIKE UPPER(${like})
  `
  return {
    ...point,
    os_stats: stats[0]
      ? {
          total_os: Number(stats[0].total_os),
          concluidas: Number(stats[0].concluidas ?? 0),
          pendentes: Number(stats[0].pendentes ?? 0),
        }
      : { total_os: 0, concluidas: 0, pendentes: 0 },
  }
}

export async function create(input: Record<string, unknown>, tenantId: number) {
  const data = pick(input, FILLABLE)
  return prisma.installation_points.create({
    data: {
      tenant_id: BigInt(tenantId), status: 'ativo',
      ...data, nome: data.nome as string,
      created_at: new Date(),
    } as Prisma.installation_pointsUncheckedCreateInput,
  })
}

export async function update(id: number, tenantId: number, input: Record<string, unknown>) {
  await findOrFail(id, tenantId)
  const data = pick(input, UPDATABLE)
  return prisma.installation_points.update({
    where: { id: BigInt(id) },
    data: { ...data, updated_at: new Date() } as Prisma.installation_pointsUncheckedUpdateInput,
  })
}

export async function softDelete(id: number, tenantId: number) {
  await findOrFail(id, tenantId)
  await prisma.installation_points.update({
    where: { id: BigInt(id) },
    data: { status: 'inativo', updated_at: new Date() },
  })
}
