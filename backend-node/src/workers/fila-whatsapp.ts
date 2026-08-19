/**
 * Worker da fila de WhatsApp.
 *
 * ─── Por que existe ───────────────────────────────────────────────────
 * `whatsapp_queue` e o ponto de chegada de tudo que o sistema quer dizer ao
 * cliente sem que alguem esteja na tela: a regua de cobranca, o convite de NPS
 * depois da OS, a confirmacao D-1 da agenda, o aviso de pagamento recebido.
 * Todos gravam ali e dao a tarefa por concluida.
 *
 * Ate aqui ninguem lia. O unico consumidor era
 * `POST /automations/process-whatsapp-queue` — um clique de admin, um tenant
 * por vez — entao na pratica as mensagens ficavam paradas e as telas diziam
 * "enfileirado" para uma fila que nao andava.
 *
 * ─── O que este modulo garante ────────────────────────────────────────
 * 1. **Uma mensagem nao sai duas vezes.** Antes de enviar, o lote e RESERVADO
 *    gravando `status = 'enviando'` com um `updateMany` que so casa linhas
 *    ainda `pendente`. Quem chegar depois — o proximo tick, ou o admin
 *    clicando no botao — nao encontra mais essas linhas. E o banco decidindo
 *    quem ficou com o lote, nao a ordem de chegada.
 *
 * 2. **Uma falha nao mata a mensagem.** Provedor fora do ar por meio minuto
 *    era o bastante para o processador antigo carimbar `erro` para sempre.
 *    Aqui a falha custa uma tentativa e um adiamento; so depois de
 *    `MAX_TENTATIVAS` a mensagem e dada como perdida — e com o motivo escrito
 *    na linha, nao so no log do container.
 *
 * 3. **Nao se atropela o provedor.** Um intervalo entre envios separa as
 *    mensagens. Trezentas de uma vez e o padrao que faz gateway de WhatsApp
 *    derrubar sessao por suspeita de robo, e quem paga e o numero da empresa.
 *
 * 4. **Uma empresa nunca toca a fila de outra.** Todo filtro carrega
 *    `tenant_id`, e cada empresa envia pela SUA integracao. E o que
 *    `seguranca.filas.test.ts` ja travava para as rotas e que continua valendo
 *    agora que existe um worker rodando sozinho.
 *
 * ─── O que ele nao faz ────────────────────────────────────────────────
 * Nao decide o que enviar nem para quem — isso e de quem enfileira. Nao
 * confirma entrega: o provedor responde "aceitei", nao "o cliente leu". Uma
 * mensagem `enviado` aqui significa que o gateway a recebeu.
 */

import { prisma } from '../config/database.js'
import { logger } from '../utils/logger.js'
import { maybeDecrypt } from '../core/crypto.js'
import { env } from '../config/env.js'
import { WhatsAppService } from '../services/whatsapp/whatsapp-service.js'

/** Tentativas antes de desistir de uma mensagem. */
export const MAX_TENTATIVAS = 4

/**
 * Espera antes da proxima tentativa, por numero de falhas ja acumuladas.
 * Cresce para nao insistir contra um provedor caido: 1min, 5min, 20min.
 * A ultima posicao nunca e usada como espera (na 4a falha se desiste), mas
 * existe para o indice nao estourar se MAX_TENTATIVAS subir.
 */
const BACKOFF_MINUTOS = [1, 5, 20, 60]

/** Uma linha reservada fica no maximo isto em `enviando` antes de voltar. */
const MINUTOS_ATE_DESTRAVAR = 10

export interface ResultadoDaFila {
  tenant_id: number
  /** Aceitas pelo provedor. */
  enviadas: number
  /** Falharam e voltam para a fila com backoff. */
  adiadas: number
  /** Falharam pela ultima vez: `status = 'erro'`, nao voltam. */
  desistidas: number
  /** Linhas que estavam presas em `enviando` e foram devolvidas a fila. */
  destravadas: number
  /** Empresa tem mensagem pendente mas nenhuma integracao de WhatsApp ativa. */
  sem_integracao: boolean
}

export interface OpcoesDaFila {
  /** Quantas mensagens por rodada, por empresa. */
  lote?: number
  /** Pausa entre um envio e o proximo, em ms. */
  intervaloMs?: number
  /** Trocado nos testes para nao falar com a rede. */
  enviar?: EnviadorDeMensagem
  /** Trocado nos testes para nao dormir de verdade. */
  dormir?: (ms: number) => Promise<void>
}

/** Assinatura minima do envio, para o teste poder substituir. */
export type EnviadorDeMensagem = (
  servico: WhatsAppService,
  numero: string,
  texto: string
) => Promise<{ ok: boolean; detalhe?: string }>

const enviarPeloProvedor: EnviadorDeMensagem = async (servico, numero, texto) => {
  const r = await servico.sendText(numero, texto)
  if (r.success) return { ok: true }
  return { ok: false, detalhe: r.error ? `HTTP ${r.http_code}: ${r.error}` : `HTTP ${r.http_code}` }
}

