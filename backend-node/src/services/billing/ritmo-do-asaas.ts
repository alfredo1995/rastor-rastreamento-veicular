/**
 * O ritmo que o Asaas aceita, e a pausa que sai dele.
 *
 * ─── Por que isto e um modulo, e nao um numero em cada worker ─────────
 *
 * O limite e do GATEWAY e vale para todo mundo que fala com ele. Em 30/08/2026
 * a emissao aprendeu isso do jeito caro — HTTP 403 do CloudFront na nona
 * cobranca, e as 82 restantes falhando junto — e ganhou pausa. A conferencia
 * diaria fala com o MESMO gateway, no mesmo IP, e nao tinha nenhuma: ela nao
 * tinha sido exercitada com volume ainda.
 *
 * Com o numero em dois lugares, o segundo envelheceria calado. Aqui a conta e
 * uma so, e quem chama declara quantas idas ao gateway faz por item — que e a
 * unica parte que muda de um caminho para o outro.
 *
 * ─── De onde sai o limite, e como reconferir ──────────────────────────
 *
 * Nao e chute: o Asaas publica no cabecalho de toda resposta.
 *
 *     ratelimit-limit: 10
 *     ratelimit-remaining: 9
 *     ratelimit-reset: 9
 *
 * Dez requisicoes a cada ~9 segundos. Qualquer `GET /finance/balance` devolve
 * os tres cabecalhos num dia futuro em que este numero precise ser conferido.
 */

/** `ratelimit-limit: 10` a cada `ratelimit-reset: 9` segundos, medido. */
export const LIMITE_REQ_POR_SEGUNDO = 10 / 9

/**
 * Quanto do teto usar. Metade: o limite e por IP e a VPS e compartilhada com
 * outros sistemas, entao consumi-lo inteiro deixaria o vizinho sem cota — e a
 * historia de 30/08 mostrou que margem apertada nao sobrevive a variacao de
 * rede (1,5s e depois 5s foram bloqueados, os dois escolhidos a dedo).
 */
export const FOLGA = 0.5

/**
 * Quanto esperar entre um item e o proximo, dado quantas idas ao gateway cada
 * item custa.
 *
 * A pausa e CALCULADA de proposito. Numero escolhido a dedo ja falhou duas
 * vezes aqui, e pela mesma razao nas duas: a contagem de chamadas por item
 * estava errada. Assim, mudar quantas chamadas um caminho faz muda a pausa
 * junto, em vez de deixar um numero antigo mentindo.
 */
export function pausaParaChamadas(chamadasPorItem: number): number {
  return Math.ceil((chamadasPorItem / (LIMITE_REQ_POR_SEGUNDO * FOLGA)) * 1000)
}

export const esperar = (ms: number): Promise<void> =>
  new Promise((r) => { setTimeout(r, ms) })
