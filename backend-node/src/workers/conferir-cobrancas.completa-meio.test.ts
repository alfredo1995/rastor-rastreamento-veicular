/**
 * A CONFERENCIA DIARIA PREENCHE A COBRANCA QUE NASCEU SEM COMO PAGAR.
 *
 * ─── O defeito, medido em producao em 30/08/2026 ──────────────────────
 *
 * Emitir sao tres idas ao gateway — criar, buscar o PIX, buscar a linha
 * digitavel. As duas ultimas sao tolerantes a falha de proposito: derrubar a
 * emissao porque o QR Code nao veio trocaria cobranca incompleta por cobranca
 * nenhuma. O preco e que a fatura pode nascer sem PIX e sem linha.
 *
 * Ate aqui, NADA a preencheria depois. Aconteceu duas vezes no mesmo dia, por
 * motivos diferentes: a chave PIX da conta foi criada as 13:05 e tres cobrancas
 * ja emitidas ficaram do lado errado do minuto; e o WAF do Asaas bloqueou a
 * rajada, deixando a fatura 96 com cobranca criada e nenhum dos dois campos.
 *
 * `sincronizar` passou a preencher no mesmo dia, mas ele e um BOTAO: depende de
 * alguem suspeitar de uma fatura especifica. O sintoma deste defeito e o
 * cliente abrir o portal e nao achar como pagar — nao chega a ninguem.
 *
 * ─── O que estes testes cobram ────────────────────────────────────────
 *
 * Que o worker preencha o que falta, que NAO apague o que ja existe, e — a
 * metade que costuma faltar — que ele nao escreva quando nao ha nada a fazer.
 * Um `update` incondicional carimbaria `updated_at` em 200 faturas por dia, e
 * a coluna deixaria de responder "quando esta fatura mexeu pela ultima vez".
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

const faturasEmAberto = vi.fn()
const gravado = vi.fn()
vi.mock('../config/database.js', () => ({
  prisma: {
    tenants: {
      findUnique: async () => ({ integ_billing_tipo: 'asaas' }),
      findMany: async () => [{ id: 2n }],
    },
    invoices: {
      findMany: () => faturasEmAberto(),
      update: (a: unknown) => { gravado(a); return Promise.resolve({}) },
    },
  },
}))

const consulta = vi.fn()
vi.mock('../services/billing/registro.js', () => ({
  gatewayDaEmpresa: async () => ({
    gateway: { chave: 'asaas', consultarCobranca: () => consulta() },
    registro: { capacidades: { consulta: true } },
  }),
}))

const { conferirCobrancasDoTenant, PAUSA_ENTRE_FATURAS_MS } =
  await import('./conferir-cobrancas.js')

/** Nos testes a pausa e zero: o que se afirma e o comportamento, nao o relogio. */
const SEM_PAUSA = 0

/** O que o gateway devolve para uma cobranca completa e ainda pendente. */
const NO_GATEWAY = {
  ok: true,
  dados: {
    id: 'pay_x', status: 'pendente', meio: 'indefinido', valor: 79.9,
    vencimento: '2026-09-10', pagoEm: null,
    linkPagamento: 'https://asaas/i/x', linkBoleto: 'https://asaas/b/x',
    linhaDigitavel: '46191110000000000004',
    pix: { copiaECola: '00020101021226800014br.gov.bcb.pix', qrcodeBase64: 'iVBORw0KGgo=' },
  },
}

/** A fatura como ela esta no banco antes da rodada. */
const FATURA_COMPLETA = {
  id: 96n, provider_id: 'pay_x', status: 'pendente',
  qr_code: '00020101021226800014br.gov.bcb.pix',
  linha_digitavel: '46191110000000000004',
  link_boleto: 'https://asaas/b/x',
}

beforeEach(() => {
  faturasEmAberto.mockReset()
  gravado.mockReset()
  consulta.mockReset()
  consulta.mockResolvedValue(NO_GATEWAY)
})

function ultimoData(): Record<string, unknown> {
  const chamada = gravado.mock.calls.at(-1)?.[0] as { data: Record<string, unknown> }
  return chamada.data
}

