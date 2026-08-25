/**
 * Worker da regua de cobranca.
 *
 * Percorre as faturas em aberto, descobre quantos dias cada uma esta do
 * vencimento e executa os passos da regua configurados para aquele dia:
 * notificar por WhatsApp ou e-mail, bloquear o rastreador ou cancelar o
 * cliente.
 *
 * Este arquivo nasceu da quebra de uma unica funcao de 147 linhas com
 * complexidade ciclomatica 36 e 10 niveis de aninhamento — a mais complexa do
 * projeto, e a unica que age sozinha sobre o cliente. O comportamento e o
 * mesmo; o que mudou e que agora cada decisao cabe na cabeca de quem le, e
 * cada parte pode ser lida sem carregar o resto.
 *
 * Ordem de avaliacao das acoes (preservada da versao anterior):
 *   whatsapp  integracao ativa + telefone + acao notificar + mensagem -> enfileira
 *             integracao inativa                                     -> sem_integracao_whatsapp
 *             qualquer outro caso                                    -> simulado
 *   email     integracao ativa + e-mail + acao notificar + mensagem  -> envia
 *             integracao inativa                                     -> sem_integracao_email
 *             qualquer outro caso                                    -> simulado
 *   sms       integracao ativa + telefone + acao notificar + mensagem -> envia
 *             integracao inativa                                     -> sem_integracao_sms
 *             qualquer outro caso                                    -> simulado
 *   sistema   acao bloquear                                          -> desabilita rastreadores
 *             acao cancelar                                          -> marca cliente cancelado
 */
import { prisma } from '../../config/database.js'
import { sendEmail, isEmailConfigured } from '../../services/email/email-service.js'
import { enviarSms, isSmsConfigured } from '../../services/sms/sms-service.js'
import { hojeComoDia, somarDias, diaDaColunaDate, diferencaEmDias, formatarDia } from '../../core/dates.js'
import { linkDaFatura } from '../../core/url-publica.js'
import { tokenPublicoDaFatura } from '../invoices/token-publico.js'

// ────────────────────────────────────────────────────────────
// Tipos
// ────────────────────────────────────────────────────────────

export interface PassoDaRegua {
  id: bigint
  ordem: number
  dias_offset: number
  canal: string
  acao: string
  assunto: string | null
  mensagem: string | null
}

export interface FaturaEmCobranca {
  id: bigint
  valor: unknown
  vencimento: Date
  client_id: bigint | null
  client_nome: string | null
  client_telefone: string | null
  client_whatsapp: string | null
  client_email: string | null
}

export interface RunResult {
  total_invoices_avaliadas: number
  total_passos_executados: number
  detalhes: Array<{
    invoice_id: number
    dias_offset: number
    step_id: number
    canal: string
    acao: string
  }>
}

/** Integracoes do tenant, consultadas uma vez por execucao. */
interface Integracoes {
  whatsapp: boolean
  email: boolean
  sms: boolean
}

interface ResultadoAcao {
  status: string
  /** Texto acrescentado ao log da execucao. */
  detalhe: string
}

/** Contexto fixo durante uma execucao da regua. */
interface ContextoDaExecucao {
  tenantId: bigint
  dryRun: boolean
  hoje: Date
  passos: PassoDaRegua[]
  integracoes: Integracoes
  /** Pares "faturaId:passoId" ja executados — evita repetir cobranca. */
  jaExecutados: Set<string>
  bloquearDispositivos: BloqueadorDeDispositivos
}

type Variaveis = Record<string, string>

// ────────────────────────────────────────────────────────────
// Consultas
// ────────────────────────────────────────────────────────────

export async function carregarPassosAtivos(tenantId: bigint): Promise<PassoDaRegua[]> {
  return prisma.$queryRaw<PassoDaRegua[]>`
    SELECT s.id, s.ordem, s.dias_offset, s.canal, s.acao, s.assunto, s.mensagem
    FROM dunning_steps s
    JOIN dunning_rules r ON r.id = s.dunning_rule_id AND r.tenant_id = s.tenant_id
    WHERE s.tenant_id = ${tenantId} AND s.ativo = 1 AND r.ativo = 1
    ORDER BY s.ordem
  `
}

/**
 * Faixa de vencimentos que pode interessar aos passos configurados.
 *
 * Um passo de offset N age sobre a fatura que venceu ha N dias, entao a busca
 * cobre de (hoje - maiorOffset) a (hoje - menorOffset). Um dia de folga em
 * cada ponta protege contra execucao na virada do dia.
 */
