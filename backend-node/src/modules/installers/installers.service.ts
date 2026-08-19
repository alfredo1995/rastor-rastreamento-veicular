import type { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'
import { exigirUsuarioDoTenant } from '../../core/vinculos.js'
import { contem } from '../../core/busca.js'

const FILLABLE = ['nome', 'telefone', 'cidade', 'valor_instalacao', 'codigo', 'user_id'] as const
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
  const where: Prisma.installersWhereInput = { tenant_id: BigInt(p.tenantId) }
  if (p.search) {
    where.OR = [
      { nome: contem(p.search) },
      { telefone: contem(p.search) },
      { cidade: contem(p.search) },
    ]
  }
  if (p.status) where.status = p.status

  const [total, items, counts] = await Promise.all([
    prisma.installers.count({ where }),
    prisma.installers.findMany({
      where, orderBy: { nome: 'asc' },
      skip: (p.page - 1) * p.per_page, take: p.per_page,
    }),
    statusCounts(prisma, 'installers', p.tenantId, ['ativo', 'inativo']),
  ])
  return { items, total, counts }
}

export async function findOrFail(id: number, tenantId: number) {
  const i = await prisma.installers.findFirst({ where: { id: BigInt(id), tenant_id: BigInt(tenantId) } })
  if (!i) throw errors.notFound('Instalador nao encontrado.')
  return i
}

export async function show(id: number, tenantId: number) {
  const installer = await findOrFail(id, tenantId)
  let user = null
  if (installer.user_id) {
    // findFirst com tenant, e nao findUnique: o vinculo pode ter sido gravado
    // antes da validacao existir, e a tela nao deve exibir usuario de outra
    // empresa por causa de dado antigo.
    user = await prisma.users.findFirst({
      where: { id: installer.user_id, tenant_id: BigInt(tenantId) },
      select: { id: true, nome: true, email: true },
    })
  }
  return { ...installer, user }
}

export async function create(input: Record<string, unknown>, tenantId: number) {
  const data = pick(input, FILLABLE)
  // O `user_id` vem do corpo: sem esta checagem, apontar para um usuario de
  // outra empresa fazia a listagem devolver o nome e o e-mail dele pelo JOIN.
  await exigirUsuarioDoTenant(data.user_id as number | undefined, tenantId)
  if (data.user_id && typeof data.user_id === 'number') data.user_id = BigInt(data.user_id)
  return prisma.installers.create({
    data: {
      tenant_id: BigInt(tenantId), status: 'ativo',
      ...data, nome: data.nome as string,
      created_at: new Date(), updated_at: new Date(),
    } as Prisma.installersUncheckedCreateInput,
  })
}

export async function update(id: number, tenantId: number, input: Record<string, unknown>) {
  await findOrFail(id, tenantId)
  const data = pick(input, UPDATABLE)
  await exigirUsuarioDoTenant(data.user_id as number | undefined, tenantId)
  if (data.user_id && typeof data.user_id === 'number') data.user_id = BigInt(data.user_id)
  return prisma.installers.update({
    where: { id: BigInt(id) },
    data: { ...data, updated_at: new Date() } as Prisma.installersUncheckedUpdateInput,
  })
}

export async function softDelete(id: number, tenantId: number) {
  await findOrFail(id, tenantId)
  await prisma.installers.update({
    where: { id: BigInt(id) },
    data: { status: 'inativo', updated_at: new Date() },
  })
}
