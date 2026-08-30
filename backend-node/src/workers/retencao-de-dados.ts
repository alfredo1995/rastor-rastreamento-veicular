/**
 * Descarte do dado pessoal que passou do prazo.
 *
 * ─── Por que este worker precisava existir HOJE ───────────────────────
 *
 * Porque sem ele os tres prazos que entraram no cadastro da empresa
 * (`retencao_historico_rota_dias`, `retencao_mensagens_dias`,
 * `retencao_leads_dias`) seriam mais um caso de parametro que aparece na tela,
 * o operador preenche, a tela salva — e nenhuma linha de codigo le. Foi
 * exatamente isso que aconteceu com `exigir_checklist` e companhia, e o que a
 * guarda `parametros-lidos.test.ts` passou a impedir.
 *
 * Prometer descarte na politica de privacidade e nao descartar e pior do que
 * nao prometer.
 *
 * ─── Zero significa NAO APAGA, e e o padrao ───────────────────────────
 *
 * Nenhuma empresa comeca com prazo definido. Enquanto o valor for zero, este
 * worker nao toca em nada — ele pode rodar todo dia sem consequencia. Ligar
 * cada prazo e um ato deliberado no cadastro, porque apagar nao tem volta.
 *
 * ─── O que ele NAO faz ────────────────────────────────────────────────
 *
 * Nao mexe em fatura, nota fiscal, contrato assinado nem ordem de servico. Sao
 * documentos com prazo legal proprio, e um worker de limpeza nao e o lugar
 * para decidir sobre eles. O que sai daqui e o que so serve para identificar
 * ou seguir a pessoa.
 */

import { prisma } from '../config/database.js'
import { logger } from '../utils/logger.js'
import { parametros } from '../modules/empresa/empresa.parametros.js'
import { somarDias, hojeComoDia } from '../core/dates.js'

export interface ResultadoDaRetencao {
  tenant_id: number
  /** Tabela -> quantas linhas sairam. Vazio quando nenhum prazo esta ligado. */
  apagado: Record<string, number>
  /** Prazos configurados, para o registro dizer POR QUE nao apagou nada. */
  prazos: Record<string, number>
}

const CHAVES = [
  'retencao_historico_rota_dias',
  'retencao_mensagens_dias',
  'retencao_leads_dias',
  'retencao_nps_dias',
] as const