export function janelaDeVencimentos(passos: PassoDaRegua[], hoje = hojeComoDia()): { de: Date; ate: Date } {
  const offsets = passos.map((p) => p.dias_offset)
  return {
    de: somarDias(hoje, -Math.max(...offsets) - 1),
    ate: somarDias(hoje, -Math.min(...offsets) + 1),
  }
}

export async function carregarFaturasNaJanela(tenantId: bigint, janela: { de: Date; ate: Date }): Promise<FaturaEmCobranca[]> {
  return prisma.$queryRaw<FaturaEmCobranca[]>`
    SELECT i.id, i.valor, i.vencimento, i.client_id,
           c.nome AS client_nome,
           c.telefone AS client_telefone,
           c.whatsapp AS client_whatsapp,
           c.email AS client_email
    FROM invoices i
    LEFT JOIN clients c ON c.id = i.client_id
    WHERE i.tenant_id = ${tenantId}
      AND i.status IN ('pendente', 'atrasado')
      AND i.vencimento BETWEEN ${janela.de} AND ${janela.ate}
  `
}

async function carregarIntegracoes(tenantId: bigint): Promise<Integracoes> {
  const [wa, email, sms] = await Promise.all([
    prisma.tenant_integrations.findFirst({
      where: { tenant_id: tenantId, tipo: 'whatsapp', status: 'ativo' },
      select: { id: true },
    }),
    isEmailConfigured(tenantId),
    isSmsConfigured(tenantId),
  ])
  return { whatsapp: wa != null, email, sms }
}

// ────────────────────────────────────────────────────────────
// Mensagem
// ────────────────────────────────────────────────────────────

export function renderMessage(template: string, vars: Variaveis): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => {
    const v = vars[k as string]
    return typeof v === 'string' ? v : m
  })
}

/**
 * As variaveis que a mensagem da regua substitui.
 *
 * ─── Por que virou assincrona, e por que `dryRun` importa ─────────────
 * `{link}` passou a exigir o token publico da fatura, que nasce sob demanda —
 * o que significa uma ESCRITA no banco. Como esta funcao e chamada ANTES do
 * `if (!ctx.dryRun)`, a versao ingenua faria a simulacao gravar token em toda
 * fatura que ela apenas examinou. Simulacao que altera dado deixa de ser
 * simulacao, e o operador so descobriria conferindo a tabela.
 *
 * Na simulacao o link sai como um marcador visivel: quem le o resultado
 * precisa ver que ali VAI um link, sem que um seja criado.
 */
export async function montarVariaveis(
  inv: FaturaEmCobranca,
  dryRun = false
): Promise<Variaveis> {
  return {
    cliente_nome: inv.client_nome ?? 'Cliente',
    valor: `R$ ${Number(inv.valor ?? 0).toFixed(2).replace('.', ',')}`,
    vencimento: formatarDia(inv.vencimento),
    numero: String(inv.id),
    link: dryRun
      ? '[link da fatura — nao gerado em simulacao]'
      : linkDaFatura(await tokenPublicoDaFatura(inv.id)),
  }
}

/** Telefone do cliente, so digitos. Prefere o WhatsApp ao fixo. */
function telefoneDe(inv: FaturaEmCobranca): string {
  return (inv.client_whatsapp ?? inv.client_telefone ?? '').replace(/\D/g, '')
}

// ────────────────────────────────────────────────────────────
// Acoes — uma funcao por canal
// ────────────────────────────────────────────────────────────

const NADA_A_FAZER: ResultadoAcao = { status: 'simulado', detalhe: '' }

export type BloqueadorDeDispositivos = (
  tenantId: bigint,
  clientId: bigint | null,
  log: (msg: string) => void,
  /** `false` reativa o rastreamento. Opcional para nao quebrar quem ja injeta. */
  suspender?: boolean
) => Promise<string>

/** Tudo que uma acao precisa saber, num pacote so. */
interface Alvo {
  ctx: ContextoDaExecucao
  inv: FaturaEmCobranca
  passo: PassoDaRegua
  vars: Variaveis
  mensagem: string
}

async function acaoWhatsApp({ ctx, inv, passo, vars, mensagem }: Alvo): Promise<ResultadoAcao> {
  if (!ctx.integracoes.whatsapp) return { status: 'sem_integracao_whatsapp', detalhe: '' }

  const numero = telefoneDe(inv)
  if (passo.acao !== 'notificar' || !numero || !mensagem) return NADA_A_FAZER

  await prisma.whatsapp_queue.create({
    data: {
      tenant_id: ctx.tenantId,
      numero,
      cliente_nome: vars.cliente_nome!,
      texto: mensagem,
      invoice_id: inv.id,
      status: 'pendente',
      created_at: new Date(),
    },
  })
  return { status: 'enfileirado_whatsapp', detalhe: ` · enfileirado em whatsapp_queue para ${numero}` }
}

