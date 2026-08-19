import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'
import type { WhatsAppService } from '../../services/whatsapp/whatsapp-service.js'
import { servicoDeWhatsAppDoTenant } from '../../workers/fila-whatsapp.js'

export const whatsappRouter = Router()
whatsappRouter.use('/whatsapp', requireAuth, requireTenant, requireProfile('admin'))

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

// A montagem do cliente mora no worker da fila: as duas copias que existiam
// aqui e la divergiriam no primeiro campo novo de integracao.
const getService = (tenantId: number): Promise<WhatsAppService | null> =>
  servicoDeWhatsAppDoTenant(BigInt(tenantId))

whatsappRouter.get('/whatsapp/status', async (req, res, next) => {
  try {
    const svc = await getService(tid(req))
    if (!svc) {
      success(res, { connected: false, message: 'WhatsApp nao configurado.' })
      return
    }
    success(res, { connected: true, message: 'Configuracao encontrada.' })
  } catch (e) { next(e) }
})

whatsappRouter.get('/whatsapp/qrcode', async (req, res, next) => {
  try {
    const svc = await getService(tid(req))
    if (!svc) throw errors.unprocessable('WhatsApp nao configurado para este tenant.')
    const session = String(req.query.instance ?? 'default')
    const result = await svc.getQrCode(session)
    success(res, result)
  } catch (e) { next(e) }
})

const sendSchema = z.object({
  numero: z.string().min(1),
  mensagem: z.string().min(1),
  cliente_nome: z.string().optional().nullable(),
})
whatsappRouter.post('/whatsapp/send', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const svc = await getService(tenantId)
    if (!svc) throw errors.unprocessable('WhatsApp nao configurado.')

    const input = sendSchema.parse(req.body)
    const result = await svc.sendText(input.numero, input.mensagem)

    await prisma.whatsapp_queue.create({
      data: {
        tenant_id: BigInt(tenantId),
        numero: input.numero,
        cliente_nome: input.cliente_nome ?? null,
        texto: input.mensagem,
        status: 'enviado',
        enviado_em: new Date(),
        created_at: new Date(),
      },
    })
    success(res, result, 'Mensagem enviada.')
  } catch (e) { next(e) }
})

const sendMediaSchema = z.object({
  numero: z.string().min(1),
  media_url: z.string().min(1),
  caption: z.string().optional().nullable(),
})
whatsappRouter.post('/whatsapp/send-media', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const svc = await getService(tenantId)
    if (!svc) throw errors.unprocessable('WhatsApp nao configurado.')

    const input = sendMediaSchema.parse(req.body)
    const result = await svc.sendMedia(input.numero, input.media_url, input.caption ?? '')
    success(res, result, 'Midia enviada.')
  } catch (e) { next(e) }
})

const historySchema = paginationSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
})
whatsappRouter.get('/whatsapp/history', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const params = historySchema.parse(req.query)
    const perPage = 20

    const [total, items] = await prisma.$transaction([
      prisma.whatsapp_queue.count({ where: { tenant_id: BigInt(tenantId) } }),
      prisma.whatsapp_queue.findMany({
        where: { tenant_id: BigInt(tenantId) },
        orderBy: { created_at: 'desc' },
        skip: (params.page - 1) * perPage,
        take: perPage,
      }),
    ])
    paginated(res, items, total, params.page, perPage)
  } catch (e) { next(e) }
})
