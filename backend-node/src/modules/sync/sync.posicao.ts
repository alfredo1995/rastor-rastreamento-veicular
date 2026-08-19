/**
 * Gravacao das posicoes vindas da plataforma.
 *
 * ─── Por que saiu da rota ─────────────────────────────────────────────
 * Estava dentro de `POST /sync/execute`, junto com clientes, geocercas,
 * modelos e rastreadores. Fazia sentido enquanto a sincronizacao inteira era
 * um clique de admin, de vez em quando.
 *
 * So que posicao nao e como o resto. Cliente e geocerca mudam quando alguem
 * cadastra; posicao muda o tempo todo, e mapa com dado velho nao e um mapa
 * incompleto — e um mapa errado, que mostra o veiculo onde ele nao esta.
 * Por isso ela vira um job proprio, de intervalo curto, e as outras
 * continuam no clique.
 *
 * ─── Por que a gravacao foi reescrita ─────────────────────────────────
 * A versao antiga, para CADA posicao, fazia uma busca do veiculo e uma busca
 * da posicao anterior, e so entao gravava. Com 400 veiculos sao cerca de 1200
 * idas ao banco, tudo dentro de uma transacao com timeout de dois minutos.
 * Uma vez por dia isso passa. A cada dois minutos, seria o banco carregando
 * posicao em vez de atender o painel.
 *
 * Aqui sao duas consultas fixas — o mapa de veiculos e nada mais — seguidas
 * de um INSERT com "inserir ou atualizar" em blocos. O numero de idas ao
 * banco deixa de crescer com a frota.
 *
 * A gravacao em bloco depende do indice unico em (tenant_id, vehicle_id),
 * que a migracao 2026-08-19 criou. Ele e tambem o que impede duas rodadas
 * simultaneas de duplicarem o veiculo no mapa.
 */

import { prisma } from '../../config/database.js'
import { utcIso8601 } from '../../services/http-client.js'
import { ident, placeholder, placeholderDeTempo, inserirOuAtualizar, paraTimestamp } from '../../config/dialeto.js'

/** Quantas posicoes por INSERT. */
const BLOCO = 200

export interface ResultadoDasPosicoes {
  /** Quantas a plataforma mandou. */
  recebidas: number
  /** Quantas foram gravadas. */
  gravadas: number
  /** Vieram da plataforma mas nao existe veiculo nosso apontando para elas. */
  sem_veiculo: number
}

interface LinhaPronta {
  vehicleId: bigint
  lat: number
  lng: number
  velocidade: number
  curso: number | null
  endereco: string | null
  dataHora: Date
}

/**
 * Traduz uma posicao da plataforma, ou devolve null quando ela nao aponta
 * para veiculo nenhum nosso — o caso normal de um aparelho que existe la e
 * ainda nao foi sincronizado aqui.
 */
function prepararLinha(p: Record<string, unknown>, veiculos: Map<string, bigint>): LinhaPronta | null {
  const idExterno = p.deviceId
  if (idExterno === null || idExterno === undefined) return null
  const vehicleId = veiculos.get(String(idExterno))
  if (!vehicleId) return null

  return {
    vehicleId,
    lat: Number(p.latitude ?? 0),
    lng: Number(p.longitude ?? 0),
    // A plataforma manda no, o painel mostra km/h.
    velocidade: p.speed != null ? Math.round(Number(p.speed) * 1.852) : 0,
    curso: p.course != null ? Number(p.course) : null,
    endereco: p.address ? String(p.address).slice(0, 255) : null,
    // `deviceTime` e a hora do APARELHO, nao a da chegada. E a que responde
    // "quando o veiculo estava ali".
    dataHora: p.deviceTime ? new Date(utcIso8601(String(p.deviceTime))) : new Date(),
  }
}

/** Mapa id_traccar -> vehicle_id, numa consulta so. */
async function mapaDeVeiculos(tenantId: bigint): Promise<Map<string, bigint>> {
  const linhas = await prisma.vehicles.findMany({
    where: { tenant_id: tenantId, id_traccar: { not: null } },
    select: { id: true, id_traccar: true },
  })
  const mapa = new Map<string, bigint>()
  for (const v of linhas) if (v.id_traccar !== null) mapa.set(String(v.id_traccar), v.id)
  return mapa
}

