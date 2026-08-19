import { Router, type Response } from 'express'
import crypto from 'node:crypto'
import { prisma } from '../../config/database.js'
import { success } from '../../core/response.js'
import { logger } from '../../utils/logger.js'
import { env } from '../../config/env.js'
import { maybeDecrypt } from '../../core/crypto.js'
import { limitarRotaPublica, LIMITES } from '../../middleware/public-rate-limit.js'
import { registrarPagamento } from '../../services/billing/asaas-gateway.js'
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
 *   1. AUTENTICACAO, para os TRES provedores. Cada empresa cadastra o token
 *      do webhook em `tenant_integrations` (tipo do provedor, campo
 *      `api_secret`, cifrado); a notificacao so e aceita se o header conferir,
 *      comparado em tempo constante. **Sem token cadastrado, recusa** — antes
 *      o Asaas deixava passar e os outros dois nao conferiam nada. A
 *      escapatoria e `WEBHOOK_PAGAMENTO_SEM_TOKEN`, para quem precisa de tempo
 *      para cadastrar, e ela avisa no log a cada chamada.
 *
 *   1b. RATE LIMIT. Sem freio, o `provider_id` e enumeravel a partir da
 *      internet e cada tentativa consulta `invoices`.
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

// Rota publica que MOVE DINHEIRO no sistema. Sem freio, o `provider_id` e
// enumeravel a partir da internet, e cada tentativa consulta `invoices`.
webhooksRouter.use('/webhooks', limitarRotaPublica(LIMITES.webhookPagamento))

/**
 * O token que o provedor manda. Cada um usa um header proprio; aceitar os
 * tres aqui evita espalhar essa diferenca pelos handlers.
 */
function tokenDoHeader(req: { headers: Record<string, unknown> }): string | null {
  for (const h of ['asaas-access-token', 'x-webhook-token', 'x-signature']) {
    const v = req.headers[h]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return null
}

/** Resposta unica para notificacao nao autorizada, com registro. */
function recusar(res: Response, provedor: string, ip?: string): void {
  logger.warn({ evento: 'webhook_negado', provedor, ip }, 'notificacao de pagamento recusada')
  res.status(401).json({ success: false, message: 'Notificacao nao autorizada.' })
}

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
      const r = await handleAsaas(payload, event, tokenDoHeader(req), req.ip)
      if (!r.autorizado) { recusar(res, 'asaas', req.ip); return }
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
      const r = await handleMercadoPago(action, String(data.id), tokenDoHeader(req), req.ip)
      if (!r.autorizado) { recusar(res, 'mercadopago', req.ip); return }
      success(res, null, 'Webhook MercadoPago processado.')
      return
    }
    if (provider === 'paytrackmax') {
      const r = await handlePayTrackMax(payload, tokenDoHeader(req), req.ip)
      if (!r.autorizado) { recusar(res, 'paytrackmax', req.ip); return }
      success(res, null, 'Webhook PayTrackMax processado.')
      return
    }

    success(res, null, 'Webhook recebido.')
  } catch (e) { next(e) }
})

/**
 * Token de webhook que a empresa cadastrou para um provedor.
 *
 * Fica em `tenant_integrations` (tipo = nome do provedor, campo `api_secret`),
 * cifrado. E o mesmo lugar de onde o Asaas ja lia o seu — os outros dois
 * provedores passaram a usar a mesma convencao em vez de nao conferir nada.
 */
async function tokenDoWebhook(tenantId: bigint, provedor: string): Promise<string | null> {
  const integ = await prisma.tenant_integrations.findFirst({
    where: { tenant_id: tenantId, tipo: provedor, status: 'ativo' },
    select: { api_secret: true },
  })
  if (!integ?.api_secret) return null
  const valor = maybeDecrypt(integ.api_secret, env.APP_KEY)
  return valor.trim() || null
}

/**
 * Decide se uma notificacao pode agir sobre a fatura.
 *
 * Regra: **sem token cadastrado, a notificacao e recusada.** Antes, MercadoPago
 * e PayTrackMax nao conferiam absolutamente nada — um `POST` com o
 * `provider_id` certo marcava fatura como paga sem pagamento nenhum, tirava o
 * cliente da regua de cobranca e podia desbloquear rastreador. O Asaas
 * conferia, mas deixava passar quando o tenant nao tinha cadastrado token
 * ("fail open"), o que dava no mesmo para quem nao configurou.
 *
 * A escapatoria `WEBHOOK_PAGAMENTO_SEM_TOKEN=true` existe para quem ja estava
 * em producao recebendo notificacao sem token e precisa de tempo para
 * cadastrar — e nao para ficar ligada. Ela registra aviso em toda chamada.
 */
async function notificacaoAutorizada(
  tenantId: bigint,
  provedor: string,
  tokenRecebido: string | null,
  ip?: string
): Promise<boolean> {
  const esperado = await tokenDoWebhook(tenantId, provedor)

  if (!esperado) {
    if (env.WEBHOOK_PAGAMENTO_SEM_TOKEN) {
      logger.warn(
        { evento: 'webhook_sem_token', provedor, tenant_id: String(tenantId), ip },
        'notificacao de pagamento aceita SEM autenticacao — cadastre api_secret na integracao'
      )
      return true
    }
    logger.warn(
      { evento: 'webhook_sem_token_recusado', provedor, tenant_id: String(tenantId), ip },
      'notificacao de pagamento recusada: a empresa nao cadastrou o token do webhook'
    )
    return false
  }

  return !!tokenRecebido && tokensConferem(esperado, tokenRecebido)
}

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

  if (!(await notificacaoAutorizada(inv.tenant_id, 'asaas', tokenRecebido, ip))) {
    return { autorizado: false }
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

async function handleMercadoPago(
  action: string,
  providerId: string,
  tokenRecebido: string | null,
  ip?: string
): Promise<{ autorizado: boolean }> {
  const inv = await prisma.invoices.findFirst({
    where: { provider: 'mercadopago', provider_id: providerId },
    select: { id: true, tenant_id: true },
  })
  // Fatura desconhecida: nada a fazer e nada a proteger.
  if (!inv) return { autorizado: true }

  if (!(await notificacaoAutorizada(inv.tenant_id, 'mercadopago', tokenRecebido, ip))) {
    return { autorizado: false }
  }

  if (action === 'payment.updated' || action === 'payment.created') {
    await prisma.invoices.update({
      where: { id: inv.id }, data: { status: 'pago', updated_at: new Date() },
    })
  }
  return { autorizado: true }
}

async function handlePayTrackMax(
  payload: Record<string, unknown>,
  tokenRecebido: string | null,
  ip?: string
): Promise<{ autorizado: boolean }> {
  const status = String(payload.status ?? '')
  const providerId = (payload.payment_id ?? payload.id) ? String(payload.payment_id ?? payload.id) : null
  if (!providerId) return { autorizado: true }

  const inv = await prisma.invoices.findFirst({
    where: { provider: 'paytrackmax', provider_id: providerId },
    select: { id: true, tenant_id: true },
  })
  if (!inv) return { autorizado: true }

  if (!(await notificacaoAutorizada(inv.tenant_id, 'paytrackmax', tokenRecebido, ip))) {
    return { autorizado: false }
  }

  const newStatus = PAYTRACKMAX_STATUS_MAP[status]
  if (newStatus) {
    await prisma.invoices.update({
      where: { id: inv.id }, data: { status: newStatus, updated_at: new Date() },
    })
  }
  return { autorizado: true }
}
