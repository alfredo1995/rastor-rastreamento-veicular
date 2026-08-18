import type { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'

const FILLABLE = [
  'imei', 'identificador', 'device_model_id', 'modelo', 'fabricante',
  'tecnologia', 'comodato', 'fornecedor', 'data_compra', 'valor',
  'com_chip', 'contingencia', 'lote', 'observacoes',
  // Bloco tecnico que a sincronizacao traz da plataforma. Editavel aqui
  // porque a instalacao feita fora da plataforma tambem precisa registrar
  // tecnico, local e data.
  'tecnico', 'local_instalacao', 'data_instalacao', 'info_instalacao',
  'central', 'contato_central', 'acionar_pr', 'info_complementar',
  'consumo_km_l',
] as const

const UPDATABLE = [...FILLABLE, 'status'] as const

function pickFields<K extends string>(input: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>
  for (const f of fields) {
    if (f in input) out[f] = input[f]
  }
  return out
}

function toBool01(v: unknown): number {
  if (v == null || v === '' || v === '0' || v === 'nao' || v === false) return 0
  return 1
}

function coerceTypes(data: Record<string, unknown>): void {
  if ('comodato' in data) data.comodato = toBool01(data.comodato)
  if ('com_chip' in data) data.com_chip = toBool01(data.com_chip)
  if (data.device_model_id && typeof data.device_model_id === 'number') {
    data.device_model_id = BigInt(data.device_model_id)
  }
  if (data.data_compra && typeof data.data_compra === 'string') {
    data.data_compra = new Date(data.data_compra)
  }
  if (data.data_instalacao && typeof data.data_instalacao === 'string') {
    data.data_instalacao = new Date(data.data_instalacao)
  }
  // Campo de data limpo no formulario chega como string vazia, que o Prisma
  // recusa para coluna DATE.
  if (data.data_compra === '') data.data_compra = null
  if (data.data_instalacao === '') data.data_instalacao = null
  if (data.consumo_km_l === '') data.consumo_km_l = null
}

// -------------------- FILTRO POR FABRICANTE E MODELO --------------------
//
// `fabricante` e `modelo` sao texto livre: vieram da importacao da plataforma
// e da digitacao de quem cadastra. O mesmo aparelho aparece como TRACKMAX,
// TRACK MAX e TRACKMAX 4G; o mesmo fabricante, como TRACKMAX e TRACK MAX.
//
// Uma lista de valores distintos crus daria um filtro que MENTE: escolher
// "TRACKMAX" devolveria 336 dos 372 aparelhos que sao TrackMax, escondendo 36
// sem avisar — e filtro que esconde parte do que deveria mostrar e pior do que
// filtro nenhum, porque parece uma resposta.
//
// Entao agrupa-se o que so difere em maiuscula, acento, espaco e pontuacao:
// TRACKMAX e TRACK MAX viram um grupo so, e filtrar por ele traz os dois.
// Erro de LETRA (TRACMAX, TRACK MAZ) continua grupo separado, de proposito:
// adivinhar que sao a mesma coisa e chute, e chute silencioso aqui esconde
// registro do mesmo jeito. Eles aparecem na lista com sua contagem, o que
// torna o cadastro errado visivel para quem pode corrigi-lo.
//
// A normalizacao vive em JS, e nao em SQL, porque a mesma consulta roda em
// MariaDB e em PostgreSQL — ver a nota em core/status-counts.ts.

/** Campos de texto livre que ganham filtro por valor. */
export type CampoFacetado = 'fabricante' | 'modelo'

export interface Grupo {
  /** Identificador estavel do grupo, usado como valor do filtro. */
  chave: string
  /** Como o grupo se apresenta: a grafia mais usada entre suas variantes. */
  rotulo: string
  total: number
  /** Toda grafia crua que cai neste grupo. */
  variantes: string[]
  /** Ha registro com o campo nulo neste grupo. */
  temNulo: boolean
}

/**
 * Reduz uma grafia ao seu grupo: sem acento, sem caixa, sem espaco nem
 * pontuacao. "Track Max" e "TRACKMAX" chegam ao mesmo lugar; "TRACMAX", nao.
 */
export function chaveDoGrupo(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

/** Valor do filtro para os registros sem o campo preenchido. */
export const GRUPO_VAZIO = '__vazio__'
const ROTULO_VAZIO = '(nao informado)'

/** Uma linha do `GROUP BY`: o valor cru e quantos registros tem aquele valor. */
export interface LinhaContada {
  valor: string | null
  total: number
}

/**
 * Junta as grafias em grupos. Separado da consulta por ser a parte que pode
 * errar em silencio — contar a mais, contar a menos, escolher o rotulo errado
 * — e a unica testavel sem banco.
 */
export function agruparLinhas(linhas: LinhaContada[]): Grupo[] {
  type EmMontagem = Grupo & { maiorVariante: number }
  const porChave = new Map<string, EmMontagem>()

  for (const { valor: cru, total } of linhas) {
    const bruta = chaveDoGrupo(cru)
    const chave = bruta === '' ? GRUPO_VAZIO : bruta

    let grupo = porChave.get(chave)
    if (!grupo) {
      grupo = {
        chave,
        rotulo: chave === GRUPO_VAZIO ? ROTULO_VAZIO : String(cru ?? ''),
        total: 0,
        variantes: [],
        temNulo: false,
        maiorVariante: -1,
      }
      porChave.set(chave, grupo)
    }

    grupo.total += total
    if (cru == null) grupo.temNulo = true
    else grupo.variantes.push(cru)

    // O rotulo e a grafia mais frequente: quem le a lista ve TRACKMAX (336
    // registros), nao TRCACKMAX (1), embora as duas caiam no mesmo grupo.
    if (chave !== GRUPO_VAZIO && cru != null && total > grupo.maiorVariante) {
      grupo.maiorVariante = total
      grupo.rotulo = cru
    }
  }

  return [...porChave.values()]
    .map(({ maiorVariante: _descartado, ...grupo }) => grupo)
    // Maior primeiro: o filtro util fica no topo, e a cauda de erros de
    // digitacao no fim, onde denuncia o cadastro a arrumar.
    .sort((a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
}

/**
 * Os grupos existentes num recorte, com quantos registros cada um tem.
 * Uma consulta agregada — o custo nao acompanha o tamanho da tabela.
 */
async function agrupar(campo: CampoFacetado, where: Prisma.devicesWhereInput): Promise<Grupo[]> {
  const linhas = await prisma.devices.groupBy({
    by: [campo],
    where,
    _count: { _all: true },
  })

  return agruparLinhas(
    linhas.map((linha) => ({
      valor: (linha as Record<string, unknown>)[campo] as string | null,
      total: Number((linha._count as { _all: number } | undefined)?._all ?? 0),
    }))
  )
}

/** Nenhum registro casa com isto. Usado quando o grupo pedido nao existe. */
const NADA: Prisma.devicesWhereInput = { id: BigInt(-1) }

/**
 * Condicao para "este campo pertence a este grupo". Precisa listar as
 * variantes: no banco elas continuam sendo textos diferentes.
 */
async function condicaoDoGrupo(
  campo: CampoFacetado,
  tenantId: number,
  chave: string
): Promise<Prisma.devicesWhereInput> {
  const grupos = await agrupar(campo, { tenant_id: BigInt(tenantId) })
  const grupo = grupos.find((g) => g.chave === chave)
  // Grupo inexistente (link antigo, cadastro corrigido depois) nao pode virar
  // filtro ignorado: sem condicao alguma a lista viria inteira, como se nada
  // estivesse filtrado. Vem vazia, que e a resposta honesta.
  if (!grupo) return NADA

  const alternativas: Prisma.devicesWhereInput[] = []
  if (grupo.variantes.length) {
    alternativas.push({ [campo]: { in: grupo.variantes } } as Prisma.devicesWhereInput)
  }
  if (grupo.temNulo) {
    alternativas.push({ [campo]: null } as Prisma.devicesWhereInput)
  }
  return alternativas.length ? { OR: alternativas } : NADA
}

export interface FiltrosDeBusca {
  tenantId: number
  search?: string
  status?: string
  fabricante?: string
  modelo?: string
}

/**
 * O `where` da listagem. Os filtros entram num `AND` em vez de virarem chaves
 * soltas do objeto porque busca e grupo usam `OR` cada um — postos lado a
 * lado, o segundo apagaria o primeiro.
 *
 * `ignorar` serve as contagens dos seletores, que precisam do recorte SEM o
 * proprio filtro.
 */
async function montarWhere(
  p: FiltrosDeBusca,
  ignorar?: CampoFacetado
): Promise<Prisma.devicesWhereInput> {
  const where: Prisma.devicesWhereInput = { tenant_id: BigInt(p.tenantId) }
  const condicoes: Prisma.devicesWhereInput[] = []

  if (p.search) {
    condicoes.push({
      OR: [
        { imei: { contains: p.search } },
        { identificador: { contains: p.search } },
        { modelo: { contains: p.search } },
        { fabricante: { contains: p.search } },
        { fornecedor: { contains: p.search } },
        { tecnologia: { contains: p.search } },
        { tecnico: { contains: p.search } },
        { local_instalacao: { contains: p.search } },
      ],
    })
  }
  if (p.status) where.status = p.status

  for (const campo of ['fabricante', 'modelo'] as const) {
    const chave = p[campo]
    if (!chave || campo === ignorar) continue
    condicoes.push(await condicaoDoGrupo(campo, p.tenantId, chave))
  }

  if (condicoes.length) where.AND = condicoes
  return where
}

/**
 * As opcoes dos dois seletores, ja contadas dentro do recorte atual.
 *
 * Cada lista ignora o proprio filtro e respeita os demais — e o que evita o
 * beco sem saida: com um fabricante escolhido, a lista de fabricantes continua
 * inteira (da para trocar), enquanto a de modelos mostra so os daquele
 * fabricante, com o numero que a listagem vai de fato devolver.
 */
export async function facets(p: FiltrosDeBusca) {
  const [fabricantes, modelos] = await Promise.all([
    montarWhere(p, 'fabricante').then((w) => agrupar('fabricante', w)),
    montarWhere(p, 'modelo').then((w) => agrupar('modelo', w)),
  ])
  return { fabricantes, modelos }
}

export interface ListParams extends FiltrosDeBusca {
  page: number
  per_page: number
}

export async function list(p: ListParams) {
  const where = await montarWhere(p)

  const [total, items, counts] = await Promise.all([
    prisma.devices.count({ where }),
    prisma.devices.findMany({
      where,
      orderBy: { created_at: 'desc' },
      skip: (p.page - 1) * p.per_page,
      take: p.per_page,
    }),
    statusCounts(prisma, 'devices', p.tenantId, ['estoque', 'instalado', 'manutencao', 'cancelado']),
  ])
  return { items, total, counts }
}

export async function findOrFail(id: number, tenantId: number) {
  const d = await prisma.devices.findFirst({
    where: { id: BigInt(id), tenant_id: BigInt(tenantId) },
  })
  if (!d) throw errors.notFound('Dispositivo nao encontrado.')
  return d
}

export async function show(id: number, tenantId: number) {
  const device = await findOrFail(id, tenantId)
  const assignments = await prisma.$queryRaw`
    SELECT da.*, v.placa, v.modelo AS veiculo_modelo, c.nome AS client_nome
    FROM device_assignments da
    LEFT JOIN vehicles v ON v.id = da.vehicle_id
    LEFT JOIN clients c ON c.id = v.client_id
    WHERE da.device_id = ${BigInt(id)} AND da.tenant_id = ${BigInt(tenantId)}
    ORDER BY da.created_at DESC
  `
  return { ...device, assignments }
}

export async function create(input: Record<string, unknown>, tenantId: number) {
  const data = pickFields(input, FILLABLE)
  coerceTypes(data)

  return prisma.devices.create({
    data: {
      tenant_id: BigInt(tenantId),
      status: 'estoque',
      ...data,
      imei: data.imei as string,
      comodato: ('comodato' in data ? (data.comodato as number) : 0),
      com_chip: ('com_chip' in data ? (data.com_chip as number) : 0),
      created_at: new Date(),
      updated_at: new Date(),
    } as Prisma.devicesUncheckedCreateInput,
  })
}

export async function update(id: number, tenantId: number, input: Record<string, unknown>) {
  await findOrFail(id, tenantId)
  const data = pickFields(input, UPDATABLE)
  coerceTypes(data)
  return prisma.devices.update({
    where: { id: BigInt(id) },
    data: { ...data, updated_at: new Date() } as Prisma.devicesUncheckedUpdateInput,
  })
}

export async function softDelete(id: number, tenantId: number) {
  await findOrFail(id, tenantId)
  await prisma.devices.update({
    where: { id: BigInt(id) },
    data: { status: 'cancelado', updated_at: new Date() },
  })
}

export interface AssignInput {
  vehicle_id: number
  chip_id?: number | null
  data_instalacao: string
}

export async function assign(deviceId: number, tenantId: number, input: AssignInput) {
  await findOrFail(deviceId, tenantId)

  // Valida vehicle existe no tenant
  const vehicle = await prisma.vehicles.findFirst({
    where: { id: BigInt(input.vehicle_id), tenant_id: BigInt(tenantId) },
  })
  if (!vehicle) throw errors.unprocessable('Veiculo nao encontrado.')

  return prisma.$transaction(async (tx) => {
    // Desativa assignment ativo anterior deste device
    await tx.device_assignments.updateMany({
      where: { device_id: BigInt(deviceId), tenant_id: BigInt(tenantId), status: 'ativo' },
      data: { status: 'removido', data_remocao: new Date(), updated_at: new Date() },
    })

    const assignment = await tx.device_assignments.create({
      data: {
        tenant_id: BigInt(tenantId),
        device_id: BigInt(deviceId),
        vehicle_id: BigInt(input.vehicle_id),
        chip_id: input.chip_id ? BigInt(input.chip_id) : null,
        data_instalacao: new Date(input.data_instalacao),
        status: 'ativo',
        created_at: new Date(),
        updated_at: new Date(),
      },
    })

    await tx.devices.update({
      where: { id: BigInt(deviceId) },
      data: { status: 'instalado', updated_at: new Date() },
    })

    return assignment
  })
}
