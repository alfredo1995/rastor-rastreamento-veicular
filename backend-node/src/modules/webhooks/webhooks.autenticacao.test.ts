import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { subirApi, type ApiDeTeste } from '../../test-support/api.js'
import { prisma } from '../../config/database.js'

/**
 * Autenticacao dos webhooks de pagamento.
 *
 * Esta rota MOVE DINHEIRO: um POST aceito marca fatura como paga, o que tira o
 * cliente da regua de cobranca e pode desbloquear rastreador.
 *
 * O que a revisao de 19/08/2026 encontrou:
 *   - MercadoPago e PayTrackMax nao conferiam token NENHUM
 *   - o do Asaas conferia, mas deixava passar quando a empresa nao tinha
 *     cadastrado token — o que dava no mesmo para quem nao configurou
 *
 * Estes testes verificam no BANCO que o status da fatura nao mudou. Resposta
 * 401 nao prova nada sozinha: o que importa e a fatura continuar pendente.
 */

const MARCA = 'TESTE_WEBHOOK_AUTH'
const TOKEN_CERTO = 'token-de-webhook-desta-empresa'

let api: ApiDeTeste
let tenantId: bigint
let clienteId: bigint

async function criarFatura(provider: string, providerId: string): Promise<bigint> {
  const agora = new Date()
  const f = await prisma.invoices.create({
    data: {
      tenant_id: tenantId, client_id: clienteId, valor: 100, status: 'pendente',
      vencimento: agora, provider, provider_id: providerId,
      created_at: agora, updated_at: agora,
    },
  })
  return f.id
}

const statusDa = async (id: bigint) =>
  (await prisma.invoices.findUniqueOrThrow({ where: { id } })).status

/** Cadastra (ou remove) o token de webhook da empresa para um provedor. */
async function definirToken(provedor: string, token: string | null) {
  await prisma.tenant_integrations.deleteMany({ where: { tenant_id: tenantId, tipo: provedor } })
  if (token === null) return
  await prisma.tenant_integrations.create({
    data: {
      tenant_id: tenantId, tipo: provedor, status: 'ativo', api_secret: token,
      created_at: new Date(), updated_at: new Date(),
    },
  })
}

beforeAll(async () => {
  api = await subirApi()
  const sufixo = String(Date.now()).slice(-8)
  const agora = new Date()
  const t = await prisma.tenants.create({
    data: {
      empresa_nome: `${MARCA} ${sufixo}`, cnpj: `94.${sufixo.slice(0, 3)}.${sufixo.slice(3, 6)}/0001-94`,
      email: `wh.${sufixo}@webhook-teste.local`, status: 'ativo', plano: 'basico',
      created_at: agora, updated_at: agora,
    },
  })
  tenantId = t.id
  const c = await prisma.clients.create({
    data: {
      tenant_id: tenantId, nome: `Cliente ${MARCA}`, cpf_cnpj: `944${sufixo}`,
      status: 'ativo', created_at: agora, updated_at: agora,
    },
  })
  clienteId = c.id
})

beforeEach(async () => {
  await prisma.payments.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {})
  await prisma.invoices.deleteMany({ where: { tenant_id: tenantId } })
  await prisma.tenant_integrations.deleteMany({ where: { tenant_id: tenantId } })
})

afterAll(async () => {
  await prisma.payments.deleteMany({ where: { tenant_id: tenantId } }).catch(() => {})
  await prisma.invoices.deleteMany({ where: { tenant_id: tenantId } })
  await prisma.tenant_integrations.deleteMany({ where: { tenant_id: tenantId } })
  await prisma.clients.deleteMany({ where: { tenant_id: tenantId } })
  await prisma.tenants.deleteMany({ where: { id: tenantId } })
  await api.encerrar()
})

