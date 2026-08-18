import { Router } from 'express'
import crypto from 'node:crypto'
import { prisma } from '../../config/database.js'
import { success } from '../../core/response.js'
import { logger } from '../../utils/logger.js'
import { carregarConfigAsaas, registrarPagamento } from '../../services/billing/asaas-gateway.js'
import type { AsaasInvoice } from '../../services/billing/asaas-service.js'
import { aplicarEventoWebhook } from '../../services/fiscal/nfse-service.js'

/**
 * Webhooks PUBLICOS (sem JWT) — chamados por Asaas/MercadoPago/PayTrackMax.
 * Detecta o provedor pelo formato do payload e atualiza invoice.status.
 *
 * ATENCAO — esta rota move dinheiro no sistema: um POST aceito marca fatura
 * como paga, o que tira o cliente da regua de cobranca e pode desbloquear
 * rastreador. Duas defesas foram acrescentadas:
 *
 *   1. AUTENTICACAO. O Asaas envia no header `asaas-access-token` o valor
 *      configurado no painel dele. Quando o tenant tem esse token cadastrado
 *      (tenant_integrations tipo='asaas', campo api_secret), a notificacao so
 *      e aceita se o header conferir — comparado em tempo constante. Sem o
 *      token cadastrado, a notificacao ainda passa (nao quebrar quem ja esta
 *      em producao), mas fica registrada como pendencia no log e no
 *      /billing/asaas/status.
 *
 *   2. IDEMPOTENCIA. O Asaas reenvia a notificacao ate receber 200. O
 *      pagamento e gravado com chave unica (provider, provider_id), entao a
 *      reentrega nao vira um segundo pagamento da mesma fatura.
 *
 * A resposta e sempre 200 quando o payload e legitimo mas nao casa com
 * nenhuma fatura: devolver erro faria o Asaas reenviar para sempre uma
 * notificacao que nunca vai ser processada.
 */

export const webhooksRouter = Router()

const ASAAS_STATUS_MAP: Record<string, string> = {
  PAYMENT_RECEIVED: 'pago',
  PAYMENT_CONFIRMED: 'pago',
  PAYMENT_RECEIVED_IN_CASH: 'pago',
  PAYMENT_OVERDUE: 'atrasado',
  PAYMENT_DELETED: 'cancelado',
  PAYMENT_REFUNDED: 'cancelado',
  PAYMENT_CHARGEBACK_REQUESTED: 'cancelado',
}

/** Eventos que representam dinheiro efetivamente recebido. */
const ASAAS_EVENTOS_PAGOS = new Set([
  'PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED_IN_CASH',
])

const PAYTRACKMAX_STATUS_MAP: Record<string, string> = {
  paid: 'pago',
  approved: 'pago',
  overdue: 'atrasado',
  cancelled: 'cancelado',
  refunded: 'cancelado',
}

webhooksRouter.post('/webhooks/payments', async (req, res, next) => {
  try {
    const payload = (req.body ?? {}) as Record<string, unknown>
    const event = payload.event as string | undefined
    const action = payload.action as string | undefined
    const provider = (payload.provider as string | undefined) ?? (req.headers['x-provider'] as string | undefined)

    if (event && event.startsWith('PAYMENT')) {
      const tokenRecebido = req.headers['asaas-access-token']
      const r = await handleAsaas(payload, event, typeof tokenRecebido === 'string' ? tokenRecebido : null, req.ip)
      if (!r.autorizado) {
        logger.warn({ evento: 'webhook_asaas_negado', event, ip: req.ip }, 'webhook Asaas com token invalido')
        res.status(401).json({ success: false, message: 'Token de webhook invalido.' })
        return
      }
      success(res, null, 'Webhook Asaas processado.')
      return
    }
    // INVOICE_* sao os eventos de nota fiscal. Chegam pela mesma URL dos
    // eventos de cobranca, com o objeto `invoice` no lugar de `payment`.
    //
    // Nao ha conferencia de token aqui de proposito: diferente do evento de
    // pagamento, este nao muda dinheiro nem libera nada — so copia o status
    // que a prefeitura devolveu para uma nota que ESTE sistema criou (a busca
    // e pelo id do provedor). Evento forjado sobre id inexistente e ignorado.
    if (event && event.startsWith('INVOICE')) {
      const nf = payload.invoice as Record<string, unknown> | undefined
      const r = nf ? await aplicarEventoWebhook(nf as AsaasInvoice) : { atualizada: false }
      logger.info(
        { evento: 'webhook_nfse', event, provider_id: nf?.id ?? null, atualizada: r.atualizada },
        'evento de nota fiscal recebido'
      )
      success(res, null, 'Webhook de nota fiscal processado.')
      return
    }

    const data = payload.data as Record<string, unknown> | undefined
    if (action && data && data.id) {
      await handleMercadoPago(action, String(data.id))
      success(res, null, 'Webhook MercadoPago processado.')
      return
    }
    if (provider === 'paytrackmax') {
      await handlePayTrackMax(payload)
      success(res, null, 'Webhook PayTrackMax processado.')
      return
    }

    success(res, null, 'Webhook recebido.')
  } catch (e) { next(e) }
})

