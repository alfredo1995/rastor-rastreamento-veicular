/**
 * Ativacao comercial da montagem — a Ruptura 1 da vistoria de 26/08/2026.
 *
 * ─── O que estava quebrado ────────────────────────────────────────────
 *
 * `concluir()` gravava `status='concluida'`, avisava o cliente e disparava o
 * NPS. E terminava. Nao mexia na montagem, nao gerava contrato e nao iniciava
 * cobranca. O tecnico instalava, a OS fechava, e do ponto de vista do ERP nada
 * tinha comecado — a placa seguia sem data de inicio de servico.
 *
 * ─── Por que a instalacao, e nao a assinatura ─────────────────────────
 *
 * Nao foi escolha minha: esta escrito no contrato que o cliente assina.
 *
 *   6.2   "A prestacao dos servicos tem inicio com a instalacao e ativacao
 *          do EQUIPAMENTO"
 *   12.2  "A primeira mensalidade sera calculada pro rata die a contar da
 *          DATA DE ATIVACAO"
 *   13.1  "O contrato vigorara pelo prazo indicado, contado da ativacao"
 *
 * A assinatura e documento pre-requisito, nao gatilho de cobranca — e por isso
 * a "Ruptura 2" (assinar nao inicia cobranca) nao se fecha ligando assinatura
 * a fatura: fecha-se aqui, porque quem inicia e a ativacao. Cliente que assina
 * hoje e instala daqui a duas semanas paga a partir da instalacao, e e isso
 * que ele leu antes de assinar.
 *
 * ─── Por que nao lanca ────────────────────────────────────────────────
 *
 * Mesma regra do gancho de NPS: a OS FOI concluida e o tecnico ja foi embora.
 * Deixar a ativacao derrubar a conclusao trocaria um problema pequeno (placa
 * sem data de ativacao, que se corrige na tela) por um grande (OS aberta para
 * sempre, tecnico parado no cliente).
 */

import { prisma } from '../../config/database.js'
import { logger } from '../../utils/logger.js'

/**
 * Palavras que identificam uma OS de INSTALACAO.
 *
 * `service_orders.tipo_servico` e texto livre (`z.string()`), sem lista
 * fechada — entao nao da para comparar por igualdade sem inventar uma
 * convencao que os dados existentes nao seguem. Comparar por trecho
 * normalizado aceita "instalacao", "Instalação", "INSTALACAO INICIAL" e
 * "instalacao/migracao".
 *
 * Manutencao, retirada e migracao ficam de FORA de proposito: manutencao
 * acontece em placa que ja fatura, e retirada e o oposto de ativar. Se um dia
 * `tipo_servico` virar lista fechada, esta funcao vira uma comparacao simples
 * — e o teste que a cobre continua valendo igual.
 */
const PALAVRAS_DE_INSTALACAO = ['instala']

/**
 * Remove acento e caixa, para comparar texto que humano digitou.
 *
 * A faixa dos acentos vai por `\p{Diacritic}` (escapes), e nao pelos
 * caracteres combinantes escritos direto no arquivo. Escrito direto, o regex
 * fica com bytes que nao aparecem no editor — e este projeto ja teve TRES
 * guardas cegas por caractere invisivel (o byte 0x08) e uma por CRLF. Escape e
 * legivel na revisao; caractere combinante solto nao e.
 */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

export function ehInstalacao(tipoServico: string | null | undefined): boolean {
  const t = normalizar(String(tipoServico ?? ''))
  if (!t) return false
  // Retirada e desinstalacao contem "instala" e sao o CONTRARIO de ativar.
  if (t.includes('desinstala') || t.includes('retirada') || t.includes('remocao')) return false
  return PALAVRAS_DE_INSTALACAO.some((p) => t.includes(p))
}

export interface ResultadoDaAtivacao {
  status: string
  detalhe: string
}

/**
 * Marca como comercialmente ativa a montagem do veiculo desta OS.
 *
 * Idempotente: montagem que ja tem `ativado_em` nao e tocada. Concluir a mesma
 * OS duas vezes, ou fazer uma manutencao depois, nao pode mover a data que a
 * primeira fatura e a vigencia do contrato usam como marco.
 *
 * `agora` e injetavel porque a data gravada aqui vira dinheiro na fatura
 * seguinte, e teste que depende do relogio do momento ja falhou neste projeto.
 */
