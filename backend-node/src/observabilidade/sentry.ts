/**
 * Sentry: o erro que ESTOURA.
 *
 * ─── Onde ele entra, e onde nao ──────────────────────────────────────
 * O vigia (`workers/vigia.ts`) confere invariantes: o sistema fazendo a coisa
 * errada corretamente, sem lancar nada. Foi essa a natureza dos OITO defeitos
 * de 20/08/2026 — e, feita a conta, o Sentry NAO teria pego nenhum deles.
 *
 * Ele cobre o outro flanco: excecao nao tratada, 500, processo caindo. Hoje
 * esse flanco esta escuro — nao ha tabela `api_logs`, ninguem persiste erro de
 * requisicao, e o log do container gira em 100 MB. Nao da nem para perguntar
 * "quantos erros tivemos esta semana".
 *
 * Escuro nao quer dizer ruim: quer dizer desconhecido. Mesmo que o Sentry fique
 * SILENCIOSO, isso ja e resposta.
 *
 * ─── Inerte sem DSN, de proposito ────────────────────────────────────
 * Sem `SENTRY_DSN` o `init` nem e chamado: nada de instrumentacao, nada de
 * rede, nada de custo. O dia em que a conta existir, e colar o DSN no `.env` e
 * reiniciar — mesmo desenho do `VIGIA_TOKEN`.
 *
 * ─── Por que este arquivo e importado PRIMEIRO no server.ts ──────────
 * O SDK instrumenta `http`, `express` e o driver do banco no momento do
 * `init`. Se qualquer um deles for carregado antes, fica sem instrumentacao —
 * o Sentry funciona pela metade e ninguem percebe, porque nada quebra. Por
 * isso a inicializacao acontece no TOPO deste modulo, e nao numa funcao que
 * alguem chama depois.
 */

import * as Sentry from '@sentry/node'
import { env } from '../config/env.js'
import { logger } from '../utils/logger.js'

let ligado = false

if (env.SENTRY_DSN) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    // Sem tracing: o que se quer aqui e ERRO, e amostragem de performance tem
    // custo de cota e de CPU sem responder nenhuma pergunta que exista hoje.
    tracesSampleRate: 0,
    // Nao mandar corpo de requisicao nem headers: eles carregam CPF, endereco,
    // token de integracao e o Authorization. O que ajuda a depurar e a pilha e
    // a rota, e essas vao de qualquer jeito.
    sendDefaultPii: false,
  })
  ligado = true
  logger.info({ evento: 'sentry_ligado', env: env.NODE_ENV }, 'sentry: erros serao reportados')
} else {
  logger.info(
    { evento: 'sentry_inerte' },
    'sentry: sem SENTRY_DSN, nada e reportado (defina no .env para ligar)'
  )
}

export function sentryLigado(): boolean {
  return ligado
}

/**
 * Reporta um erro que o sistema NAO soube tratar.
 *
 * So e chamado no ramo de 500 do `middleware/error.ts`. Erro de validacao
 * (422) e permissao (403) sao respostas PREVISTAS — mandar isso para ca
 * encheria o painel de coisa que nao e defeito, e um painel cheio de nao-defeito
 * e um painel que ninguem abre. Mesma regra do vigia.
 *
 * Nunca lanca: falha ao reportar nao pode virar um segundo erro em cima do
 * primeiro, dentro do proprio tratador de erro.
 */
export function reportarErro(err: unknown, contexto?: Record<string, unknown>): void {
  if (!ligado) return
  try {
    Sentry.captureException(err, contexto ? { extra: contexto } : undefined)
  } catch (falha) {
    logger.warn({ falha }, 'sentry: nao foi possivel reportar')
  }
}
