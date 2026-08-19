/**
 * Agendador em processo — o relogio que faltava.
 *
 * ─── Por que dentro da API, e nao no crontab do host ──────────────────
 * O crontab do host viveria fora do repositorio, fora do build e fora do
 * `git archive` que publica o sistema: ninguem lendo o codigo saberia que ele
 * existe, e um servidor novo nasceria sem ele — que e exatamente como estas
 * tarefas ficaram tres meses sem rodar. Dentro do processo, o agendador sobe
 * junto com a API, e desligar e uma variavel de ambiente, nao um `crontab -e`.
 *
 * O que se abre mao: se um dia a API rodar em mais de uma replica, cada uma
 * teria seu relogio. Hoje e um container so. Quando deixar de ser, a resposta
 * e uma trava no banco — e nao voltar para o crontab.
 *
 * ─── A janela dos jobs diarios ────────────────────────────────────────
 * O tick e de um minuto e cada job diario tem um horario alvo. Ele dispara na
 * primeira passagem em que o relogio local ja passou do alvo, contanto que
 * ainda esteja dentro da JANELA_DIARIA_MINUTOS e o dia ainda nao tenha
 * rodado.
 *
 * A janela existe por causa do reinicio. Sem ela, subir o container as 09:05
 * perderia a regua daquele dia inteiro; com ela, o job ainda pega. E ela e
 * FECHADA — em vez de "rodou hoje?" pura — para que um deploy as 15h nao
 * dispare de uma vez a cobranca da manha, o que seria a pior surpresa
 * possivel: mensagem em massa para cliente real, sem ninguem esperando.
 *
 * ─── Fuso ─────────────────────────────────────────────────────────────
 * O horario alvo e lido no fuso do PROCESSO. Em producao o container roda com
 * `TZ=America/Sao_Paulo` (e com `tzdata` instalado — ja faltou uma vez, e o
 * sistema passou a trabalhar em UTC sem avisar). Sem isso, "09:00" seria 06:00
 * da manha no Brasil.
 */

import { env } from '../config/env.js'
import { logger } from '../utils/logger.js'
import { prisma } from '../config/database.js'
import { processarFilaDeTodosOsTenants, somarResultados } from './fila-whatsapp.js'
import { gerarFaturasDeTodosOsTenants } from './faturas-recorrentes.js'
import { sincronizarPosicoesDeTodosOsTenants, somarPosicoes } from './sync-posicoes.js'
import { runWorker } from '../modules/dunning/dunning.worker.js'
import { blockClientDevices } from '../modules/dunning/dunning.bloqueio.js'

/**
 * O tick e o passo mais fino do agendador: nenhum job pode rodar mais amiude
 * do que ele. Por isso 10s e nao um minuto — `WORKER_FILA_WHATSAPP_SEGUNDOS`
 * aceita a partir de 10, e com tick de um minuto qualquer valor abaixo disso
 * viraria silenciosamente 60s. Para os jobs diarios, olhar o relogio seis
 * vezes por minuto nao custa nada: `diaAtendido` impede a repeticao.
 */
const TICK_MS = 10_000
const JANELA_DIARIA_MINUTOS = 55

export interface EstadoDoJob {
  nome: string
  ligado: boolean
  /** "a cada 30s" ou "diariamente as 09:00". */
  agendamento: string
  rodando: boolean
  execucoes: number
  ultima_execucao: string | null
  ultimo_resultado: unknown
  ultimo_erro: string | null
}

interface Job {
  nome: string
  ligado: boolean
  agendamento: string
  executar: () => Promise<unknown>
  /** Segundos entre execucoes, para jobs de intervalo. */
  cadaSegundos?: number
  /** Horario alvo "HH:MM", para jobs diarios. */
  horario?: string
  // estado
  rodando: boolean
  execucoes: number
  ultimaExecucao: Date | null
  ultimoResultado: unknown
  ultimoErro: string | null
  /** Para jobs de intervalo: quando rodou pela ultima vez. */
  proximoEm: number
  /** Para jobs diarios: dia civil ja atendido, formato YYYY-MM-DD. */
  diaAtendido: string | null
}