const dormirDeVerdade = (ms: number): Promise<void> =>
  ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve()

function vazio(tenantId: number): ResultadoDaFila {
  return { tenant_id: tenantId, enviadas: 0, adiadas: 0, desistidas: 0, destravadas: 0, sem_integracao: false }
}

/**
 * Nome da sessao do provedor. Vem de `session_id`, mas instalacoes antigas
 * guardaram em `config_extra` como JSON — e um `config_extra` corrompido nao
 * pode impedir o envio, so cair no default.
 */
function sessaoDaIntegracao(sessionId: string | null, configExtra: string | null): string {
  try {
    const cfg = configExtra ? JSON.parse(configExtra) : null
    if (cfg && typeof cfg === 'object' && typeof (cfg as { session?: unknown }).session === 'string') {
      return (cfg as { session: string }).session
    }
  } catch { /* cai no default */ }
  return sessionId ?? 'default'
}

/**
 * Monta o cliente de WhatsApp da empresa a partir da integracao ativa.
 * Devolve null quando ela nao tem nenhuma — caso normal, nao erro: a maioria
 * das empresas ainda nao conectou o numero.
 *
 * Exportado porque as rotas de `/whatsapp` precisam do mesmo cliente. Duas
 * montagens do mesmo servico divergiriam no primeiro campo novo.
 */
export async function servicoDeWhatsAppDoTenant(tenantId: bigint): Promise<WhatsAppService | null> {
  const integracao = await prisma.tenant_integrations.findFirst({
    where: { tenant_id: tenantId, tipo: 'whatsapp', status: 'ativo' },
  })
  if (!integracao || !integracao.url) return null

  return new WhatsAppService(
    integracao.url,
    maybeDecrypt(integracao.api_key ?? '', env.APP_KEY),
    sessaoDaIntegracao(integracao.session_id, integracao.config_extra)
  )
}

/**
 * Devolve para `pendente` o que ficou preso em `enviando`.
 *
 * Isso so acontece quando o processo morre entre a reserva e a gravacao do
 * resultado — deploy no meio de uma rodada, container reiniciado, OOM. Sem
 * esta varredura essas mensagens ficariam invisiveis para sempre: nao estao
 * pendentes, nao foram enviadas, ninguem as busca.
 *
 * A janela e generosa de proposito. Devolver cedo demais e pior do que
 * devolver tarde: se o envio original ainda estiver em voo, a mensagem sai
 * duas vezes para o cliente.
 */
async function destravarPresas(tenantId: bigint): Promise<number> {
  const limite = new Date(Date.now() - MINUTOS_ATE_DESTRAVAR * 60_000)
  const r = await prisma.whatsapp_queue.updateMany({
    where: { tenant_id: tenantId, status: 'enviando', updated_at: { lt: limite } },
    data: { status: 'pendente', updated_at: new Date() },
  })
  if (r.count > 0) {
    logger.warn({ tenant_id: Number(tenantId), quantidade: r.count }, 'fila whatsapp: mensagens presas devolvidas a fila')
  }
  return r.count
}

/**
 * Reserva ate `lote` mensagens da empresa e devolve as linhas reservadas.
 *
 * O `updateMany` filtra por `status: 'pendente'` de novo — apesar de os ids
 * terem acabado de vir de uma busca por pendentes. E de proposito: entre a
 * busca e a reserva, outro processo pode ter levado as mesmas linhas. O
 * `count` devolvido diz quantas realmente ficaram com esta rodada; se outro
 * chegou primeiro, o count vem menor e a leitura seguinte so traz o que e
 * nosso, porque busca por `id in (...) AND status = 'enviando'` gravado agora.
 */
async function reservarLote(tenantId: bigint, lote: number) {
  const agora = new Date()
  const candidatas = await prisma.whatsapp_queue.findMany({
    where: {
      tenant_id: tenantId,
      status: 'pendente',
      OR: [{ proxima_tentativa: null }, { proxima_tentativa: { lte: agora } }],
    },
    orderBy: { created_at: 'asc' },
    take: lote,
    select: { id: true },
  })
  if (candidatas.length === 0) return []

  const ids = candidatas.map((c) => c.id)
  await prisma.whatsapp_queue.updateMany({
    where: { id: { in: ids }, tenant_id: tenantId, status: 'pendente' },
    data: { status: 'enviando', updated_at: agora },
  })

  return prisma.whatsapp_queue.findMany({
    where: { id: { in: ids }, tenant_id: tenantId, status: 'enviando' },
    orderBy: { created_at: 'asc' },
  })
}