export async function aplicarRetencaoDoTenant(tenantId: number): Promise<ResultadoDaRetencao> {
  const cfg = await parametros(tenantId, [...CHAVES])
  const prazos = Object.fromEntries(CHAVES.map((c) => [c, Number(cfg[c] ?? 0)]))
  const tid = BigInt(tenantId)
  const apagado: Record<string, number> = {}

  // Corte em dia civil, e nao `new Date()`: o prazo e contado em DIAS, e usar o
  // instante atual faria a linha de ontem as 23h sobreviver algumas horas a
  // mais que a de ontem as 01h. Mesma regra do resto do sistema (core/dates).
  const hoje = hojeComoDia()

  if (prazos.retencao_historico_rota_dias! > 0) {
    const corte = somarDias(hoje, -prazos.retencao_historico_rota_dias!)
    apagado.position_history = (await prisma.position_history.deleteMany({
      where: { tenant_id: tid, data_hora: { lt: corte } },
    })).count
  }

  if (prazos.retencao_mensagens_dias! > 0) {
    const corte = somarDias(hoje, -prazos.retencao_mensagens_dias!)
    // So o que JA SAIU. Mensagem pendente com data antiga e uma entrega que
    // ainda nao aconteceu: apaga-la seria cancelar o aviso sem avisar ninguem.
    apagado.whatsapp_queue = (await prisma.whatsapp_queue.deleteMany({
      where: { tenant_id: tid, created_at: { lt: corte }, status: { not: 'pendente' } },
    })).count
    apagado.sms_queue = (await prisma.sms_queue.deleteMany({
      where: { tenant_id: tid, created_at: { lt: corte }, status: { not: 'pendente' } },
    })).count
    // O HISTORICO segue o mesmo prazo da fila, e ate 28/08/2026 nao seguia
    // nada: a fila era apagada e o historico ficava para sempre. O catalogo da
    // LGPD ja dizia "180 dias, igual a fila", e o codigo nao cumpria — dado
    // pessoal guardado alem do prazo declarado e o oposto do que a declaracao
    // promete a quem a le.
    //
    // Sem a guarda de `status` que a fila tem: aqui nao existe "pendente".
    // Toda linha do historico e algo que JA aconteceu.
    apagado.whatsapp_history = (await prisma.whatsapp_history.deleteMany({
      where: { tenant_id: tid, created_at: { lt: corte } },
    })).count
  }

  if (prazos.retencao_leads_dias! > 0) {
    const corte = somarDias(hoje, -prazos.retencao_leads_dias!)
    // Lead que VIROU cliente nao e apagado: o `client_id` preenchido diz que a
    // pessoa contratou, e ai o dado passa a ter a base legal do contrato.
    apagado.client_leads = (await prisma.client_leads.deleteMany({
      where: { tenant_id: tid, created_at: { lt: corte }, client_id: null },
    })).count
  }

  if (prazos.retencao_nps_dias! > 0) {
    const corte = somarDias(hoje, -prazos.retencao_nps_dias!)
    // ─── A promessa que nao era cumprida ────────────────────────────
    //
    // O levantamento da LGPD declara 24 meses para `nps_responses` desde que
    // existe, e ate 30/08/2026 NENHUM codigo apagava uma linha sequer: nao
    // havia parametro nem descarte. O titular que lesse a tela de Privacidade
    // acreditaria num prazo que o sistema nao tinha como cumprir.
    //
    // E o mesmo defeito que o historico de WhatsApp teve em 28/08, no arquivo
    // acima: prazo declarado, dado guardado para sempre.
    //
    // O que torna esta tabela sensivel nao e a nota, e o COMENTARIO: e texto
    // livre, e a pessoa escreve ali o que quiser — nome de terceiro, queixa
    // sobre um funcionario, o que for.
    apagado.nps_responses = (await prisma.nps_responses.deleteMany({
      where: { tenant_id: tid, created_at: { lt: corte } },
    })).count
  }

  const total = Object.values(apagado).reduce((s, n) => s + n, 0)
  if (total > 0) {
    // Nivel de aviso, e nao de informacao: apagar dado pessoal e irreversivel,
    // e precisa aparecer sem ninguem ir procurar.
    logger.warn({ evento: 'retencao_aplicada', tenant_id: tenantId, apagado, prazos },
      'dado pessoal descartado por prazo de retencao')
  }

  return { tenant_id: tenantId, apagado, prazos }
}

export async function aplicarRetencaoDeTodosOsTenants(): Promise<ResultadoDaRetencao[]> {
  const tenants = await prisma.tenants.findMany({
    where: { status: 'ativo' }, select: { id: true },
  })
  const saida: ResultadoDaRetencao[] = []
  for (const t of tenants) {
    try {
      // Sequencial de proposito: cada volta dispara ate quatro DELETE que
      // podem varrer centenas de milhares de linhas de `position_history`.
      // Em paralelo, isso e um pico de I/O as 03:00 em cima do mesmo banco que
      // atende a sincronizacao de posicoes — e a limpeza nao tem pressa.
      // eslint-disable-next-line no-await-in-loop
      saida.push(await aplicarRetencaoDoTenant(Number(t.id)))
    } catch (e) {
      // Uma empresa com problema nao pode impedir o descarte das outras — a
      // obrigacao de descartar e de cada uma, separadamente.
      logger.error({ evento: 'retencao_falhou', tenant_id: Number(t.id), erro: String(e) },
        'retencao de dados falhou para uma empresa')
    }
  }
  return saida
}

/** Resumo para o registro de rodadas do agendador. */
export function somarRetencao(rs: ResultadoDaRetencao[]) {
  const apagado: Record<string, number> = {}
  let comPrazoLigado = 0
  for (const r of rs) {
    if (Object.values(r.prazos).some((p) => p > 0)) comPrazoLigado++
    for (const [tabela, n] of Object.entries(r.apagado)) {
      apagado[tabela] = (apagado[tabela] ?? 0) + n
    }
  }
  return {
    empresas: rs.length,
    // Dito por extenso: "0 apagados" com nenhum prazo ligado e um resultado
    // certo, e "0 apagados" com prazo ligado e outra coisa.
    empresas_com_prazo_definido: comPrazoLigado,
    ...apagado,
  }
}
