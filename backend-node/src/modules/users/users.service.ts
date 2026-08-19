import bcrypt from 'bcrypt'
import { prisma } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'
import type { Prisma } from '@prisma/client'
import { contem, igual } from '../../core/busca.js'

const PERFIL_USER = ['admin', 'financeiro', 'supervisor', 'vendedor', 'instalador', 'suporte'] as const
type PerfilUser = (typeof PERFIL_USER)[number]

export interface ListParams {
  tenantId: number
  page: number
  per_page: number
  search?: string
  perfil?: string
  status?: string
}

export async function list(p: ListParams) {
  const where: Prisma.usersWhereInput = { tenant_id: BigInt(p.tenantId) }
  if (p.search) {
    where.OR = [
      { nome: contem(p.search) },
      { email: contem(p.search) },
    ]
  }
  if (p.perfil) where.perfil = p.perfil as Prisma.usersWhereInput['perfil']
  if (p.status) where.status = p.status as 'ativo' | 'inativo'

  const [total, items, counts] = await Promise.all([
    prisma.users.count({ where }),
    prisma.users.findMany({
      where,
      orderBy: { nome: 'asc' },
      skip: (p.page - 1) * p.per_page,
      take: p.per_page,
      select: {
        id: true, tenant_id: true, nome: true, email: true, telefone: true,
        perfil: true, comissao: true, status: true, last_login: true,
        created_at: true, updated_at: true,
      },
    }),
    statusCounts(prisma, 'users', p.tenantId, ['ativo', 'inativo']),
  ])
  return { items, total, counts }
}

export async function findOrFail(id: number, tenantId: number) {
  const user = await prisma.users.findFirst({
    where: { id: BigInt(id), tenant_id: BigInt(tenantId) },
    select: {
      id: true, tenant_id: true, nome: true, email: true, telefone: true,
      perfil: true, comissao: true, status: true, last_login: true,
      created_at: true, updated_at: true,
    },
  })
  if (!user) throw errors.notFound('Usuario nao encontrado.')
  return user
}

export interface CreateInput {
  tenantId: number
  nome: string
  email: string
  senha: string
  telefone?: string | null
  perfil: PerfilUser
  comissao?: number | null
}

export async function create(input: CreateInput) {
  const existing = await prisma.users.findFirst({
    where: { email: igual(input.email), tenant_id: BigInt(input.tenantId) },
  })
  if (existing) {
    throw errors.unprocessable('Este e-mail ja esta cadastrado.', { email: ['E-mail ja em uso.'] })
  }

  const senhaHash = await bcrypt.hash(input.senha, 12)
  return prisma.users.create({
    data: {
      tenant_id: BigInt(input.tenantId),
      nome: input.nome,
      email: input.email,
      senha: senhaHash,
      telefone: input.telefone ?? null,
      perfil: input.perfil,
      comissao: input.comissao ?? 0,
      status: 'ativo',
      created_at: new Date(),
      updated_at: new Date(),
    },
    select: {
      id: true, tenant_id: true, nome: true, email: true, telefone: true,
      perfil: true, comissao: true, status: true, created_at: true,
    },
  })
}

export interface UpdateInput {
  nome?: string
  email?: string
  senha?: string
  telefone?: string | null
  perfil?: PerfilUser
  comissao?: number | null
  status?: 'ativo' | 'inativo'
}

export async function update(id: number, tenantId: number, input: UpdateInput) {
  await findOrFail(id, tenantId)

  if (input.email) {
    const dupe = await prisma.users.findFirst({
      where: { email: igual(input.email), tenant_id: BigInt(tenantId), NOT: { id: BigInt(id) } },
    })
    if (dupe) throw errors.unprocessable('Este e-mail ja esta cadastrado.')
  }

  const data: Prisma.usersUpdateInput = { updated_at: new Date() }
  if (input.nome !== undefined) data.nome = input.nome
  if (input.email !== undefined) data.email = input.email
  if (input.telefone !== undefined) data.telefone = input.telefone
  if (input.perfil !== undefined) data.perfil = input.perfil
  if (input.comissao !== undefined && input.comissao !== null) data.comissao = input.comissao
  if (input.status !== undefined) data.status = input.status
  if (input.senha) {
    data.senha = await bcrypt.hash(input.senha, 12)
    // Definir senha e o que libera a conta importada: sem isto, `login`
    // continuaria recusando para sempre (ver auth.service.ts).
    data.must_change_password = 0
  }

  return prisma.users.update({
    where: { id: BigInt(id) },
    data,
    select: {
      id: true, tenant_id: true, nome: true, email: true, telefone: true,
      perfil: true, comissao: true, status: true,
    },
  })
}

export async function softDelete(id: number, tenantId: number, currentUserId: number) {
  if (id === currentUserId) {
    throw errors.forbidden('Voce nao pode desativar sua propria conta.')
  }
  await findOrFail(id, tenantId)
  await prisma.users.update({
    where: { id: BigInt(id) },
    data: { status: 'inativo', updated_at: new Date() },
  })
}
