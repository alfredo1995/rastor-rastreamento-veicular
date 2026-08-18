import { Prisma } from '@prisma/client'
import { prisma, sql, join } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'

const FILLABLE = [
  'client_id', 'placa', 'marca', 'modelo', 'ano', 'ano_fabricacao', 'ano_modelo',
  'cor', 'municipio', 'uf', 'chassi', 'renavam', 'tipo', 'tipo_veiculo', 'combustivel',
] as const

const UPDATABLE = [...FILLABLE, 'status'] as const

function pickFields<K extends string>(input: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>
  for (const f of fields) {
    if (f in input) out[f] = input[f]
  }
  return out
}

function truncateYears(data: Record<string, unknown>): void {
  for (const f of ['ano', 'ano_fabricacao', 'ano_modelo']) {
    const v = data[f]
    if (typeof v === 'string' && v.length > 4) data[f] = v.slice(0, 4)
  }
}

export interface ListParams {
  tenantId: number
  page: number
  per_page: number
  search?: string
  status?: string
  client_id?: number
}

/**
 * Valor de `status` que nao e um status.
 *
 * Os demais filtros da tela perguntam em que situacao o veiculo esta; este
 * pergunta se o cadastro dele esta pronto. Viaja pelo mesmo parametro porque
 * do ponto de vista de quem usa e mais um botao na mesma fileira — e nao
 * colide com nada, ja que `vehicles.status` so guarda ativo, inativo, suspenso
 * e cancelado.
 */
export const STATUS_INCOMPLETO = 'incompleto'

/**
 * O que falta para o cadastro estar completo.
 *
 * A escolha dos cinco campos e o que separa um filtro util de um inutil. Estes
 * sao os que impedem de operar o veiculo: sem PLACA nao se identifica em campo,
 * sem CLIENTE nao se cobra, e sem MARCA, MODELO ou ANO nao se atende um chamado
 * nem se emite relatorio.
 *
 * Chassi e renavam ficaram DE FORA de proposito: a sincronizacao quase nunca os
 * traz, entao exigi-los marcaria os 401 veiculos como incompletos e o filtro
 * nao apontaria nada.
 *
 * Vazio conta como ausente junto com nulo: importacao antiga gravou string
 * vazia em vez de deixar em branco, e um cadastro com `marca = ''` esta tao
 * incompleto quanto um com `marca IS NULL`.
 */
function cadastroIncompleto() {
  return sql`(
       v.placa     IS NULL OR v.placa  = ''
    OR v.client_id IS NULL
    OR v.marca     IS NULL OR v.marca  = ''
    OR v.modelo    IS NULL OR v.modelo = ''
    OR v.ano       IS NULL OR v.ano    = ''
  )`
}

