/**
 * Sincronizacao dos CADASTROS vindos da plataforma de rastreamento:
 * clientes (groups), geocercas, catalogo de modelos e os aparelhos
 * (veiculo + rastreador + chip).
 *
 * ─── Por que esta separado das posicoes ───────────────────────────────
 * Posicao muda o tempo todo e tem job proprio de 120s
 * (`workers/sync-posicoes.ts`). Cadastro muda quando alguem digita: varrer
 * tudo a cada poucos minutos custaria caro para, na maioria das vezes, nao
 * achar nada. Sao ritmos diferentes, entao sao rotinas diferentes.
 *
 * ─── Por que saiu da rota ─────────────────────────────────────────────
 * Estava inteiro dentro de `POST /sync/execute`, e por isso so existia com
 * alguem clicando. Regra de negocio precisa ser chamavel por um worker — e o
 * job diario e exatamente esse chamador.
 *
 * ─── O QUE ESTA FUNCAO SOBRESCREVE (leia antes de agenda-la) ──────────
 * Todas as gravacoes passam por `somenteOPreenchido`, que descarta o que a
 * plataforma NAO informou: campo que ela deixou vazio preserva o valor local.
 * Mas o que ela informa **vence**. Quer dizer: se alguem corrigiu a mao o
 * telefone de um cliente aqui, e la o telefone antigo continua preenchido, a
 * proxima sincronizacao devolve o antigo.
 *
 * Enquanto isso acontecia so no clique, era escolha consciente de quem
 * clicava. Num job diario vira perda silenciosa e recorrente. Por isso a
 * rotina automatica nasce DESLIGADA (`WORKER_SYNC_CADASTROS=false`): ligar
 * significa declarar que a plataforma e a fonte da verdade desses campos, e
 * que ninguem edita cadastro pelo RASTOR. Para quem opera assim, ligar e
 * certo e resolve cadastro desatualizado por esquecimento.
 */

import { logger } from '../../utils/logger.js'
import type { TraccarService } from '../../services/tracking/traccar-service.js'
import { gravarClientes, gravarDispositivos, gravarGeocercas } from './sync.routes.js'
import { sincronizarModelos } from '../device-models/device-models.service.js'

export interface ResultadoDosCadastros {
  clientes: { total: number; criados: number; atualizados: number }
  geocercas: { total: number; criadas: number; atualizadas: number; ignoradas: number }
  modelos: { total: number; criados: number; atualizados: number }
  veiculos: { total: number; criados: number; atualizados: number }
  rastreadores: { criados: number; atualizados: number }
  chips: { criados: number; atualizados: number }
  /**
   * Qual rastreador ficou em qual veiculo. Sai no resultado porque uma rodada
   * pode criar centenas destas — a primeira depois da correcao recupera todo o
   * parque de uma vez — e operacao desse tamanho nao pode acontecer calada.
   */
  montagens: { criadas: number; atualizadas: number }
  /** Chips cujo numero ja pertencia a outro chip e por isso nao foi copiado. */
  chips_linha_em_conflito: number
  /** Placas que ja pertenciam a outro veiculo daqui e por isso nao entraram. */
  veiculos_placa_em_conflito: number
  /** Documentos que ja pertenciam a outro cliente daqui e por isso nao entraram. */
  documentos_em_conflito: number
  /** Etapas que falharam, com o motivo. Uma etapa nao derruba as outras. */
  falhas: Array<{ etapa: string; motivo: string }>
}

function vazio(): ResultadoDosCadastros {
  return {
    clientes: { total: 0, criados: 0, atualizados: 0 },
    geocercas: { total: 0, criadas: 0, atualizadas: 0, ignoradas: 0 },
    modelos: { total: 0, criados: 0, atualizados: 0 },
    veiculos: { total: 0, criados: 0, atualizados: 0 },
    rastreadores: { criados: 0, atualizados: 0 },
    chips: { criados: 0, atualizados: 0 },
    montagens: { criadas: 0, atualizadas: 0 },
    chips_linha_em_conflito: 0,
    veiculos_placa_em_conflito: 0,
    documentos_em_conflito: 0,
    falhas: [],
  }
}

/**
 * Roda uma etapa sem deixar que ela derrube a sincronizacao inteira.
 *
 * Uma etapa que falha e ocorrencia normal: a plataforma pode nao expor
 * geocercas, ou devolver erro so naquele recurso. Abortar tudo por causa de
 * uma faria a sincronizacao de 400 aparelhos depender de um endpoint que nem
 * todo cliente usa.
 */
async function etapa<T>(
  nome: string,
  resultado: ResultadoDosCadastros,
  fn: () => Promise<T>
): Promise<T | null> {
  try {
    return await fn()
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e)
    resultado.falhas.push({ etapa: nome, motivo })
    logger.warn({ etapa: nome, motivo }, 'sincronizacao de cadastros: etapa falhou')
    return null
  }
}

/** Lista da plataforma, ou null quando a resposta nao veio utilizavel. */
async function listar(
  chamada: () => Promise<{ success: boolean; data: unknown }>
): Promise<Array<Record<string, unknown>> | null> {
  const r = await chamada()
  if (!r.success || !Array.isArray(r.data)) return null
  return r.data as Array<Record<string, unknown>>
}

/**
 * Traz os cadastros de UMA empresa.
 *
 * A ordem importa: o catalogo de modelos vem ANTES dos aparelhos, para que
 * cada rastreador ja encontre o seu modelo cadastrado e possa apontar para
 * ele. Trocar a ordem faz os aparelhos nascerem sem modelo e so ganharem
 * vinculo na sincronizacao seguinte.
 */
export async function sincronizarCadastros(
  traccar: TraccarService,
  tenantId: number
): Promise<ResultadoDosCadastros> {
  const tid = BigInt(tenantId)
  const resultado = vazio()

  const grupos = await listar(() => traccar.getGroups())
  if (grupos) {
    await etapa('clientes', resultado, async () => {
      const c = await gravarClientes(grupos, tid)
      resultado.clientes = { total: grupos.length, criados: c.criados, atualizados: c.atualizados }
      resultado.documentos_em_conflito = c.documentos_em_conflito
    })
  }

  const cercas = await listar(() => traccar.getGeofences())
  if (cercas) {
    await etapa('geocercas', resultado, async () => {
      const g = await gravarGeocercas(cercas, tid)
      resultado.geocercas = {
        total: cercas.length, criadas: g.criadas, atualizadas: g.atualizadas, ignoradas: g.ignoradas,
      }
    })
  }

  const aparelhos = await listar(() => traccar.getAllDevices())
  if (aparelhos) {
    await etapa('modelos', resultado, async () => {
      const m = await sincronizarModelos(aparelhos, tenantId)
      resultado.modelos = {
        total: m.modelos_na_plataforma, criados: m.criados, atualizados: m.atualizados,
      }
    })

    await etapa('aparelhos', resultado, async () => {
      const d = await gravarDispositivos(aparelhos, tid)
      resultado.veiculos = {
        total: aparelhos.length, criados: d.veiculos_criados, atualizados: d.veiculos_atualizados,
      }
      resultado.rastreadores = {
        criados: d.rastreadores_criados, atualizados: d.rastreadores_atualizados,
      }
      resultado.chips = { criados: d.chips_criados, atualizados: d.chips_atualizados }
      resultado.montagens = { criadas: d.montagens_criadas, atualizadas: d.montagens_atualizadas }
      resultado.chips_linha_em_conflito = d.chips_linha_em_conflito
      resultado.veiculos_placa_em_conflito = d.veiculos_placa_em_conflito
    })
  }

  return resultado
}
