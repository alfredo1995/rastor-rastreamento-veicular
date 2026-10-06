import { prisma } from '../../config/database.js'
import { errors } from '../../core/response.js'
import type { Prisma } from '@prisma/client'

export interface ListParams {
  page: number
  per_page: number
  plataforma?: string
}

export async function list(p: ListParams) {
  const where: Prisma.platform_plansWhereInput = {}
  if (p.plataforma) where.plataforma = p.plataforma as 'trackmax' | 'traccar'

  const [total, plans] = await prisma.$transaction([
    prisma.platform_plans.count({ where }),
    prisma.platform_plans.findMany({
      where,
      orderBy: [{ plataforma: 'asc' }, { max_veiculos: 'asc' }],
      skip: (p.page - 1) * p.per_page,
      take: p.per_page,
      include: {
        _count: { select: { tenants: true } },
      },
    }),
  ])

  const items = plans.map((p) => ({
    id: p.id,
    plataforma: p.plataforma,
    nome: p.nome,
    max_veiculos: p.max_veiculos,
    valor: p.valor,
    valor_por_veiculo: p.valor_por_veiculo,
    status: p.status,
    created_at: p.created_at,
    updated_at: p.updated_at,
    tenants_count: p._count.tenants,
  }))
  return { items, total }
}

export async function findOrFail(id: number) {
  const plan = await prisma.platform_plans.findUnique({ where: { id: BigInt(id) } })
  if (!plan) throw errors.notFound('Plano não encontrado.')
  return plan
}

export async function show(id: number) {
  const plan = await findOrFail(id)
  const tenants = await prisma.tenants.findMany({
    where: { platform_plan_id: BigInt(id) },
    select: { id: true, empresa_nome: true, status: true },
  })
  return { ...plan, tenants }
}

export interface CreateInput {
  plataforma: 'trackmax' | 'traccar'
  nome: string
  max_veiculos: number
  valor: number
  valor_por_veiculo?: number | null
}

export async function create(input: CreateInput) {
  const valor_por_veiculo =
    input.valor_por_veiculo != null && input.valor_por_veiculo > 0
      ? input.valor_por_veiculo
      : input.max_veiculos > 0
      ? Math.round((input.valor / input.max_veiculos) * 100) / 100
      : 0

  return prisma.platform_plans.create({
    data: {
      plataforma: input.plataforma,
      nome: input.nome,
      max_veiculos: input.max_veiculos,
      valor: input.valor,
      valor_por_veiculo,
      status: 'ativo',
      created_at: new Date(),
      updated_at: new Date(),
    },
  })
}

export async function update(id: number, input: Partial<CreateInput> & { status?: 'ativo' | 'inativo' }) {
  await findOrFail(id)
  const data: Prisma.platform_plansUpdateInput = { updated_at: new Date() }
  if (input.plataforma !== undefined) data.plataforma = input.plataforma
  if (input.nome !== undefined) data.nome = input.nome
  if (input.max_veiculos !== undefined) data.max_veiculos = input.max_veiculos
  if (input.valor !== undefined) data.valor = input.valor
  if (input.valor_por_veiculo !== undefined && input.valor_por_veiculo !== null) {
    data.valor_por_veiculo = input.valor_por_veiculo
  } else if (input.valor !== undefined && input.max_veiculos !== undefined && input.max_veiculos > 0) {
    data.valor_por_veiculo = Math.round((input.valor / input.max_veiculos) * 100) / 100
  }
  if (input.status !== undefined) data.status = input.status
  return prisma.platform_plans.update({ where: { id: BigInt(id) }, data })
}

export async function remove(id: number) {
  await findOrFail(id)
  const count = await prisma.tenants.count({ where: { platform_plan_id: BigInt(id) } })
  if (count > 0) {
    throw errors.unprocessable(`Não e possível remover. ${count} empresa(s) usam este plano.`)
  }
  await prisma.platform_plans.delete({ where: { id: BigInt(id) } })
}