export async function list(p: ListParams) {
  // As condicoes sao montadas UMA vez e servem a contagem e as linhas. Antes a
  // contagem usava `prisma.vehicles.count` com um `where` de Prisma e as linhas
  // usavam SQL cru com outro: dois lugares para manter iguais, e o primeiro
  // filtro que existisse so num deles faria o total da paginacao discordar do
  // que a lista mostra.
  const cond = [sql`v.tenant_id = ${BigInt(p.tenantId)}`]

  if (p.search) {
    const t = `%${p.search}%`
    // `nome_plataforma` entra na busca porque, para os 91 veiculos sem placa,
    // e o unico nome que eles tem: "ID 019808301380" nao esta em outra coluna.
    cond.push(sql`(v.placa LIKE ${t} OR v.modelo LIKE ${t} OR v.marca LIKE ${t} OR v.nome_plataforma LIKE ${t})`)
  }
  if (p.status === STATUS_INCOMPLETO) cond.push(cadastroIncompleto())
  else if (p.status) cond.push(sql`v.status = ${p.status}`)
  if (p.client_id) cond.push(sql`v.client_id = ${BigInt(p.client_id)}`)

  const filtro = join(cond, ' AND ')

  const [totalRows, rows, counts] = await Promise.all([
    prisma.$queryRaw<Array<{ total: bigint | number }>>`
      SELECT COUNT(*) AS total FROM vehicles v WHERE ${filtro}
    `,
    prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT v.*, c.nome AS client_nome, c.cpf_cnpj AS client_cpf_cnpj
      FROM vehicles v
      LEFT JOIN clients c ON c.id = v.client_id
      WHERE ${filtro}
      -- Veiculo sem placa por ultimo. No MySQL o NULL vem na FRENTE no ASC, e
      -- com 91 maquinas agricolas sem placa as primeiras paginas vinham
      -- inteiras sem placa — o painel passava a impressao de que nenhum
      -- veiculo tinha uma.
      --
      -- A coluna sem_placa e GERADA pelo banco (0 ou 1, ver
      -- prisma/sql/2026-08-17-vehicles-ordem-sem-filesort.sql). Aqui era
      -- (v.placa IS NULL) escrito na consulta, e expressao nenhum indice
      -- atende: o banco lia a faixa inteira do tenant e ordenava na memoria a
      -- cada listagem. Medido numa copia de 100 mil linhas, a primeira pagina
      -- caiu de 185ms para 8ms, e o plano saiu de "Using filesort" para so
      -- "Using where".
      --
      -- Tambem uniformiza os dois bancos: PostgreSQL poe NULL por ultimo no
      -- ASC e MySQL na frente, entao a expressao dava ordem diferente em cada
      -- um. Com 0/1 os dois concordam.
      ORDER BY v.sem_placa ASC, v.placa ASC
      LIMIT ${p.per_page} OFFSET ${(p.page - 1) * p.per_page}
    `,
    statusCounts(prisma, 'vehicles', p.tenantId, ['ativo', 'inativo', 'cancelado']),
  ])
  // COUNT devolve BIGINT, que no driver do MySQL chega como BigInt e no do
  // PostgreSQL como string. `Number` normaliza os dois; a contagem de veiculos
  // de um tenant nao chega perto do limite do inteiro seguro.
  const total = Number(totalRows[0]?.total ?? 0)
  return { items: rows, total, counts }
}

export async function findOrFail(id: number, tenantId: number) {
  const v = await prisma.vehicles.findFirst({
    where: { id: BigInt(id), tenant_id: BigInt(tenantId) },
  })
  if (!v) throw errors.notFound('Veiculo nao encontrado.')
  return v
}

export async function show(id: number, tenantId: number) {
  const vehicle = await findOrFail(id, tenantId)

  let client = null
  if (vehicle.client_id) {
    client = await prisma.clients.findFirst({
      where: { id: vehicle.client_id, tenant_id: BigInt(tenantId) },
      select: { id: true, nome: true, cpf_cnpj: true, telefone: true },
    })
  }

  const device_assignments = await prisma.$queryRaw`
    SELECT da.*, d.imei, d.modelo AS device_modelo
    FROM device_assignments da
    LEFT JOIN devices d ON d.id = da.device_id
    WHERE da.vehicle_id = ${BigInt(id)} AND da.tenant_id = ${BigInt(tenantId)}
    ORDER BY da.created_at DESC
  `
  return { ...vehicle, client, device_assignments }
}

export async function create(input: Record<string, unknown>, tenantId: number) {
  // Verificar limite do plano
  const tenant = await prisma.tenants.findUnique({
    where: { id: BigInt(tenantId) },
    include: { platform_plan: { select: { max_veiculos: true, nome: true } } },
  })
  if (tenant?.platform_plan) {
    const ativos = await prisma.vehicles.count({
      where: { tenant_id: BigInt(tenantId), status: { not: 'cancelado' } },
    })
    if (ativos >= tenant.platform_plan.max_veiculos) {
      throw errors.unprocessable(
        `Limite de veiculos atingido. Seu plano (${tenant.platform_plan.nome}) permite ate ${tenant.platform_plan.max_veiculos} veiculos. Voce ja tem ${ativos} cadastrados. Entre em contato com o suporte para fazer upgrade.`
      )
    }
  }

  const data = pickFields(input, FILLABLE)
  truncateYears(data)
  if (!data.ano && data.ano_fabricacao) data.ano = data.ano_fabricacao
  if (data.client_id && typeof data.client_id === 'number') data.client_id = BigInt(data.client_id)
  else if (!data.client_id) delete data.client_id

  return prisma.vehicles.create({
    data: {
      tenant_id: BigInt(tenantId),
      status: 'ativo',
      ...data,
      placa: data.placa as string,
      created_at: new Date(),
      updated_at: new Date(),
    } as Prisma.vehiclesUncheckedCreateInput,
  })
}

export async function update(id: number, tenantId: number, input: Record<string, unknown>) {
  await findOrFail(id, tenantId)
  const data = pickFields(input, UPDATABLE)
  truncateYears(data)
  if (data.client_id && typeof data.client_id === 'number') data.client_id = BigInt(data.client_id)
  else if (!data.client_id && 'client_id' in data) delete data.client_id

  return prisma.vehicles.update({
    where: { id: BigInt(id) },
    data: { ...data, updated_at: new Date() } as Prisma.vehiclesUncheckedUpdateInput,
  })
}

export type DestroyAction = 'inativar' | 'excluir' | 'excluir_api'

export async function destroy(id: number, tenantId: number, action: DestroyAction): Promise<string> {
  const vehicle = await findOrFail(id, tenantId)

  switch (action) {
    case 'inativar':
      await prisma.vehicles.update({
        where: { id: BigInt(id) },
        data: { status: 'inativo', updated_at: new Date() },
      })
      return 'Veiculo inativado com sucesso.'

    case 'excluir':
      await prisma.$transaction([
        prisma.device_assignments.deleteMany({ where: { vehicle_id: BigInt(id), tenant_id: BigInt(tenantId) } }),
        prisma.vehicles.delete({ where: { id: BigInt(id) } }),
      ])
      return 'Veiculo excluido do banco com sucesso.'

    case 'excluir_api': {
      await prisma.$transaction([
        prisma.device_assignments.deleteMany({ where: { vehicle_id: BigInt(id), tenant_id: BigInt(tenantId) } }),
        prisma.vehicles.delete({ where: { id: BigInt(id) } }),
      ])
      // TODO Lote 6 (tracking): chamar TraccarClientFactory para deletar
      // o vehicle.id_traccar do Traccar/TrackMax. Por ora apenas removido localmente.
      const sufixo = vehicle.id_traccar
        ? ' (remocao da plataforma Traccar pendente Lote 6)'
        : ' (sem id_traccar, nao removido da plataforma)'
      return 'Veiculo excluido do banco e plataforma.' + sufixo
    }
  }
}

