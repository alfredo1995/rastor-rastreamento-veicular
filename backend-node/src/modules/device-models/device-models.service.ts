import { Prisma } from '@prisma/client'
import { prisma, sql, join } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'

const ALLOWED_TIPOS = new Set(['veiculo', 'pessoal', 'carga'])
const ALLOWED_STATUS = new Set(['ativo', 'inativo'])
const ALLOWED_TECH = new Set(['4g', '2g', 'satelital', 'tag'])

const TECH_FILTER_SQL: Record<string, Prisma.Sql> = {
  '4g':        sql`UPPER(dm.modelo) LIKE '%4G%'`,
  '2g':        sql`UPPER(dm.modelo) LIKE '%2G%'`,
  satelital:   sql`UPPER(dm.modelo) LIKE '%SAT%' OR UPPER(dm.nome) LIKE '%SATELITAL%'`,
  tag:         sql`UPPER(dm.nome) LIKE 'TAG%' OR UPPER(dm.modelo) LIKE '%BLE%'`,
}

export async function list(
  tenantId: number,
  q?: { tipo?: string; status?: string; tech?: string }
): Promise<{
  items: unknown[]
  counts: Record<string, number>
  typeCounts: Record<string, number>
  techCounts: Record<string, number>
}> {
  const tipo = q?.tipo && ALLOWED_TIPOS.has(q.tipo) ? q.tipo : null
  const status = q?.status && ALLOWED_STATUS.has(q.status) ? q.status : null
  const tech = q?.tech && ALLOWED_TECH.has(q.tech) ? q.tech : null

  const where: Prisma.Sql[] = [
    sql`(dm.tenant_id = ${BigInt(tenantId)} OR dm.tenant_id IS NULL)`,
  ]
  if (tipo) where.push(sql`dm.tipo = ${tipo}`)
  if (status) where.push(sql`dm.status = ${status}`)
  if (tech && TECH_FILTER_SQL[tech]) where.push(sql`(${TECH_FILTER_SQL[tech]})`)
  const whereSql = join(where, ' AND ')

  // techCounts: scope sempre tenant + globais (sem filtro extra), para o user ver
  // a distribuicao mesmo enquanto filtra. Compatível com clients/vehicles/etc.
  const techCountsRaw = prisma.$queryRaw<Array<{ k: string; t: bigint | number }>>(sql`
    SELECT 'todos' AS k, COUNT(*) AS t
      FROM device_models dm
      WHERE (dm.tenant_id = ${BigInt(tenantId)} OR dm.tenant_id IS NULL)
    UNION ALL
    SELECT '4g' AS k, COUNT(*) AS t
      FROM device_models dm
      WHERE (dm.tenant_id = ${BigInt(tenantId)} OR dm.tenant_id IS NULL)
        AND UPPER(dm.modelo) LIKE '%4G%'
    UNION ALL
    SELECT '2g' AS k, COUNT(*) AS t
      FROM device_models dm
      WHERE (dm.tenant_id = ${BigInt(tenantId)} OR dm.tenant_id IS NULL)
        AND UPPER(dm.modelo) LIKE '%2G%'
    UNION ALL
    SELECT 'satelital' AS k, COUNT(*) AS t
      FROM device_models dm
      WHERE (dm.tenant_id = ${BigInt(tenantId)} OR dm.tenant_id IS NULL)
        AND (UPPER(dm.modelo) LIKE '%SAT%' OR UPPER(dm.nome) LIKE '%SATELITAL%')
    UNION ALL
    SELECT 'tag' AS k, COUNT(*) AS t
      FROM device_models dm
      WHERE (dm.tenant_id = ${BigInt(tenantId)} OR dm.tenant_id IS NULL)
        AND (UPPER(dm.nome) LIKE 'TAG%' OR UPPER(dm.modelo) LIKE '%BLE%')
  `)

  const [items, counts, typeCounts, techRows] = await Promise.all([
    prisma.$queryRaw<unknown[]>(sql`
      SELECT dm.*,
             (SELECT COUNT(*) FROM devices d WHERE d.device_model_id = dm.id AND d.tenant_id = ${BigInt(tenantId)}) AS devices_count
      FROM device_models dm
      WHERE ${whereSql}
      ORDER BY dm.nome ASC
    `),
    statusCounts(prisma, 'device_models', tenantId, ['ativo', 'inativo']),
    statusCounts(prisma, 'device_models', tenantId, ['veiculo', 'pessoal', 'carga'], 'tipo'),
    techCountsRaw,
  ])

  const techCounts: Record<string, number> = { todos: 0, '4g': 0, '2g': 0, satelital: 0, tag: 0 }
  for (const r of techRows) techCounts[r.k] = Number(r.t)

  return { items, counts, typeCounts, techCounts }
}

export async function findOrFail(id: number) {
  const m = await prisma.device_models.findUnique({ where: { id: BigInt(id) } })
  if (!m) throw errors.notFound('Modelo nao encontrado.')
  return m
}

export interface CreateInput {
  nome: string
  fabricante?: string | null
  modelo?: string | null
  tipo?: string | null
  protocolo?: string | null
  com_bateria?: number | string | boolean | null
  vida_util_anos?: number | string | null
  alimentacao?: string | null
  caracteristicas?: string | null
  portas?: string | null
  observacao?: string | null
  status?: string | null
}

function toTinyInt(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'boolean') return v ? 1 : 0
  const n = Number(v)
  return Number.isFinite(n) ? (n ? 1 : 0) : null
}

function toIntOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : null
}

export async function create(input: CreateInput, tenantId: number) {
  return prisma.device_models.create({
    data: {
      tenant_id: BigInt(tenantId),
      nome: input.nome,
      fabricante: input.fabricante ?? null,
      modelo: input.modelo ?? null,
      tipo: input.tipo ?? null,
      protocolo: input.protocolo ?? null,
      com_bateria: toTinyInt(input.com_bateria) ?? 1,
      vida_util_anos: toIntOrNull(input.vida_util_anos),
      alimentacao: input.alimentacao ?? null,
      caracteristicas: input.caracteristicas ?? null,
      portas: input.portas ?? null,
      observacao: input.observacao ?? null,
      status: input.status ?? 'ativo',
      created_at: new Date(),
      updated_at: new Date(),
    },
  })
}

export async function update(id: number, input: Partial<CreateInput>) {
  await findOrFail(id)
  const data: Record<string, unknown> = { updated_at: new Date() }
  for (const f of ['nome', 'fabricante', 'modelo', 'tipo', 'protocolo', 'alimentacao', 'caracteristicas', 'portas', 'observacao', 'status'] as const) {
    if (f in input) data[f] = input[f]
  }
  if ('com_bateria' in input) data.com_bateria = toTinyInt(input.com_bateria)
  if ('vida_util_anos' in input) data.vida_util_anos = toIntOrNull(input.vida_util_anos)
  return prisma.device_models.update({ where: { id: BigInt(id) }, data })
}

export async function remove(id: number) {
  await findOrFail(id)
  const count = await prisma.devices.count({ where: { device_model_id: BigInt(id) } })
  if (count > 0) {
    throw errors.unprocessable('Modelo em uso por dispositivos. Remova os vinculos primeiro.')
  }
  await prisma.device_models.delete({ where: { id: BigInt(id) } })
}
