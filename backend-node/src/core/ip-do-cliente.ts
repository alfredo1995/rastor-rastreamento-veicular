import type { Request } from 'express'

/**
 * O IP de quem fez a requisicao — o de verdade, nao o que ele disse ser.
 *
 * ─── O defeito que isto substitui ─────────────────────────────────────
 * Cinco pontos do sistema liam assim:
 *
 *     req.headers['x-forwarded-for']?.toString().split(',')[0]
 *
 * `X-Forwarded-For` e uma LISTA que cresce da esquerda para a direita: cada
 * proxy ANEXA o endereco de quem falou com ele. O primeiro elemento, portanto,
 * e o que o cliente mandou — texto livre, escolhido por ele.
 *
 * O nginx da frente anexa o endereco real do socket ao final da lista. Entao,
 * quando o atacante envia `X-Forwarded-For: 1.2.3.4`, o que chega aqui e
 * `"1.2.3.4, <ip real>"` — e `split(',')[0]` devolve exatamente o valor
 * inventado. Trocando esse valor a cada tentativa, o rate limit do login, o
 * das quatro rotas publicas e o do portal do cliente contam sempre "primeira
 * tentativa deste IP". Na pratica, nao existiam.
 *
 * ─── Por que `req.ip` resolve ─────────────────────────────────────────
 * `app.set('trust proxy', 1)` (app.ts) diz ao Express que ha UM proxy
 * confiavel na frente. Com isso o `req.ip` despreza o socket e devolve o
 * ULTIMO elemento da lista — o que o nginx anexou, que o cliente nao controla.
 * Entradas inventadas a esquerda passam a ser ignoradas.
 *
 * Se um dia houver mais de um proxy no caminho, o numero em `trust proxy`
 * precisa acompanhar; e a unica coisa a manter em dia aqui.
 */
export function ipDoCliente(req: Request): string {
  return (req.ip ?? '0.0.0.0').trim() || '0.0.0.0'
}