describe('MercadoPago — nao conferia nada', () => {
  it('sem token cadastrado, a fatura NAO vira paga', async () => {
    const id = await criarFatura('mercadopago', `mp-${Date.now()}`)
    const inv = await prisma.invoices.findUniqueOrThrow({ where: { id } })

    const r = await api.post('/api/webhooks/payments',
      { action: 'payment.updated', data: { id: inv.provider_id } }, { token: null })

    expect(r.status).toBe(401)
    expect(await statusDa(id), 'a fatura tem que continuar pendente').toBe('pendente')
  })

  it('com token cadastrado, o token errado nao passa', async () => {
    await definirToken('mercadopago', TOKEN_CERTO)
    const id = await criarFatura('mercadopago', `mp-${Date.now()}`)
    const inv = await prisma.invoices.findUniqueOrThrow({ where: { id } })

    const r = await api.post('/api/webhooks/payments',
      { action: 'payment.updated', data: { id: inv.provider_id } },
      { token: null, headers: { 'x-webhook-token': 'chute' } })

    expect(r.status).toBe(401)
    expect(await statusDa(id)).toBe('pendente')
  })

  it('com o token certo, a notificacao e aceita', async () => {
    await definirToken('mercadopago', TOKEN_CERTO)
    const id = await criarFatura('mercadopago', `mp-${Date.now()}`)
    const inv = await prisma.invoices.findUniqueOrThrow({ where: { id } })

    const r = await api.post('/api/webhooks/payments',
      { action: 'payment.updated', data: { id: inv.provider_id } },
      { token: null, headers: { 'x-webhook-token': TOKEN_CERTO } })

    expect(r.status).toBe(200)
    expect(await statusDa(id)).toBe('pago')
  })
})

describe('PayTrackMax — nao conferia nada', () => {
  it('sem token cadastrado, a fatura NAO vira paga', async () => {
    const id = await criarFatura('paytrackmax', `pt-${Date.now()}`)
    const inv = await prisma.invoices.findUniqueOrThrow({ where: { id } })

    const r = await api.post('/api/webhooks/payments',
      { provider: 'paytrackmax', status: 'paid', payment_id: inv.provider_id }, { token: null })

    expect(r.status).toBe(401)
    expect(await statusDa(id)).toBe('pendente')
  })

  it('com o token certo, a notificacao e aceita', async () => {
    await definirToken('paytrackmax', TOKEN_CERTO)
    const id = await criarFatura('paytrackmax', `pt-${Date.now()}`)
    const inv = await prisma.invoices.findUniqueOrThrow({ where: { id } })

    const r = await api.post('/api/webhooks/payments',
      { provider: 'paytrackmax', status: 'paid', payment_id: inv.provider_id },
      { token: null, headers: { 'x-webhook-token': TOKEN_CERTO } })

    expect(r.status).toBe(200)
    expect(await statusDa(id)).toBe('pago')
  })
})

describe('Asaas — deixava passar sem token', () => {
  it('sem token cadastrado, a fatura NAO vira paga', async () => {
    const id = await criarFatura('asaas', `pay_${Date.now()}`)
    const inv = await prisma.invoices.findUniqueOrThrow({ where: { id } })

    const r = await api.post('/api/webhooks/payments',
      { event: 'PAYMENT_RECEIVED', payment: { id: inv.provider_id, value: 100 } }, { token: null })

    expect(r.status).toBe(401)
    expect(await statusDa(id)).toBe('pendente')
  })

  it('com o token certo, a notificacao e aceita', async () => {
    await definirToken('asaas', TOKEN_CERTO)
    const id = await criarFatura('asaas', `pay_${Date.now()}`)
    const inv = await prisma.invoices.findUniqueOrThrow({ where: { id } })

    const r = await api.post('/api/webhooks/payments',
      { event: 'PAYMENT_RECEIVED', payment: { id: inv.provider_id, value: 100 } },
      { token: null, headers: { 'asaas-access-token': TOKEN_CERTO } })

    expect(r.status).toBe(200)
    expect(await statusDa(id)).toBe('pago')
  })
})

describe('fatura desconhecida', () => {
  it('responde 200 sem agir — o provedor reenviaria para sempre com erro', async () => {
    const r = await api.post('/api/webhooks/payments',
      { action: 'payment.updated', data: { id: 'nao-existe-em-lugar-nenhum' } }, { token: null })
    expect(r.status).toBe(200)
  })
})
