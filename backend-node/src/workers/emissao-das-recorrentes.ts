/**
 * A cobranca das faturas recorrentes — o elo que faltava entre faturar e cobrar.
 *
 * ─── O defeito que isto corrige ───────────────────────────────────────
 *
 * Em 28/08/2026 o faturamento foi ligado e emitiu 96 faturas. Medido logo
 * depois: **1 com cobranca no gateway**, e era a que eu tinha emitido a mao.
 *
 * A causa sao dois caminhos que deveriam terminar igual e nao terminam:
 *
 *   fatura criada pela TELA    -> `invoices.service` chama `tryAsaasCharge`
 *   fatura criada pelo WORKER  -> `prisma.invoices.create` e ponto final
 *
 * O worker grava direto no banco e nunca passa pelo caminho que emite. O
 * resultado nao aparece como erro em lugar nenhum: a fatura existe, a tela
 * mostra, o total bate — e o cliente nao tem como pagar.
 *
 * E a regua torna isso visivel do pior jeito: ela manda "pague por aqui:
 * {link}", e o portal responde "esta cobranca ainda nao tem PIX ou boleto
 * emitido, fale com a empresa". O portal esta certo; quem mente e a promessa.
 *
 * ─── Por que pela PORTA, e nao pelo caminho legado ────────────────────
 *
 * `invoices.service` usa `asaas-gateway.ts`, que emite boleto e **nao busca o
 * PIX**. A porta (`modules/cobrancas`) usa o adaptador novo, que consulta o
 * copia-e-cola e o QR Code depois de criar a cobranca — sao dois endpoints a
 * mais que o `POST /payments` nao devolve.
 *
 * Como o dono pediu PIX, o caminho tem de ser a porta. E `indefinido` em vez de
 * `pix` puro: a pagina do Asaas passa a oferecer PIX **e** boleto, e o
 * adaptador consulta o PIX mesmo assim (ver `buscarPix`). Fechar em `pix`
 * tiraria o boleto de quem prefere boleto.
 *
 * ─── NASCE DESLIGADO, e a razao e dinheiro ───────────────────────────
 *
 * Emitir cobranca CUSTA por documento, e a primeira execucao alcancaria as 96
 * faturas ja abertas de uma vez. E a mesma regra que manteve
 * `faturas-recorrentes` desligado ate o dono decidir: worker que AGE e cujo
 * primeiro disparo alcanca todo o passivo nao se liga sozinho.
 *
 * Ligar e `FATURAS_EMITEM_COBRANCA=true` no `.env` e recriar a api.
 */

import { prisma } from '../config/database.js'
import { env } from '../config/env.js'
import { logger } from '../utils/logger.js'
import { emitir, gatewayDoTenant } from '../modules/cobrancas/cobrancas.service.js'

export interface ResultadoDaEmissao {
  tenant_id: number
  /** Faturas que ganharam cobranca agora. */
  emitidas: number
  /** Ja tinham cobranca — nao sao reemitidas. */
  ja_tinham: number
  /** Tentadas e recusadas pelo gateway, com o motivo agrupado. */
  falhas: Record<string, number>
}

/**
 * Quantas emitir por rodada.
 *
 * Cada emissao sao tres idas ao gateway (criar, buscar PIX, buscar boleto), e
 * o Asaas limita requisicoes por minuto. Com teto, uma empresa com 400 faturas
 * atrasadas nao derruba a rodada das outras — o resto sai na proxima. Sem teto,
 * a primeira empresa da fila consumiria a cota de todas.
 */
const MAXIMO_POR_RODADA = 50

/**
 * Pausa entre uma cobranca e a seguinte.
 *
 * ─── O defeito que isto corrige, medido em 30/08/2026 ────────────────
 *
 * O laco abaixo ja era sequencial de proposito, com o comentario "o gateway
 * limita requisicoes por minuto". **Sequencial nao bastava.** Cada emissao sao
 * ate quatro idas ao Asaas (garantir pagador, criar cobranca, buscar PIX,
 * buscar linha digitavel), e sem pausa elas saem tao rapido quanto a rede
 * permite.
 *
 * Emitindo em producao, a nona cobranca levou **HTTP 403 do CloudFront** — o
 * WAF do Asaas, e nao a API: `Request blocked`. As 82 restantes falharam
 * todas. O bloqueio se soltou sozinho em menos de um minuto, o que confirma
 * que era limite de taxa e nao credencial.
 *
 * O detalhe que engana: o erro NAO se parece com excesso. Vem em HTML, sem o
 * corpo `{errors:[...]}` que o Asaas usa, e quem le "403" pensa em permissao —
 * vai conferir a chave, que esta certa.
 *
 * ─── De onde sai o numero, e como conferir ───────────────────────────
 *
 * NAO e chute. O Asaas publica o limite no cabecalho de toda resposta:
 *
 *     ratelimit-limit: 10
 *     ratelimit-remaining: 9
 *     ratelimit-reset: 9
 *
 * Dez requisicoes a cada ~9 segundos, ou seja ~1 por segundo. Como cada
 * emissao sao ate QUATRO chamadas, uma cobranca a cada 5s fica em ~0,8 req/s
 * — abaixo do teto com folga.
 *
 * A primeira tentativa usou 1,5s, e foi bloqueada de novo: 4 chamadas em 1,5s
 * sao 2,7 req/s, quase o triplo do permitido. O erro foi meu, e a licao e que
 * o limite estava publicado o tempo todo — bastava ler o cabecalho em vez de
 * procurar o valor por tentativa e erro.
 *
 * Para reconferir num dia futuro: qualquer `GET /finance/balance` devolve
 * esses tres cabecalhos.
 *
 * 5s poe uma rodada cheia (50) em ~4 minutos, barato para um job diario.
 */