/** Comparacao em tempo constante — evita descobrir o token byte a byte. */
function tokensConferem(esperado: string, recebido: string): boolean {
  const a = Buffer.from(esperado)
  const b = Buffer.from(recebido)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

async function handleAsaas(
  payload: Record<string, unknown>,
  event: string,
  tokenRecebido: string | null,
  ip?: string
): Promise<{ autorizado: boolean }> {
  const payment = payload.payment as Record<string, unknown> | undefined
  const providerId = payment?.id ? String(payment.id) : null
  if (!providerId) return { autorizado: true }

  const inv = await prisma.invoices.findFirst({
    where: { provider: 'asaas', provider_id: providerId },
    select: { id: true, tenant_id: true, status: true, valor: true },
  })
  // Fatura desconhecida: nada a fazer e nada a proteger. Responder OK evita
  // reentrega infinita de uma notificacao que nunca vai casar.
  if (!inv) return { autorizado: true }

  const cfg = await carregarConfigAsaas(inv.tenant_id)
  if (cfg?.webhookToken) {
    if (!tokenRecebido || !tokensConferem(cfg.webhookToken, tokenRecebido)) {
      return { autorizado: false }
    }
  } else {
    logger.warn(
      { evento: 'webhook_asaas_sem_token', tenant_id: String(inv.tenant_id), ip },
      'webhook de pagamento aceito sem autenticacao — cadastre o token do webhook na integracao Asaas'
    )
  }

  const newStatus = ASAAS_STATUS_MAP[event]
  if (!newStatus) return { autorizado: true }

  if (newStatus !== inv.status) {
    await prisma.invoices.update({
      where: { id: inv.id }, data: { status: newStatus, updated_at: new Date() },
    })
  }

  if (ASAAS_EVENTOS_PAGOS.has(event)) {
    await registrarPagamento({
      tenantId: inv.tenant_id,
      invoiceId: inv.id,
      valor: Number(payment?.value ?? inv.valor),
      metodo: typeof payment?.billingType === 'string' ? payment.billingType : null,
      providerId,
      dataPagamento: dataDoPagamento(payment),
    })
  }

  return { autorizado: true }
}

function dataDoPagamento(payment: Record<string, unknown> | undefined): Date {
  const bruta = payment?.clientPaymentDate ?? payment?.paymentDate
  if (typeof bruta === 'string') {
    const d = new Date(bruta)
    if (!isNaN(d.getTime())) return d
  }
  return new Date()
}

async function handleMercadoPago(action: string, providerId: string): Promise<void> {
  const inv = await prisma.invoices.findFirst({
    where: { provider: 'mercadopago', provider_id: providerId },
    select: { id: true },
  })
  if (inv && (action === 'payment.updated' || action === 'payment.created')) {
    await prisma.invoices.update({
      where: { id: inv.id }, data: { status: 'pago', updated_at: new Date() },
    })
  }
}

async function handlePayTrackMax(payload: Record<string, unknown>): Promise<void> {
  const status = String(payload.status ?? '')
  const providerId = (payload.payment_id ?? payload.id) ? String(payload.payment_id ?? payload.id) : null
  if (!providerId) return

  const inv = await prisma.invoices.findFirst({
    where: { provider: 'paytrackmax', provider_id: providerId },
    select: { id: true },
  })
  if (!inv) return
  const newStatus = PAYTRACKMAX_STATUS_MAP[status]
  if (newStatus) {
    await prisma.invoices.update({
      where: { id: inv.id }, data: { status: newStatus, updated_at: new Date() },
    })
  }
}