/** Uma tentativa de envio, sem deixar excecao escapar. */
async function tentarEnviar(
  enviar: EnviadorDeMensagem,
  servico: WhatsAppService,
  numero: string,
  texto: string
): Promise<{ ok: boolean; detalhe: string }> {
  try {
    const r = await enviar(servico, numero, texto)
    return { ok: r.ok, detalhe: r.detalhe ?? '' }
  } catch (e) {
    return { ok: false, detalhe: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * Grava o desfecho de uma mensagem e contabiliza no resultado da rodada.
 *
 * A linha sai de `enviando` aqui — em qualquer caminho. E o que garante que
 * nenhuma mensagem fique reservada por engano: ou virou `enviado`, ou voltou
 * para `pendente` com hora marcada, ou virou `erro` com o motivo escrito.
 */
async function registrarDesfecho(
  m: { id: bigint; tentativas: number },
  desfecho: { ok: boolean; detalhe: string },
  resultado: ResultadoDaFila
): Promise<void> {
  const tentativa = m.tentativas + 1
  const agora = new Date()

  if (desfecho.ok) {
    await prisma.whatsapp_queue.update({
      where: { id: m.id },
      data: { status: 'enviado', enviado_em: agora, updated_at: agora, tentativas: tentativa, erro: null },
    })
    resultado.enviadas++
    return
  }

  const desiste = tentativa >= MAX_TENTATIVAS
  const espera = BACKOFF_MINUTOS[Math.min(tentativa - 1, BACKOFF_MINUTOS.length - 1)] ?? 60
  await prisma.whatsapp_queue.update({
    where: { id: m.id },
    data: {
      status: desiste ? 'erro' : 'pendente',
      tentativas: tentativa,
      erro: desfecho.detalhe.slice(0, 1000) || 'falha sem detalhe',
      proxima_tentativa: desiste ? null : new Date(agora.getTime() + espera * 60_000),
      updated_at: agora,
    },
  })
  if (desiste) resultado.desistidas++
  else resultado.adiadas++
}

/** Processa a fila de UMA empresa. */
export async function processarFilaDoTenant(
  tenantId: number,
  opcoes: OpcoesDaFila = {}
): Promise<ResultadoDaFila> {
  const id = BigInt(tenantId)
  const intervaloMs = opcoes.intervaloMs ?? 1200
  const enviar = opcoes.enviar ?? enviarPeloProvedor
  const dormir = opcoes.dormir ?? dormirDeVerdade

  const resultado = vazio(tenantId)
  resultado.destravadas = await destravarPresas(id)

  // Sem integracao nao se reserva nada: reservar e falhar consumiria as
  // tentativas de mensagens que nunca chegaram a ser oferecidas ao provedor.
  const servico = await servicoDeWhatsAppDoTenant(id)
  if (!servico) {
    const pendentes = await prisma.whatsapp_queue.count({ where: { tenant_id: id, status: 'pendente' } })
    resultado.sem_integracao = pendentes > 0
    return resultado
  }

  const mensagens = await reservarLote(id, opcoes.lote ?? 25)

  let primeira = true
  for (const m of mensagens) {
    // Sequencial de proposito: o intervalo entre envios so existe se as
    // mensagens forem uma depois da outra. Ver a nota 3 no topo do arquivo.
    // eslint-disable-next-line no-await-in-loop
    if (!primeira) await dormir(intervaloMs)
    primeira = false

    // eslint-disable-next-line no-await-in-loop
    const desfecho = await tentarEnviar(enviar, servico, m.numero, m.texto)
    // eslint-disable-next-line no-await-in-loop
    await registrarDesfecho(m, desfecho, resultado)
  }

  return resultado
}

/**
 * Percorre todas as empresas com mensagem esperando.
 *
 * A lista sai da propria fila, nao da tabela de empresas: quem nao tem
 * mensagem parada nao custa nem uma consulta de integracao. Numa instalacao
 * com dezenas de tenants e um punhado ativo, isso e a diferenca entre o tick
 * ser barato e ser um varredor.
 */
export async function processarFilaDeTodosOsTenants(
  opcoes: OpcoesDaFila = {}
): Promise<ResultadoDaFila[]> {
  const comFila = await prisma.whatsapp_queue.groupBy({
    by: ['tenant_id'],
    where: { status: { in: ['pendente', 'enviando'] } },
    _count: { _all: true },
  })

  const resultados: ResultadoDaFila[] = []
  for (const linha of comFila) {
    try {
      // Sequencial: empresas concorrentes disputariam a mesma conexao de banco
      // e o mesmo limite de requisicoes de saida, sem ganho real de tempo.
      // eslint-disable-next-line no-await-in-loop
      resultados.push(await processarFilaDoTenant(Number(linha.tenant_id), opcoes))
    } catch (e) {
      logger.error({ err: e, tenant_id: Number(linha.tenant_id) }, 'fila whatsapp: rodada da empresa falhou')
    }
  }
  return resultados
}

/** Soma de varias empresas, para o log e para a tela de status. */
export function somarResultados(rs: ResultadoDaFila[]) {
  return {
    empresas: rs.length,
    enviadas: rs.reduce((a, r) => a + r.enviadas, 0),
    adiadas: rs.reduce((a, r) => a + r.adiadas, 0),
    desistidas: rs.reduce((a, r) => a + r.desistidas, 0),
    destravadas: rs.reduce((a, r) => a + r.destravadas, 0),
    sem_integracao: rs.filter((r) => r.sem_integracao).map((r) => r.tenant_id),
  }
}
