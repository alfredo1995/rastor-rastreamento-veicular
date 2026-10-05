import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'
import { exigirFornecedorDoTenant } from '../../core/vinculos.js'

export const operadorasRouter = Router()
operadorasRouter.use('/operadoras', requireAuth, requireTenant, requireProfile('admin', 'supervisor'))

const TIPO = z.enum(['movel', 'fixa', 'mvno'])

const createSchema = z.object({
  nome: z.string().min(1).max(100),
  tipo: TIPO.optional().nullable(),
  fornecedor_id: z.union([z.number(), z.string()]).optional().nullable(),
  tecnologias: z.string().optional().nullable(),
  contato: z.string().max(100).optional().nullable(),
  telefone: z.string().max(20).optional().nullable(),
  site: z.string().max(255).optional().nullable(),
  observacao: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
})
const updateSchema = createSchema.partial()

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant não definido.')
  return req.auth.tenantId
}

function toNullableBigInt(v: unknown): bigint | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return null
  return BigInt(n)
}

operadorasRouter.get('/operadoras', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const [items, counts] = await Promise.all([
      prisma.$queryRaw<unknown[]>`
        SELECT o.*, f.nome AS fornecedor_nome
        FROM operadoras o
        LEFT JOIN fornecedores f ON f.id = o.fornecedor_id AND f.tenant_id = o.tenant_id
        WHERE o.tenant_id = ${BigInt(tenantId)}
        ORDER BY o.nome ASC
      `,
      statusCounts(prisma, 'operadoras', tenantId, ['ativo', 'inativo']),
    ])
    res.json({ success: true, data: items, meta: { counts } })
  } catch (e) { next(e) }
})

operadorasRouter.post('/operadoras', async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body)
    await exigirFornecedorDoTenant(input.fornecedor_id, tid(req))
    const item = await prisma.operadoras.create({
      data: {
        tenant_id: BigInt(tid(req)),
        nome: input.nome,
        tipo: input.tipo ?? 'movel',
        fornecedor_id: toNullableBigInt(input.fornecedor_id),
        tecnologias: input.tecnologias ?? null,
        contato: input.contato ?? null,
        telefone: input.telefone ?? null,
        site: input.site ?? null,
        observacao: input.observacao ?? null,
        status: input.status ?? 'ativo',
        created_at: new Date(),
      },
    })
    success(res, item, 'Operadora cadastrada.', 201)
  } catch (e) { next(e) }
})

operadorasRouter.get('/operadoras/:id', async (req, res, next) => {
  try {
    const item = await prisma.operadoras.findFirst({
      where: { id: BigInt(Number(req.params.id)), tenant_id: BigInt(tid(req)) },
    })
    if (!item) throw errors.notFound('Operadora não encontrada.')
    success(res, item)
  } catch (e) { next(e) }
})

operadorasRouter.put('/operadoras/:id', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))
    const exists = await prisma.operadoras.findFirst({ where: { id, tenant_id: BigInt(tenantId) }, select: { id: true } })
    if (!exists) throw errors.notFound('Operadora não encontrada.')

    const input = updateSchema.parse(req.body ?? {})
    const data: Record<string, unknown> = { updated_at: new Date() }
    if ('nome' in input) data.nome = input.nome
    if ('tipo' in input) data.tipo = input.tipo
    await exigirFornecedorDoTenant(input.fornecedor_id, tenantId)
    if ('fornecedor_id' in input) data.fornecedor_id = toNullableBigInt(input.fornecedor_id)
    if ('tecnologias' in input) data.tecnologias = input.tecnologias
    if ('contato' in input) data.contato = input.contato
    if ('telefone' in input) data.telefone = input.telefone
    if ('site' in input) data.site = input.site
    if ('observacao' in input) data.observacao = input.observacao
    if ('status' in input) data.status = input.status

    const item = await prisma.operadoras.update({ where: { id }, data })
    success(res, item, 'Operadora atualizada.')
  } catch (e) { next(e) }
})

operadorasRouter.delete('/operadoras/:id', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))

    // Verifica vinculos antes de deletar
    const apnsCount = await prisma.apns.count({ where: { operadora_id: id, tenant_id: BigInt(tenantId) } })
    if (apnsCount > 0) throw errors.unprocessable('Operadora em uso por APNs. Remova os vinculos primeiro.')
    const pacotesCount = await prisma.pacotes_mb.count({ where: { operadora_id: id, tenant_id: BigInt(tenantId) } })
    if (pacotesCount > 0) throw errors.unprocessable('Operadora em uso por Pacotes MB. Remova os vinculos primeiro.')

    const removidos = await prisma.operadoras.deleteMany({ where: { id, tenant_id: BigInt(tenantId) } })
    // 404 quando nada foi apagado: id inexistente OU de outra empresa, com a
    // mesma resposta. Antes devolvia 200 "removido" sem ter removido nada.
    if (removidos.count === 0) throw errors.notFound('Registro não encontrado.')
    success(res, null, 'Operadora removida.')
  } catch (e) { next(e) }
})