export const PAUSA_ENTRE_COBRANCAS_MS = 5000

const esperar = (ms: number) => new Promise((r) => { setTimeout(r, ms) })

/**
 * Emite a cobranca das faturas que ainda nao tem.
 *
 * So faturas PENDENTES e com cliente: fatura paga nao precisa de boleto, e sem
 * cliente nao ha pagador a cadastrar no gateway.
 *
 * Nao lanca: a falha de uma fatura nao pode impedir as outras, e o motivo e
 * agrupado em vez de somem no log — "12 falharam" sem o porque manda alguem
 * abrir 12 registros para descobrir que e o mesmo motivo.
 */
export async function emitirCobrancasPendentes(
  tenantId: number,
  // A pausa entra por parametro SO para o teste poder medir o mecanismo sem
  // levar 5s por cobranca. Producao nunca informa, e usa o valor real — que
  // tem afirmacao propria em `emissao-das-recorrentes.pausa.test.ts`.
  pausaMs: number = PAUSA_ENTRE_COBRANCAS_MS
): Promise<ResultadoDaEmissao> {
  const r: ResultadoDaEmissao = { tenant_id: tenantId, emitidas: 0, ja_tinham: 0, falhas: {} }

  // Sem gateway configurado nao ha o que tentar, e tentar produziria uma falha
  // por fatura dizendo a mesma coisa.
  const gateway = await gatewayDoTenant(BigInt(tenantId))
  if (!gateway) {
    logger.info({ tenant_id: tenantId }, 'sem gateway de cobranca: nada a emitir')
    return r
  }

  const pendentes = await prisma.invoices.findMany({
    where: {
      tenant_id: BigInt(tenantId),
      status: 'pendente',
      client_id: { not: null },
      OR: [{ provider_id: null }, { provider_id: '' }],
    },
    select: { id: true },
    orderBy: { vencimento: 'asc' },
    take: MAXIMO_POR_RODADA,
  })

  let primeira = true
  for (const f of pendentes) {
    try {
      // Sequencial E com pausa. Sequencial sozinho nao evitou o bloqueio do
      // WAF do Asaas em 30/08/2026 — ver `PAUSA_ENTRE_COBRANCAS_MS`.
      // A pausa vem ANTES da segunda em diante: emitir UMA cobranca (o caso do
      // clique na tela) nao deve esperar 1,5s por nada.
      if (!primeira) {
        // eslint-disable-next-line no-await-in-loop
        await esperar(pausaMs)
      }
      primeira = false
      // eslint-disable-next-line no-await-in-loop
      await emitir(BigInt(tenantId), f.id, { meio: 'indefinido' })
      r.emitidas++
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e)
      r.falhas[motivo] = (r.falhas[motivo] ?? 0) + 1
    }
  }

  if (r.emitidas || Object.keys(r.falhas).length) {
    logger.info({ evento: 'cobrancas_emitidas', ...r }, 'emissao das faturas recorrentes')
  }
  return r
}

/** Todas as empresas com gateway; sem ele a rodada nao tem o que fazer. */
export async function emitirCobrancasDeTodosOsTenants(): Promise<ResultadoDaEmissao[]> {
  if (!env.FATURAS_EMITEM_COBRANCA) return []

  const empresas = await prisma.tenants.findMany({
    where: { status: 'ativo' },
    select: { id: true },
  })

  const saidas: ResultadoDaEmissao[] = []
  for (const t of empresas) {
    // eslint-disable-next-line no-await-in-loop
    saidas.push(await emitirCobrancasPendentes(Number(t.id)))
  }
  return saidas
}

export function somarEmissoes(rs: ResultadoDaEmissao[]): { empresas: number; emitidas: number; falhas: number } {
  return {
    empresas: rs.length,
    emitidas: rs.reduce((a, r) => a + r.emitidas, 0),
    falhas: rs.reduce((a, r) => a + Object.values(r.falhas).reduce((x, y) => x + y, 0), 0),
  }
}