async function acaoEmail({ ctx, inv, passo, vars, mensagem }: Alvo): Promise<ResultadoAcao> {
  if (!ctx.integracoes.email) return { status: 'sem_integracao_email', detalhe: '' }
  if (passo.acao !== 'notificar' || !inv.client_email || !mensagem) return NADA_A_FAZER

  const assunto = passo.assunto?.trim()
    ? renderMessage(passo.assunto, vars)
    : `Fatura #${inv.id} - ${vars.valor}`

  const envio = await sendEmail(ctx.tenantId, inv.client_email, assunto, mensagem)
  return envio.success
    ? { status: 'email_enviado', detalhe: ` · enviado para ${inv.client_email} (msgId ${envio.messageId ?? '-'})` }
    : { status: 'email_falha', detalhe: ` · falha SMTP: ${envio.error ?? 'desconhecido'}` }
}

/**
 * SMS sai na hora, como o e-mail — o gateway e uma chamada HTTP sincrona,
 * nao ha fila a alimentar como no WhatsApp. O texto passa por normalizarTexto
 * dentro de enviarSms: sem acento e no maximo 160 caracteres, entao mensagem
 * de regua escrita para WhatsApp chega truncada aqui de proposito.
 */
async function acaoSms({ ctx, inv, passo, vars, mensagem }: Alvo): Promise<ResultadoAcao> {
  if (!ctx.integracoes.sms) return { status: 'sem_integracao_sms', detalhe: '' }

  const numero = telefoneDe(inv)
  if (passo.acao !== 'notificar' || !numero || !mensagem) return NADA_A_FAZER

  const envio = await enviarSms(ctx.tenantId, numero, mensagem, {
    clientId: inv.client_id,
    invoiceId: inv.id,
    clienteNome: vars.cliente_nome ?? null,
  })
  return envio.success
    ? { status: 'sms_enviado', detalhe: ` · enviado para ${envio.numero} (id ${envio.id ?? '-'})` }
    : { status: 'sms_falha', detalhe: ` · falha no gateway: ${envio.error ?? 'desconhecido'}` }
}

async function acaoSistema({ ctx, inv, passo }: Alvo): Promise<ResultadoAcao> {
  // `desbloquear` era oferecido na tela e caia em NADA_A_FAZER aqui embaixo: o
  // passo aparecia executado no log e o cliente que pagou continuava sem ver o
  // proprio veiculo. Suspender sem reativar e pior do que nao suspender.
  if (passo.acao === 'bloquear' || passo.acao === 'desbloquear') {
    let detalhe = ''
    const status = await ctx.bloquearDispositivos(
      ctx.tenantId, inv.client_id,
      (msg) => { detalhe += ` · ${msg}` },
      passo.acao === 'bloquear'
    )
    return { status, detalhe }
  }

  if (passo.acao === 'cancelar') {
    if (!inv.client_id) return { status: 'simulado_cancelar', detalhe: '' }
    await prisma.clients.update({
      where: { id: inv.client_id },
      data: { status: 'cancelado', updated_at: new Date() },
    })
    return { status: 'cliente_cancelado', detalhe: ` · client_id=${inv.client_id} -> status=cancelado` }
  }

  return NADA_A_FAZER
}

/** Despacha para a acao do canal do passo. */
async function executarAcao(alvo: Alvo): Promise<ResultadoAcao> {
  switch (alvo.passo.canal) {
    case 'whatsapp': return acaoWhatsApp(alvo)
    case 'email': return acaoEmail(alvo)
    case 'sms': return acaoSms(alvo)
    case 'sistema': return acaoSistema(alvo)
    default: return NADA_A_FAZER
  }
}

// ────────────────────────────────────────────────────────────
// Orquestracao
// ────────────────────────────────────────────────────────────

/**
 * Passos ja executados, carregados de uma vez para as faturas da janela.
 *
 * Antes havia um COUNT por passo por fatura — com 200 faturas na janela isso
 * eram centenas de idas ao banco numa rotina que roda periodicamente. Uma
 * consulta resolve, e a checagem vira busca em memoria.
 *
 * Um passo so pode rodar uma vez por fatura: e o que impede cobrar o cliente
 * duas vezes pelo mesmo motivo.
 */
