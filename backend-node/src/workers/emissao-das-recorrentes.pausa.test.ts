/**
 * A EMISSAO EM LOTE PRECISA RESPIRAR ENTRE UMA COBRANCA E OUTRA.
 *
 * ─── O defeito, medido em producao em 30/08/2026 ──────────────────────
 *
 * O laco de emissao ja era sequencial, com o comentario "o gateway limita
 * requisicoes por minuto". **Sequencial nao bastou.** Cada emissao sao ate
 * quatro idas ao Asaas, e sem pausa elas saem tao rapido quanto a rede
 * permite.
 *
 * Emitindo 91 faturas de verdade, a nona levou **HTTP 403 do CloudFront** — o
 * WAF do Asaas, nao a API: `Request blocked`. As 82 restantes falharam todas.
 * O bloqueio soltou sozinho em menos de um minuto, o que confirma limite de
 * taxa e nao credencial.
 *
 * O que engana quem for investigar: o erro NAO se parece com excesso. Vem em
 * HTML, sem o corpo `{errors:[...]}` que o Asaas usa, e "403" faz pensar em
 * permissao — a pessoa vai conferir a chave, que esta certa.
 *
 * ─── Por que medir TEMPO, e nao contar chamadas ───────────────────────
 *
 * Contar chamadas provaria que `esperar()` foi invocada; nao prova que alguem
 * esperou. Um `esperar` que devolvesse promessa ja resolvida passaria — e o
 * WAF bloquearia igual. O que o gateway sente e o intervalo, entao e o
 * intervalo que o teste afere.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

const faturas = vi.fn()
vi.mock('../config/database.js', () => ({
  prisma: { invoices: { findMany: () => faturas() } },
}))

const emitirMock = vi.fn()
vi.mock('../modules/cobrancas/cobrancas.service.js', () => ({
  gatewayDoTenant: async () => ({ chave: 'asaas' }),
  emitir: (...a: unknown[]) => emitirMock(...a),
}))

const { emitirCobrancasPendentes, PAUSA_ENTRE_COBRANCAS_MS } =
  await import('./emissao-das-recorrentes.js')

/**
 * Pausa curta SO para medir o mecanismo. O valor de producao tem afirmacao
 * propria mais abaixo — usa-lo aqui faria cada teste levar 10 segundos para
 * provar a mesma coisa.
 */
const PAUSA_MS = 60

beforeEach(() => {
  faturas.mockReset()
  emitirMock.mockReset()
  emitirMock.mockResolvedValue({ invoice_id: 1n })
})

describe('emissao em lote', () => {
  it('a pausa de producao respeita o limite que o Asaas publica', () => {
    // Medido no cabecalho de toda resposta do Asaas:
    //
    //     ratelimit-limit: 10    ratelimit-reset: 9
    //
    // Dez requisicoes a cada ~9s, ou seja ~1 por segundo. Cada emissao sao ate
    // QUATRO chamadas, entao o intervalo minimo seguro e 4s.
    //
    // A primeira versao usou 1,5s e foi bloqueada de novo — 4 chamadas em 1,5s
    // sao 2,7 req/s. Esta afirmacao existe para que ninguem "otimize" o numero
    // para baixo sem refazer a conta.
    const CHAMADAS_POR_EMISSAO = 4
    const REQ_POR_SEGUNDO_PERMITIDO = 10 / 9

    const reqPorSegundo = CHAMADAS_POR_EMISSAO / (PAUSA_ENTRE_COBRANCAS_MS / 1000)
    expect(reqPorSegundo).toBeLessThan(REQ_POR_SEGUNDO_PERMITIDO)
  })

  it('espera entre uma cobranca e a seguinte', async () => {
    faturas.mockResolvedValue([{ id: 1n }, { id: 2n }, { id: 3n }])

    const t0 = Date.now()
    const r = await emitirCobrancasPendentes(2, PAUSA_MS)
    const gasto = Date.now() - t0

    expect(r.emitidas).toBe(3)
    // Tres cobrancas = duas pausas. Sem elas isto fecharia em milissegundos, e
    // e exatamente assim que o WAF do Asaas foi acionado em producao.
    expect(gasto).toBeGreaterThanOrEqual(PAUSA_MS * 2 * 0.9)
  })

  it('UMA cobranca nao espera por nada', async () => {
    // O clique na tela emite uma so. Fazer o operador esperar 1,5s para nada
    // seria pagar o preco da protecao no caso que nao a precisa.
    faturas.mockResolvedValue([{ id: 1n }])

    const t0 = Date.now()
    await emitirCobrancasPendentes(2, PAUSA_MS)

    expect(Date.now() - t0).toBeLessThan(PAUSA_MS)
  })

  it('cobranca que falha nao pula a pausa da seguinte', async () => {
    // O 403 do WAF chega como FALHA de cada emissao. Se a pausa ficasse so no
    // caminho de sucesso, uma rodada que comecou a ser bloqueada aceleraria
    // justamente quando precisava desacelerar — e queimaria as 82 restantes,
    // que foi o que aconteceu.
    faturas.mockResolvedValue([{ id: 1n }, { id: 2n }, { id: 3n }])
    emitirMock.mockRejectedValue(new Error('HTTP 403'))

    const t0 = Date.now()
    const r = await emitirCobrancasPendentes(2, PAUSA_MS)
    const gasto = Date.now() - t0

    expect(r.emitidas).toBe(0)
    expect(r.falhas['HTTP 403']).toBe(3)
    expect(gasto).toBeGreaterThanOrEqual(PAUSA_MS * 2 * 0.9)
  })
})
