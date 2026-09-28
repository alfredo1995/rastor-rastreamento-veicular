/**
 * "O rastreador esta transmitindo?" — a pergunta que fechava a instalacao sem
 * resposta.
 *
 * ─── O buraco que isto tapa ───────────────────────────────────────────
 *
 * O check-list de instalacao prova o estado do VEICULO: farol, seta, buzina,
 * antes e depois. Nao ha uma linha sobre o equipamento que a instalacao
 * existe para instalar. O tecnico montava o conjunto, assinava e ia embora, e
 * a primeira pessoa a descobrir que o aparelho nunca reportou era o cliente,
 * dias depois, abrindo o mapa vazio — com a OS ja concluida, a placa ja
 * ativada e a primeira fatura ja emitida.
 *
 * Conferir isso custa uma chamada a plataforma, e o tecnico ainda esta ao
 * lado do carro, com a chave na mao. Depois, custa uma segunda visita.
 *
 * ─── A regra que da valor a este arquivo ──────────────────────────────
 *
 * **"Nao transmite" e "nao sei" nao podem ter a mesma cara.** Uma resposta
 * vermelha manda o tecnico desmontar o painel do carro; se a causa real for
 * a plataforma fora do ar, ele desmontou por nada. E o contrario e pior: um
 * verde por engano encerra a instalacao de um aparelho mudo.
 *
 * Por isso o resultado nao e um booleano. Sao SETE estados, e cinco deles
 * significam "nao deu para medir", cada um dizendo QUAL elo faltou:
 *
 *   sem_veiculo      a OS nao tem placa vinculada
 *   sem_montagem     o conjunto ainda nao foi montado — e o passo anterior
 *   sem_plataforma   a empresa e modo manual: nao existe o que consultar
 *   sem_vinculo      a placa existe aqui e nao tem par na plataforma
 *   indisponivel     a plataforma nao respondeu
 *   sem_posicao      o aparelho esta la e nunca reportou
 *   posicao_antiga   reportou, mas ha muito tempo
 *   transmitindo     reportou agora
 *
 * Desde 28/09/2026 ha uma SEGUNDA pergunta junto, em
 * `local-da-instalacao.ts`: "transmitindo DE ONDE?". Um aparelho pode falar
 * perfeitamente e ser o aparelho errado — IMEI trocado na montagem aponta para
 * um rastreador de outro carro, que tambem responde verde aqui. A comparacao
 * com o local onde o tecnico prestou o servico sai em `local`.
 *
 * `transmitindo` e `boolean | null` pela mesma razao que
 * `last_positions.ignicao` e tres-valorado (ver `sync.posicao.ts`): escrever
 * `false` a partir de silencio e afirmar um defeito que ninguem mediu.
 *
 * ─── Por que a leitura e AO VIVO, e nao de `last_positions` ───────────
 *
 * `last_positions` e alimentada pelo job `sync-posicoes`, que roda a cada dois
 * minutos e varre a frota inteira. Perguntar a ela seria medir o job, e nao o
 * aparelho: um rastreador recem-instalado so aparece la depois da proxima
 * rodada, e o tecnico leria "nao transmite" por atraso de um worker. Pior, a
 * empresa pode ter o job desligado — e ai a tabela responde a verdade de
 * ontem com cara de agora ([[vigia-que-mede-o-proprio-carimbo]]).
 *
 * Aqui se pergunta a plataforma, que e a fonte da verdade do dispositivo.
 */

import { prisma } from '../../config/database.js'
import { TraccarClientFactory } from '../../services/tracking/traccar-client-factory.js'
import { utcIso8601 } from '../../services/http-client.js'
import { distanciaEmTexto } from '../../core/distancia.js'
import {
  conferirLocalDaInstalacao,
  localNaoMedido,
  type ResultadoDoLocal,
} from './local-da-instalacao.js'