async function carregarJaExecutados(tenantId: bigint, faturas: FaturaEmCobranca[]): Promise<Set<string>> {
  if (faturas.length === 0) return new Set()
  const rows = await prisma.dunning_executions.findMany({
    where: { tenant_id: tenantId, invoice_id: { in: faturas.map((f) => f.id) } },
    select: { invoice_id: true, dunning_step_id: true },
  })
  return new Set(rows.map((r) => `${r.invoice_id}:${r.dunning_step_id}`))
}

const chaveExecucao = (invoiceId: bigint, stepId: bigint): string => `${invoiceId}:${stepId}`

function descreverExecucao(inv: FaturaEmCobranca, passo: PassoDaRegua, vars: Variaveis): string {
  return `Cliente: ${vars.cliente_nome} · Fatura #${inv.id} · ${vars.valor}`
    + ` · venc ${vars.vencimento} · canal ${passo.canal} · acao ${passo.acao}`
}

/** Aplica a uma fatura os passos configurados para o seu dia de atraso. */
async function processarFatura(ctx: ContextoDaExecucao, inv: FaturaEmCobranca): Promise<RunResult['detalhes']> {
  // `vencimento` e coluna DATE: comparar dias civis, nunca instantes. Ver
  // core/dates.ts — foi aqui que a regua andava um dia adiantada.
  const diasOff = diferencaEmDias(diaDaColunaDate(inv.vencimento), ctx.hoje)
  const doDia = ctx.passos.filter(
    (p) => p.dias_offset === diasOff && !ctx.jaExecutados.has(chaveExecucao(inv.id, p.id))
  )
  if (doDia.length === 0) return []

  const vars = await montarVariaveis(inv, ctx.dryRun)
  const executados: RunResult['detalhes'] = []

  for (const passo of doDia) {
    // Sequencial de proposito: cada passo pode disparar mensagem ao cliente
    // ou bloquear rastreador, e paralelizar isso multiplicaria a carga sobre
    // WhatsApp, SMTP e a plataforma de rastreamento de uma vez so.
    // eslint-disable-next-line no-await-in-loop
    if (!ctx.dryRun) await aplicarPasso(ctx, inv, passo, vars)

    executados.push({
      invoice_id: Number(inv.id),
      dias_offset: diasOff,
      step_id: Number(passo.id),
      canal: passo.canal,
      acao: passo.acao,
    })
  }
  return executados
}

/** Executa a acao do passo e registra o que aconteceu. */
async function aplicarPasso(
  ctx: ContextoDaExecucao, inv: FaturaEmCobranca, passo: PassoDaRegua, vars: Variaveis
): Promise<void> {
  const mensagem = passo.mensagem ? renderMessage(passo.mensagem, vars) : ''
  const acao = await executarAcao({ ctx, inv, passo, vars, mensagem })
  await prisma.dunning_executions.create({
    data: {
      tenant_id: ctx.tenantId,
      invoice_id: inv.id,
      dunning_step_id: passo.id,
      executado_em: new Date(),
      status: acao.status,
      detalhes: descreverExecucao(inv, passo, vars) + acao.detalhe,
    },
  })
}

export async function runWorker(
  tenantId: bigint,
  dryRun: boolean,
  bloquearDispositivos: BloqueadorDeDispositivos
): Promise<RunResult> {
  const result: RunResult = { total_invoices_avaliadas: 0, total_passos_executados: 0, detalhes: [] }

  const passos = await carregarPassosAtivos(tenantId)
  if (passos.length === 0) return result

  const hoje = hojeComoDia()
  const faturas = await carregarFaturasNaJanela(tenantId, janelaDeVencimentos(passos, hoje))
  result.total_invoices_avaliadas = faturas.length
  if (faturas.length === 0) return result

  const [integracoes, jaExecutados] = await Promise.all([
    carregarIntegracoes(tenantId),
    carregarJaExecutados(tenantId, faturas),
  ])
  const ctx: ContextoDaExecucao = {
    tenantId, dryRun, hoje, passos, integracoes, jaExecutados, bloquearDispositivos,
  }

  for (const inv of faturas) {
    // Sequencial: ver a nota em processarFatura sobre carga nas integracoes.
    // eslint-disable-next-line no-await-in-loop
    const executados = await processarFatura(ctx, inv)
    result.detalhes.push(...executados)
    result.total_passos_executados += executados.length
  }

  return result
}
