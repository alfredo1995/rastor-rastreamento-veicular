/**
 * A DATA DO PAGAMENTO, que a consulta jogava fora.
 *
 * ─── O defeito, achado em 30/08/2026 ──────────────────────────────────
 *
 * `CobrancaNoGateway` nao tinha campo para "quando foi pago", e
 * `conferirNoGateway` devolvia `pagoEm: null` fixo. Quem gravava caia no
 * `new Date()` do momento — a hora em que a notificacao chegou.
 *
 * Enquanto o webhook chega na hora isso quase nao aparece. O caminho que
 * expoe e o outro: `conferir-cobrancas` roda todo dia as 07:00 justamente
 * para recuperar notificacao PERDIDA, e ali o pagamento pode ter acontecido
 * dias antes. Registrado com a data de hoje, ele entra no mes errado — e na
 * virada do mes isso muda de qual competencia e a receita.
 *
 * O adaptador SEMPRE soube a data: `dataDoPagamento` existe desde a v6.6.0 e
 * era usada so no caminho do webhook. Ela nao estava faltando; estava sendo
 * descartada uma funcao adiante.
 */

import { describe, it, expect } from 'vitest'
import { adaptadorAsaasCom } from './asaas.adaptador.js'
import type { AsaasService } from '../asaas-service.js'

/** Um AsaasService que devolve a cobranca pedida e nada mais. */
function asaasQueDevolve(charge: Record<string, unknown>): AsaasService {
  return {
    getCharge: async () => ({ success: true, data: charge }),
    // Sem PIX e sem boleto: `montarCobranca` tolera falha nas duas, e o que
    // se mede aqui e a data.
    getPixQrCode: async () => ({ success: false, data: null }),
    getBoletoLine: async () => ({ success: false, data: null }),
  } as unknown as AsaasService
}

const BASE = {
  id: 'pay_x1',
  billingType: 'BOLETO',
  value: 5,
  dueDate: '2026-08-31',
  invoiceUrl: 'https://www.asaas.com/i/x1',
  bankSlipUrl: 'https://www.asaas.com/b/pdf/x1',
}

describe('consulta ao Asaas: a data do pagamento vem junto', () => {
  it('cobranca paga devolve a data que o Asaas informou', async () => {
    const g = adaptadorAsaasCom(asaasQueDevolve({ ...BASE, status: 'RECEIVED', paymentDate: '2026-08-28' }))
    const r = await g.consultarCobranca('pay_x1')

    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.dados.status).toBe('pago')
    // O dia importa mais que a hora: e ele que decide a competencia.
    expect(r.dados.pagoEm?.toISOString().slice(0, 10)).toBe('2026-08-28')
  })

  it('`clientPaymentDate` ganha de `paymentDate`', async () => {
    // O Asaas manda as duas: `paymentDate` e quando o dinheiro caiu na conta,
    // `clientPaymentDate` e quando o CLIENTE pagou. Para dizer se ele pagou
    // dentro do prazo, quem vale e a segunda.
    const g = adaptadorAsaasCom(asaasQueDevolve({
      ...BASE, status: 'RECEIVED', paymentDate: '2026-08-30', clientPaymentDate: '2026-08-28',
    }))
    const r = await g.consultarCobranca('pay_x1')

    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.dados.pagoEm?.toISOString().slice(0, 10)).toBe('2026-08-28')
  })

  it('recebida em dinheiro tambem e pagamento, e tambem tem data', async () => {
    const g = adaptadorAsaasCom(asaasQueDevolve({
      ...BASE, status: 'RECEIVED_IN_CASH', paymentDate: '2026-08-30',
    }))
    const r = await g.consultarCobranca('pay_x1')

    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.dados.status).toBe('pago')
    expect(r.dados.pagoEm).not.toBeNull()
  })

  it('cobranca PENDENTE nao inventa data', async () => {
    // Sem isto, um `new Date()` de conveniencia faria toda cobranca em aberto
    // parecer paga hoje para quem le so o campo.
    const g = adaptadorAsaasCom(asaasQueDevolve({ ...BASE, status: 'PENDING' }))
    const r = await g.consultarCobranca('pay_x1')

    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.dados.status).toBe('pendente')
    expect(r.dados.pagoEm).toBeNull()
  })
})
