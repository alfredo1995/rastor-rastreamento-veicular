import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma, sql, empty } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'
import { exigirClienteDoTenant } from '../../core/vinculos.js'

export const notificationsRouter = Router()
notificationsRouter.use('/notifications', requireAuth, requireTenant)

const TIPO = z.enum(['whatsapp', 'email', 'sms', 'sistema'])

const listSchema = paginationSchema.extend({
  status: z.string().optional(),
  tipo: z.string().optional(),
})

const createSchema = z.object({
  client_id: z.coerce.number().int().positive().optional().nullable(),
  tipo: TIPO,
  assunto: z.string().max(255).optional().nullable(),
  mensagem: z.string().min(1),
  destinatario: z.string().max(255).optional().nullable(),
})

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

// /notifications/unread-count ANTES de :id (e nao tem :id mas evita conflito futuro)
notificationsRouter.get('/notifications/unread-count', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const count = await prisma.notifications.count({
      where: { tenant_id: BigInt(tenantId), status: { in: ['pendente', 'enviado'] } },
    })
    success(res, { unread: count })
  } catch (e) { next(e) }
})

notificationsRouter.get('/notifications', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const params = listSchema.parse(req.query)

    const where: Prisma.notificationsWhereInput = { tenant_id: BigInt(tenantId) }
    if (params.status) where.status = params.status
    if (params.tipo) where.tipo = params.tipo

    const [total, items] = await prisma.$transaction([
      prisma.notifications.count({ where }),
      prisma.$queryRaw`
        SELECT n.*, c.nome AS client_nome
        FROM notifications n
        LEFT JOIN clients c ON c.id = n.client_id AND c.tenant_id = n.tenant_id
        WHERE n.tenant_id = ${BigInt(tenantId)}
          ${params.status ? sql`AND n.status = ${params.status}` : empty}
          ${params.tipo ? sql`AND n.tipo = ${params.tipo}` : empty}
        ORDER BY n.created_at DESC
        LIMIT ${params.per_page} OFFSET ${(params.page - 1) * params.per_page}
      `,
    ])
    paginated(res, items as unknown[], total, params.page, params.per_page)
  } catch (e) { next(e) }
})

// Criar notificacao e so do admin. Nenhuma tela cria por aqui, e a lista e da
// EMPRESA inteira (todos os perfis a leem): ate 16/09/2026 o instalador ou o
// vendedor podiam publicar aviso com o texto que quisessem, apresentado como
// mensagem do sistema a todos os colegas.
notificationsRouter.post('/notifications', requireProfile('admin'), async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const input = createSchema.parse(req.body)
    await exigirClienteDoTenant(input.client_id, tenantId)
    const item = await prisma.notifications.create({
      data: {
        tenant_id: BigInt(tenantId),
        client_id: input.client_id ? BigInt(input.client_id) : null,
        tipo: input.tipo,
        canal: input.tipo, // mantem compat com dashboard que filtra por canal
        assunto: input.assunto ?? null,
        mensagem: input.mensagem,
        destinatario: input.destinatario ?? null,
        status: 'pendente',
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    success(res, item, 'Notificacao criada.', 201)
  } catch (e) { next(e) }
})

notificationsRouter.post('/notifications/:id/read', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))
    const exists = await prisma.notifications.findFirst({ where: { id, tenant_id: BigInt(tenantId) }, select: { id: true } })
    if (!exists) throw errors.notFound('Notificacao nao encontrada.')
    const item = await prisma.notifications.update({
      where: { id }, data: { status: 'lido', updated_at: new Date() },
    })
    success(res, item, 'Notificacao lida.')
  } catch (e) { next(e) }
})