export const TRANSMISSAO = {
  /** Reportou dentro da janela. E o unico verde. */
  TRANSMITINDO: 'transmitindo',
  /** Esta na plataforma, reportou, mas faz tempo demais. */
  POSICAO_ANTIGA: 'posicao_antiga',
  /** Esta na plataforma e nao reportou nada na janela de busca. */
  SEM_POSICAO: 'sem_posicao',
  /** A OS nao tem veiculo vinculado. */
  SEM_VEICULO: 'sem_veiculo',
  /** Nao ha conjunto montado para esta placa. E o passo ANTERIOR a este teste. */
  SEM_MONTAGEM: 'sem_montagem',
  /** Empresa em modo manual, ou sem credencial de plataforma. */
  SEM_PLATAFORMA: 'sem_plataforma',
  /** A placa existe aqui e nao tem `id_traccar`. */
  SEM_VINCULO: 'sem_vinculo',
  /** A plataforma nao respondeu. */
  INDISPONIVEL: 'plataforma_indisponivel',
} as const

export type StatusDaTransmissao = (typeof TRANSMISSAO)[keyof typeof TRANSMISSAO]

/**
 * Quantos minutos de silencio ainda contam como "transmitindo".
 *
 * Quinze, e nao um ou dois. Rastreador parado com a ignicao desligada espaca
 * o envio de proposito — e economia de bateria e de pacote de dados, nao
 * defeito. Um limite apertado transformaria o comportamento NORMAL de um
 * aparelho recem-instalado num alarme vermelho, e o tecnico aprenderia em uma
 * semana a ignorar este teste.
 *
 * A idade medida sai SEMPRE na mensagem, com ou sem verde: quem esta olhando
 * para o carro sabe se dois minutos de silencio fazem sentido ali, e este
 * numero nao sabe.
 */
export const JANELA_DE_VIDA_MIN = 15

/** Ate quando atras procurar posicao. Alem disto, "nunca reportou" ja serve. */
const BUSCA_HORAS = 24

export interface ResultadoDaTransmissao {
  status: StatusDaTransmissao
  /** `null` quando nao deu para medir — nunca `false` por falta de dado. */
  transmitindo: boolean | null
  /** Frase pronta para a tela do tecnico, no celular, sem interpretacao. */
  mensagem: string
  medido_em: Date
  ultima_posicao_em: Date | null
  minutos_desde_a_posicao: number | null
  placa: string | null
  imei: string | null
  /** O id do aparelho NA PLATAFORMA (`vehicles.id_traccar`). */
  id_na_plataforma: string | null
  /**
   * "Transmitindo DE ONDE?" — a posicao reportada bate com o local onde o
   * tecnico prestou o servico?
   *
   * Vive separado de `status` de proposito: um aparelho pode estar falando
   * perfeitamente e ser o aparelho ERRADO, e nesse caso este arquivo diz
   * `transmitindo` e `local.status === 'divergente'` ao mesmo tempo. Juntar as
   * duas respostas num campo so perderia exatamente a unica pista que existe
   * para IMEI trocado na montagem. Ver `local-da-instalacao.ts`.
   */
  local: ResultadoDoLocal
}

function resultado(
  status: StatusDaTransmissao,
  transmitindo: boolean | null,
  mensagem: string,
  extra: Partial<ResultadoDaTransmissao> = {}
): ResultadoDaTransmissao {
  return {
    status,
    transmitindo,
    mensagem,
    medido_em: new Date(),
    ultima_posicao_em: null,
    minutos_desde_a_posicao: null,
    placa: null,
    imei: null,
    id_na_plataforma: null,
    // Sem posicao nao ha o que comparar, e este e o default de TODOS os
    // estados que param antes de existir posicao.
    local: localNaoMedido(),
    ...extra,
  }
}