/**
 * Grava um bloco. "Inserir ou atualizar" deixa o banco decidir entre
 * inserir e atualizar — sem o "procura antes" que nao resiste a duas rodadas
 * ao mesmo tempo.
 *
 * `created_at` nao aparece na parte do UPDATE de proposito: e quando o
 * veiculo apareceu no mapa pela primeira vez, e nao deve mudar a cada
 * atualizacao de posicao.
 */
async function gravarBloco(tenantId: bigint, linhas: LinhaPronta[]): Promise<void> {
  if (linhas.length === 0) return
  const agora = new Date()

  const COLUNAS = [
    'tenant_id', 'vehicle_id', 'latitude', 'longitude', 'velocidade',
    'curso', 'endereco', 'data_hora', 'created_at', 'updated_at',
  ]
  // `created_at` fica de fora da atualizacao: e quando o veiculo apareceu no
  // mapa pela primeira vez, e nao muda a cada posicao nova.
  const ATUALIZAVEIS = COLUNAS.filter((c) => c !== 'tenant_id' && c !== 'vehicle_id' && c !== 'created_at')

  const parametros: unknown[] = []
  const tuplas: string[] = []
  for (const l of linhas) {
    // No PostgreSQL a numeracao dos parametros e continua na consulta inteira,
    // entao cada tupla comeca de onde a anterior parou. As tres ultimas
    // colunas sao de tempo e precisam do cast — ver placeholderDeTempo.
    const base = parametros.length + 1
    tuplas.push('(' + COLUNAS.map((c, i) =>
      c.endsWith('_at') || c === 'data_hora' ? placeholderDeTempo(base + i) : placeholder(base + i)
    ).join(', ') + ')')
    parametros.push(tenantId, l.vehicleId, l.lat, l.lng, l.velocidade, l.curso, l.endereco,
      paraTimestamp(l.dataHora), paraTimestamp(agora), paraTimestamp(agora))
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO ${ident('last_positions')}
       (${COLUNAS.map(ident).join(', ')})
     VALUES ${tuplas.join(', ')}
     ${inserirOuAtualizar(ATUALIZAVEIS, ['tenant_id', 'vehicle_id'])}`,
    ...(parametros as never[])
  )
}

/** Grava as posicoes de uma empresa. */
export async function gravarPosicoes(
  brutas: Array<Record<string, unknown>>,
  tenantId: bigint
): Promise<ResultadoDasPosicoes> {
  const veiculos = await mapaDeVeiculos(tenantId)

  const prontas: LinhaPronta[] = []
  let semVeiculo = 0
  for (const p of brutas) {
    const linha = prepararLinha(p, veiculos)
    if (linha) prontas.push(linha)
    else semVeiculo++
  }

  // Uma posicao por veiculo antes de gravar.
  //
  // No PostgreSQL, `ON CONFLICT DO UPDATE` NAO aceita atingir a mesma linha
  // duas vezes no mesmo comando: o INSERT inteiro falha. O MariaDB tolera e
  // aplica a ultima. Como a plataforma pode devolver mais de uma posicao do
  // mesmo aparelho numa leva, a leva inteira seria perdida — e so no
  // PostgreSQL, o que faria o defeito aparecer depois do corte de banco.
  //
  // Ficar com a ULTIMA de cada veiculo tambem e o que a tabela quer dizer:
  // ela guarda a ultima posicao conhecida, nao um historico.
  const porVeiculo = new Map<bigint, LinhaPronta>()
  for (const l of prontas) porVeiculo.set(l.vehicleId, l)
  const unicas = [...porVeiculo.values()]

  for (let i = 0; i < unicas.length; i += BLOCO) {
    // Sequencial: blocos concorrentes disputariam as mesmas linhas e o ganho
    // nao existe — sao duas ou tres idas ao banco no total.
    // eslint-disable-next-line no-await-in-loop
    await gravarBloco(tenantId, unicas.slice(i, i + BLOCO))
  }

  return { recebidas: brutas.length, gravadas: prontas.length, sem_veiculo: semVeiculo }
}