let jobs: Job[] = []
let timer: NodeJS.Timeout | null = null

function diaLocal(d: Date): string {
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

/** Minutos desde a meia-noite local. `HH:MM` invalido vira -1 e nunca dispara. */
function minutosDoHorario(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim())
  if (!m) return -1
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return -1
  return h * 60 + min
}

/**
 * Decide se um job diario deve rodar agora.
 * Fora da janela, ou com o dia ja atendido, nao roda — ver a nota no topo.
 */
function jobDiarioVenceu(job: Job, agora: Date): boolean {
  if (!job.horario) return false
  const alvo = minutosDoHorario(job.horario)
  if (alvo < 0) return false
  const hoje = diaLocal(agora)
  if (job.diaAtendido === hoje) return false
  const minutosAgora = agora.getHours() * 60 + agora.getMinutes()
  return minutosAgora >= alvo && minutosAgora < alvo + JANELA_DIARIA_MINUTOS
}

/**
 * Roda um job, protegendo contra sobreposicao.
 *
 * A trava importa: uma fila de mil mensagens com pausa entre envios leva mais
 * do que o tick de um minuto. Sem `rodando`, o tick seguinte comecaria uma
 * segunda rodada sobre a mesma fila — e ainda que a reserva do lote impeca o
 * envio duplicado, seriam duas rodadas disputando banco e provedor a toa.
 */
async function rodar(job: Job, agora: Date): Promise<void> {
  if (job.rodando) {
    logger.warn({ job: job.nome }, 'agendador: rodada anterior ainda em andamento, pulando')
    return
  }
  job.rodando = true
  const comecou = Date.now()

  let resultado: unknown = null
  let erro: string | null = null
  try {
    resultado = await job.executar()
    logger.info({ job: job.nome, ms: Date.now() - comecou, resultado }, 'agendador: job concluido')
  } catch (e) {
    erro = e instanceof Error ? e.message : String(e)
    logger.error({ err: e, job: job.nome }, 'agendador: job falhou')
  }

  anotarDesfecho(job, resultado, erro, agora)
}

/**
 * Fecha a rodada no estado do job. Sincrona de proposito: enquanto ela roda
 * ninguem mais mexe no job, e e o unico ponto que baixa `rodando`.
 */
function anotarDesfecho(job: Job, resultado: unknown, erro: string | null, agora: Date): void {
  job.ultimoResultado = erro ? null : resultado
  job.ultimoErro = erro
  job.rodando = false
  job.execucoes++
  job.ultimaExecucao = new Date()
  // O dia e marcado DEPOIS de terminar, mesmo em falha. Repetir uma cobranca
  // por causa de um erro seria pior do que pular um dia — quem precisa saber
  // ve o erro em GET /automations/workers.
  if (job.horario) job.diaAtendido = diaLocal(agora)
  if (job.cadaSegundos) job.proximoEm = Date.now() + job.cadaSegundos * 1000
}

function tick(): void {
  const agora = new Date()
  for (const job of jobs) {
    if (!job.ligado || job.rodando) continue
    const vence = job.cadaSegundos ? Date.now() >= job.proximoEm : jobDiarioVenceu(job, agora)
    if (vence) void rodar(job, agora)
  }
}