/**
 * A posicao mais recente de uma resposta do Traccar.
 *
 * A API devolve um ARRAY, e nao a ultima: pedindo uma janela de 24h vem tudo
 * o que houver nela, e a ordem nao e contratual. Pegar `data[0]` funcionaria
 * hoje e mentiria no dia em que a plataforma mudasse a ordenacao — e mentiria
 * para MENOS, mostrando posicao velha como se fosse a atual.
 *
 * `deviceTime` e a hora do APARELHO, que e a que responde "quando ele falou".
 * `fixTime` e do GPS e `serverTime` e da chegada; os dois entram so como
 * reserva, porque ha protocolo que nao manda `deviceTime`.
 */
export function posicaoMaisRecente(
  lista: Array<Record<string, unknown>>
): { quando: Date; bruta: Record<string, unknown> } | null {
  let melhor: { quando: Date; bruta: Record<string, unknown> } | null = null

  for (const p of lista) {
    const carimbo = p.deviceTime ?? p.fixTime ?? p.serverTime
    if (!carimbo) continue
    const quando = new Date(utcIso8601(String(carimbo)))
    if (Number.isNaN(quando.getTime())) continue
    if (!melhor || quando > melhor.quando) melhor = { quando, bruta: p }
  }

  return melhor
}

/** Minutos inteiros entre duas datas, nunca negativo. */
export function minutosDesde(quando: Date, agora: Date): number {
  return Math.max(0, Math.floor((agora.getTime() - quando.getTime()) / 60_000))
}