describe('conferencia diaria: o meio de pagamento que faltou', () => {
  it('preenche o PIX e a linha que a cobranca nao tinha', async () => {
    // Exatamente a fatura 96 de producao: cobranca criada, e nenhum dos dois
    // campos, porque o gateway recusou as duas chamadas seguintes.
    faturasEmAberto.mockResolvedValue([
      { ...FATURA_COMPLETA, qr_code: null, linha_digitavel: null },
    ])

    const r = await conferirCobrancasDoTenant(2n, SEM_PAUSA)

    expect(r.completadas).toBe(1)
    const d = ultimoData()
    expect(d.qr_code).toBe('00020101021226800014br.gov.bcb.pix')
    expect(d.linha_digitavel).toBe('46191110000000000004')
  })

  it('nao conta como mudanca de status — sao coisas diferentes', async () => {
    // `mudaram` e dinheiro que se moveu sem o webhook avisar. Somar a isso a
    // cobranca que so estava incompleta faria o numero de webhooks perdidos
    // parecer maior do que e, e e por ele que se decide investigar o gateway.
    faturasEmAberto.mockResolvedValue([{ ...FATURA_COMPLETA, qr_code: null }])

    const r = await conferirCobrancasDoTenant(2n, SEM_PAUSA)

    expect(r.completadas).toBe(1)
    expect(r.mudaram).toBe(0)
    expect(ultimoData().status).toBeUndefined()
  })

  it('nao escreve nada quando a fatura ja esta completa', async () => {
    faturasEmAberto.mockResolvedValue([FATURA_COMPLETA])

    const r = await conferirCobrancasDoTenant(2n, SEM_PAUSA)

    expect(gravado).not.toHaveBeenCalled()
    expect(r.completadas).toBe(0)
    expect(r.conferidas).toBe(1)
  })

  it('o que o gateway nao devolveu nao apaga o que a fatura tem', async () => {
    // Consulta que volta sem PIX, numa fatura que TEM PIX e nao tem linha.
    // Preencher a linha nao pode ser a forma de perder o PIX.
    consulta.mockResolvedValue({
      ok: true,
      dados: { ...NO_GATEWAY.dados, pix: undefined },
    })
    faturasEmAberto.mockResolvedValue([{ ...FATURA_COMPLETA, linha_digitavel: null }])

    await conferirCobrancasDoTenant(2n, SEM_PAUSA)

    const d = ultimoData()
    expect(d.linha_digitavel).toBe('46191110000000000004')
    expect('qr_code' in d).toBe(false)
  })

  it('status mudou E faltava meio: uma escrita so, com as duas coisas', async () => {
    // Duas escritas deixariam a fatura, por um instante, paga e sem como pagar
    // — e dobrariam a ida ao banco por fatura numa rodada de ate 200.
    consulta.mockResolvedValue({
      ok: true,
      dados: { ...NO_GATEWAY.dados, status: 'atrasado' },
    })
    faturasEmAberto.mockResolvedValue([{ ...FATURA_COMPLETA, qr_code: null }])

    const r = await conferirCobrancasDoTenant(2n, SEM_PAUSA)

    expect(gravado).toHaveBeenCalledTimes(1)
    expect(r.mudaram).toBe(1)
    expect(r.completadas).toBe(1)
    const d = ultimoData()
    expect(d.status).toBe('atrasado')
    expect(d.qr_code).toBe('00020101021226800014br.gov.bcb.pix')
  })

  it('cobranca que o gateway nao encontra nao vira escrita', async () => {
    consulta.mockResolvedValue({ ok: false, erro: 'Cobranca nao encontrada no Asaas.' })
    faturasEmAberto.mockResolvedValue([{ ...FATURA_COMPLETA, qr_code: null }])

    const r = await conferirCobrancasDoTenant(2n, SEM_PAUSA)

    expect(gravado).not.toHaveBeenCalled()
    expect(r.erros).toBe(1)
    expect(r.completadas).toBe(0)
  })
})

describe('o ritmo que o gateway aceita', () => {
  it('a pausa de producao respeita o limite que o Asaas publica', () => {
    // Medido no cabecalho de toda resposta do Asaas:
    //
    //     ratelimit-limit: 10    ratelimit-reset: 9
    //
    // Dez requisicoes a cada ~9s, ou seja ~1,11 por segundo. Cada fatura
    // conferida sao TRES chamadas: consultar, buscar o PIX, buscar a linha.
    //
    // Esta afirmacao existe para que ninguem "otimize" o intervalo para baixo
    // sem refazer a conta — que foi como a emissao apanhou duas vezes no mesmo
    // dia, com 1,5s e depois 5s escolhidos a dedo.
    const CHAMADAS_POR_FATURA = 3
    const REQ_POR_SEGUNDO_PERMITIDO = 10 / 9

    const reqPorSegundo = CHAMADAS_POR_FATURA / (PAUSA_ENTRE_FATURAS_MS / 1000)

    // Metade do teto, e nao "abaixo dele": o limite e por IP e a VPS e
    // compartilhada com outros sistemas.
    expect(reqPorSegundo).toBeLessThanOrEqual(REQ_POR_SEGUNDO_PERMITIDO * 0.5)
  })

  it('espera entre uma fatura e a seguinte', async () => {
    // Sem a pausa isto fecha em milissegundos — e foi assim que o WAF do Asaas
    // bloqueou a emissao em producao, com as 82 cobrancas seguintes falhando
    // junto. Aqui o preco seria pior: a rodada tambem preenche o meio de
    // pagamento, entao ser bloqueada deixa cliente sem como pagar mais um dia.
    const PAUSA = 40
    faturasEmAberto.mockResolvedValue([
      FATURA_COMPLETA,
      { ...FATURA_COMPLETA, id: 97n },
      { ...FATURA_COMPLETA, id: 98n },
    ])

    const t0 = Date.now()
    const r = await conferirCobrancasDoTenant(2n, PAUSA)

    expect(r.conferidas).toBe(3)
    // Tres faturas = duas pausas, nunca tres: esperar depois da ultima so
    // soma tempo a rodada.
    const gasto = Date.now() - t0
    expect(gasto).toBeGreaterThanOrEqual(PAUSA * 2 * 0.9)
    expect(gasto).toBeLessThan(PAUSA * 3)
  })

  it('fatura que falha nao pula a pausa da seguinte', async () => {
    // Se a pausa ficasse so no caminho de sucesso, uma rodada cheia de falhas
    // percorreria a fila na velocidade da rede — e falha tambem custa
    // requisicao ao gateway, que e o que o limite conta.
    const PAUSA = 40
    consulta.mockResolvedValue({ ok: false, erro: 'HTTP 403' })
    faturasEmAberto.mockResolvedValue([FATURA_COMPLETA, { ...FATURA_COMPLETA, id: 97n }])

    const t0 = Date.now()
    const r = await conferirCobrancasDoTenant(2n, PAUSA)

    expect(r.erros).toBe(2)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(PAUSA * 0.9)
  })
})