export async function ativarPelaConclusaoDaOs(
  tenantId: bigint,
  ordem: { id: bigint; tipo_servico: string | null; vehicle_id: bigint | null },
  agora: Date = new Date()
): Promise<ResultadoDaAtivacao> {
  try {
    if (!ehInstalacao(ordem.tipo_servico)) {
      return { status: 'nao_e_instalacao', detalhe: `tipo "${ordem.tipo_servico ?? '-'}" nao ativa` }
    }
    if (!ordem.vehicle_id) {
      return { status: 'os_sem_veiculo', detalhe: 'OS sem veiculo vinculado' }
    }

    const montagem = await montagemAtivaDoVeiculo(tenantId, ordem.vehicle_id, ordem.id)
    if (!montagem) {
      // Acontece de verdade: OS de instalacao concluida antes de alguem montar
      // o conjunto na tela Montar Veiculo. Nao e erro do tecnico, e ordem de
      // trabalho — por isso e aviso, e nao falha.
      logger.warn(
        { evento: 'ativacao_sem_montagem', tenant_id: String(tenantId), os_id: String(ordem.id) },
        'OS de instalacao concluida sem montagem ativa para o veiculo'
      )
      return { status: 'sem_montagem', detalhe: 'nenhuma montagem ativa para o veiculo desta OS' }
    }

    if (montagem.ativado_em) {
      return {
        status: 'ja_ativada',
        detalhe: `montagem ${montagem.id} ativa desde ${montagem.ativado_em.toISOString().slice(0, 10)}`,
      }
    }

    await prisma.device_assignments.update({
      where: { id: montagem.id },
      data: { ativado_em: agora, updated_at: agora },
    })

    logger.info(
      {
        evento: 'ativacao_comercial',
        tenant_id: String(tenantId),
        os_id: String(ordem.id),
        montagem_id: String(montagem.id),
        vehicle_id: String(ordem.vehicle_id),
      },
      'montagem ativada comercialmente pela conclusao da OS'
    )
    return { status: 'ativada', detalhe: `montagem ${montagem.id} ativada` }
  } catch (e: unknown) {
    const err = e as { message?: string }
    logger.error(
      { evento: 'ativacao_comercial_falhou', os_id: String(ordem.id), erro: err.message ?? '-' },
      'falha ao ativar montagem na conclusao da OS'
    )
    return { status: 'ativacao_falha', detalhe: err.message ?? 'erro desconhecido' }
  }
}

/**
 * A montagem desta ordem — e so entao a do veiculo.
 *
 * ─── Por que duas perguntas, e nesta ordem ───────────────────────────
 *
 * Ate 26/08/2026 havia so a segunda, e o proprio codigo registrava o motivo:
 * "a OS e a montagem NAO SE CONHECEM — nao ha coluna ligando as duas, e a
 * ativacao adivinha o vinculo pelo `vehicle_id`". A coluna existe agora, e a
 * pergunta certa passou a ser possivel.
 *
 * Adivinhar pelo veiculo erra em dois casos reais:
 *
 *   - TROCA DE RASTREADOR. O veiculo acumula montagens; a antiga fica com
 *     `data_remocao`, mas se alguem esquecer de remove-la sao duas ativas e
 *     "a mais recente" e um desempate arbitrario.
 *   - SEGUNDA ORDEM NO MESMO VEICULO. Uma manutencao meses depois encontraria
 *     a montagem da instalacao — que ja tem `ativado_em` e por isso nao seria
 *     tocada. Funciona por sorte, e nao por desenho.
 *
 * A busca pelo veiculo CONTINUA como segunda tentativa, e nao e legado
 * inutil: as 403 montagens de producao nasceram da sincronizacao, sem ordem
 * nenhuma, e uma ordem aberta hoje para uma delas nao teria vinculo. Remover o
 * fallback faria essas placas deixarem de ativar.
 */
async function montagemAtivaDoVeiculo(
  tenantId: bigint,
  vehicleId: bigint,
  ordemId: bigint
): Promise<{ id: bigint; ativado_em: Date | null } | null> {
  const daOrdem = await prisma.device_assignments.findFirst({
    where: { tenant_id: tenantId, service_order_id: ordemId, status: 'ativo' },
    select: { id: true, ativado_em: true },
    orderBy: { id: 'desc' },
  })
  if (daOrdem) return daOrdem

  return prisma.device_assignments.findFirst({
    where: { tenant_id: tenantId, vehicle_id: vehicleId, status: 'ativo' },
    select: { id: true, ativado_em: true },
    orderBy: { id: 'desc' },
  })
}