/** "ha 3 min" / "ha 2 h 10 min" — o tecnico le isso de relance, no sol. */
export function idadeEmTexto(minutos: number): string {
  if (minutos < 1) return 'agora mesmo'
  if (minutos < 60) return `ha ${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return m === 0 ? `ha ${h} h` : `ha ${h} h ${m} min`
}

/**
 * Mede a transmissao do conjunto montado no veiculo desta ordem.
 *
 * Nao lanca por falha da plataforma: uma plataforma fora do ar e um RESULTADO
 * ('plataforma_indisponivel'), e nao um erro do nosso lado. Lancar faria a
 * tela mostrar "erro 500" a quem so queria saber se o aparelho fala.
 */
export async function medirTransmissao(
  ordem: { id: bigint; tenant_id: bigint; vehicle_id: bigint | null }
): Promise<ResultadoDaTransmissao> {
  if (!ordem.vehicle_id) {
    return resultado(
      TRANSMISSAO.SEM_VEICULO, null,
      'Esta ordem nao tem placa vinculada. Vincule o veiculo para poder conferir a transmissao.'
    )
  }

  const veiculo = await prisma.vehicles.findFirst({
    where: { id: ordem.vehicle_id, tenant_id: ordem.tenant_id },
    select: { placa: true, id_traccar: true },
  })
  if (!veiculo) {
    return resultado(TRANSMISSAO.SEM_VEICULO, null, 'Veiculo da ordem nao encontrado.')
  }
  const placa = veiculo.placa ?? null

  // A MONTAGEM VEM ANTES, e a ordem importa: sem conjunto montado nao existe
  // "o rastreador desta placa" para perguntar. Responder "nao transmite" aqui
  // mandaria o tecnico caçar defeito num aparelho que ele ainda nao instalou.
  //
  // Procura pelo VEICULO, e nao por `service_order_id`, embora a coluna
  // exista: a pergunta e "o que esta na placa agora", e uma manutencao que
  // trocou o aparelho deixa a montagem nova ligada a OUTRA ordem. E a mesma
  // pergunta que `faltaMontagem` faz para deixar concluir.
  const montagem = await prisma.device_assignments.findFirst({
    where: { tenant_id: ordem.tenant_id, vehicle_id: ordem.vehicle_id, status: 'ativo' },
    select: { device_id: true },
    orderBy: { id: 'desc' },
  })
  if (!montagem) {
    return resultado(
      TRANSMISSAO.SEM_MONTAGEM, null,
      'Monte o conjunto (rastreador + chip + placa) em Montar Veiculo antes de conferir a transmissao.',
      { placa }
    )
  }

  // Consulta separada porque `device_assignments` nao tem relacao Prisma com
  // `devices` — o schema guarda so o `device_id`.
  const aparelho = await prisma.devices.findFirst({
    where: { id: montagem.device_id, tenant_id: ordem.tenant_id },
    select: { imei: true },
  })
  const imei = aparelho?.imei ?? null

  const svc = await TraccarClientFactory.forTenant(Number(ordem.tenant_id))
  if (!svc) {
    return resultado(
      TRANSMISSAO.SEM_PLATAFORMA, null,
      'Esta empresa opera em modo manual: nao ha plataforma de rastreamento para consultar.',
      { placa, imei }
    )
  }

  if (veiculo.id_traccar === null) {
    return resultado(
      TRANSMISSAO.SEM_VINCULO, null,
      'A placa ainda nao tem par na plataforma de rastreamento. ' +
      'Cadastre o aparelho la, ou rode a sincronizacao de cadastros, e confira de novo.',
      { placa, imei }
    )
  }
  const idNaPlataforma = String(veiculo.id_traccar)

  const desde = utcIso8601(new Date(Date.now() - BUSCA_HORAS * 60 * 60 * 1000))
  const resposta = await svc.getPosition(idNaPlataforma, desde)

  if (!resposta.success || !Array.isArray(resposta.data)) {
    return resultado(
      TRANSMISSAO.INDISPONIVEL, null,
      `A plataforma de rastreamento nao respondeu (${resposta.error ?? `HTTP ${resposta.http_code}`}). ` +
      'Isto NAO quer dizer que o rastreador esta mudo — tente de novo em alguns minutos.',
      { placa, imei, id_na_plataforma: idNaPlataforma }
    )
  }

  const ultima = posicaoMaisRecente(resposta.data as Array<Record<string, unknown>>)
  if (!ultima) {
    return resultado(
      TRANSMISSAO.SEM_POSICAO, false,
      `O aparelho esta cadastrado na plataforma e nao reportou nenhuma posicao nas ultimas ${BUSCA_HORAS} h. ` +
      'Confira alimentacao, antena e o chip.',
      { placa, imei, id_na_plataforma: idNaPlataforma }
    )
  }

  const agora = new Date()
  const minutos = minutosDesde(ultima.quando, agora)
  const vivo = minutos <= JANELA_DE_VIDA_MIN

  // A segunda pergunta, e a que pega o erro que o verde nao pega: a posicao
  // chegou de perto do lugar onde o servico foi prestado? Roda tambem quando a
  // posicao e ANTIGA — aparelho da prateleira do escritorio costuma reportar
  // devagar, e o local dele e justamente a prova de que nao e este o aparelho.
  const local = await conferirLocalDaInstalacao(
    { id: ordem.id, tenant_id: ordem.tenant_id }, ultima.bruta
  )

  return resultado(
    vivo ? TRANSMISSAO.TRANSMITINDO : TRANSMISSAO.POSICAO_ANTIGA,
    vivo,
    (vivo
      ? `Transmitindo. Ultima posicao ${idadeEmTexto(minutos)}.`
      : `Ultima posicao ${idadeEmTexto(minutos)} — acima dos ${JANELA_DE_VIDA_MIN} min esperados. ` +
        'Pode ser aparelho em repouso; confira se ha sinal e alimentacao.')
    // A divergencia de LOCAL entra na frase principal, e nao so no campo
    // separado, porque e ela que transforma um verde em suspeita. Quem le so
    // `transmissao_detalhe` — o relatorio, a lista de OS, o app antigo —
    // precisa ver o aviso sem saber que existe um segundo campo.
    + (local.confere === false
      ? ` ATENCAO: reportou a ${distanciaEmTexto(local.distancia_m ?? NaN)} do local da instalacao — confira o IMEI montado.`
      : ''),
    {
      placa,
      imei,
      id_na_plataforma: idNaPlataforma,
      ultima_posicao_em: ultima.quando,
      minutos_desde_a_posicao: minutos,
      local,
    }
  )
}