function montarJobs(): Job[] {
  const base = {
    rodando: false,
    execucoes: 0,
    ultimaExecucao: null,
    ultimoResultado: null,
    ultimoErro: null,
    proximoEm: 0,
    diaAtendido: null,
  }

  return [
    {
      ...base,
      nome: 'fila-whatsapp',
      ligado: env.WORKER_FILA_WHATSAPP,
      cadaSegundos: env.WORKER_FILA_WHATSAPP_SEGUNDOS,
      agendamento: `a cada ${env.WORKER_FILA_WHATSAPP_SEGUNDOS}s`,
      executar: async () => somarResultados(await processarFilaDeTodosOsTenants()),
    },
    {
      ...base,
      // Nasce ligado: so faz GET na plataforma, entao nao altera a base do
      // cliente e nao depende de ninguem decidir nada. E o unico job cuja
      // ausencia faz o sistema MOSTRAR informacao errada, em vez de apenas
      // deixar de agir — mapa parado tem cara de mapa atual.
      nome: 'sync-posicoes',
      ligado: env.WORKER_SYNC_POSICOES,
      cadaSegundos: env.WORKER_SYNC_POSICOES_SEGUNDOS,
      agendamento: `a cada ${env.WORKER_SYNC_POSICOES_SEGUNDOS}s`,
      executar: async () => somarPosicoes(await sincronizarPosicoesDeTodosOsTenants()),
    },
    {
      ...base,
      nome: 'regua-cobranca',
      ligado: env.WORKER_REGUA_COBRANCA,
      horario: env.WORKER_REGUA_HORARIO,
      agendamento: `diariamente as ${env.WORKER_REGUA_HORARIO}`,
      executar: rodarReguaDeCobranca,
    },
    {
      ...base,
      nome: 'faturas-recorrentes',
      ligado: env.WORKER_FATURAS_RECORRENTES,
      horario: env.WORKER_FATURAS_HORARIO,
      agendamento: `diariamente as ${env.WORKER_FATURAS_HORARIO}`,
      executar: async () => {
        const rs = await gerarFaturasDeTodosOsTenants()
        return { empresas: rs.length, geradas: rs.reduce((a, r) => a + r.geradas, 0) }
      },
    },
  ]
}

/**
 * Regua de cobranca de todas as empresas que tem regra ativa.
 *
 * So entram empresas com `dunning_rules` ativa: sem regra o worker nao teria o
 * que fazer, e consultar faturas de quem nunca configurou a regua e varredura
 * pura. `dry_run` false — o job existe para agir; quem quer ensaiar usa o
 * botao da tela.
 */
async function rodarReguaDeCobranca(): Promise<{ empresas: number; avaliadas: number; passos: number }> {
  const comRegra = await prisma.dunning_rules.findMany({
    where: { ativo: 1 },
    select: { tenant_id: true },
    distinct: ['tenant_id'],
  })

  let avaliadas = 0
  let passos = 0
  for (const r of comRegra) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const res = await runWorker(r.tenant_id, false, blockClientDevices)
      avaliadas += res.total_invoices_avaliadas
      passos += res.total_passos_executados
    } catch (e) {
      logger.error({ err: e, tenant_id: Number(r.tenant_id) }, 'regua de cobranca: empresa falhou')
    }
  }
  return { empresas: comRegra.length, avaliadas, passos }
}

/**
 * Sobe o agendador. Chamado por `server.ts`, nunca por `app.ts` — os testes
 * montam o app e nao devem ganhar um timer disparando em segundo plano.
 */
export function iniciarAgendador(): void {
  if (timer) return
  jobs = montarJobs()

  const ligados = jobs.filter((j) => j.ligado)
  if (ligados.length === 0) {
    logger.warn('agendador: nenhum job ligado — nada sera executado automaticamente')
  }
  for (const j of jobs) {
    logger.info({ job: j.nome, ligado: j.ligado, agendamento: j.agendamento }, 'agendador: job registrado')
  }

  timer = setInterval(tick, TICK_MS)
  // Nao segura o processo vivo por si so: no shutdown o `server.close` manda.
  timer.unref()
}

export function pararAgendador(): void {
  if (timer) clearInterval(timer)
  timer = null
}

/** Estado dos jobs para `GET /automations/workers`. */
export function estadoDosJobs(): EstadoDoJob[] {
  return jobs.map((j) => ({
    nome: j.nome,
    ligado: j.ligado,
    agendamento: j.agendamento,
    rodando: j.rodando,
    execucoes: j.execucoes,
    ultima_execucao: j.ultimaExecucao ? j.ultimaExecucao.toISOString() : null,
    ultimo_resultado: j.ultimoResultado,
    ultimo_erro: j.ultimoErro,
  }))
}

/** Exportado so para o teste: decide se um job diario vence agora. */
export const _paraTeste = { jobDiarioVenceu, minutosDoHorario, diaLocal, JANELA_DIARIA_MINUTOS }
