import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'

export const bulkImportRouter = Router()
bulkImportRouter.use('/admin/bulk-import', requireAuth, requireProfile('super_admin'))

/**
 * POST /api/admin/bulk-import - Importa CSV/TSV ja parseado em rows.
 * Body: { tenant_id, entity: 'vehicles'|'clients'|'devices'|'chips', rows: [{ ... }] }
 *
 * Verifica duplicatas por placa/cpf_cnpj/imei/iccid.
 * Retorna { imported, skipped, errors, errorDetails }.
 */

const ENTITIES = ['vehicles', 'clients', 'devices', 'chips'] as const
type Entity = (typeof ENTITIES)[number]

const importSchema = z.object({
  tenant_id: z.coerce.number().int().positive(),
  entity: z.enum(ENTITIES),
  rows: z.array(z.record(z.unknown())).min(1),
})

const ALLOWED_FIELDS: Record<Entity, readonly string[]> = {
  vehicles: ['placa', 'marca', 'modelo', 'ano', 'ano_fabricacao', 'ano_modelo', 'cor', 'chassi', 'tipo_veiculo', 'combustivel', 'municipio', 'uf', 'renavam', 'status'],
  clients: ['nome', 'cpf_cnpj', 'email', 'telefone', 'endereco', 'cidade', 'estado', 'cep'],
  devices: ['imei', 'modelo', 'numero_serie', 'status'],
  chips: ['iccid', 'numero', 'operadora', 'apn', 'status'],
}

function filterFields(row: Record<string, unknown>, allowed: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(row)) {
    if (allowed.includes(k) && v !== '' && v !== null && v !== undefined) {
      out[k] = String(v).trim()
    }
  }
  return out
}

interface ImportResult {
  imported: number
  skipped: number
  errors: number
  errorDetails: Array<{ line: number; message: string }>
}

async function runInsert(table: string, data: Record<string, unknown>): Promise<void> {
  const cols = Object.keys(data)
  const placeholders = cols.map(() => '?').join(', ')
  // Whitelist de tabelas (vem de ENTITIES) + colunas vem de ALLOWED_FIELDS:
  // ambos validados antes; query fora desses padroes nao chega aqui.
  const sql = `INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${placeholders})`
  await prisma.$executeRawUnsafe(sql, ...cols.map((c) => data[c] as never))
}

async function importVehicles(tenantId: number, rows: Array<Record<string, unknown>>): Promise<ImportResult> {
  const result: ImportResult = { imported: 0, skipped: 0, errors: 0, errorDetails: [] }
  for (let i = 0; i < rows.length; i++) {
    const line = i + 2
    try {
      const data: Record<string, string | number | bigint> = filterFields(rows[i] ?? {}, ALLOWED_FIELDS.vehicles)
      if (!data.placa) { result.skipped++; continue }
      data.placa = String(data.placa).toUpperCase().replace(/[^A-Z0-9]/g, '')

      for (const f of ['ano', 'ano_fabricacao', 'ano_modelo']) {
        if (data[f]) data[f] = String(data[f]).slice(0, 4)
      }
      if (!data.ano && data.ano_fabricacao) data.ano = data.ano_fabricacao
      if (!data.status) data.status = 'ativo'

      const dup = await prisma.vehicles.findFirst({
        where: { placa: String(data.placa), tenant_id: BigInt(tenantId) }, select: { id: true },
      })
      if (dup) { result.skipped++; continue }

      data.tenant_id = BigInt(tenantId)
      await runInsert('vehicles', data)
      result.imported++
    } catch (err) {
      result.errors++
      result.errorDetails.push({ line, message: err instanceof Error ? err.message : String(err) })
    }
  }
  return result
}

async function importClients(tenantId: number, rows: Array<Record<string, unknown>>): Promise<ImportResult> {
  const result: ImportResult = { imported: 0, skipped: 0, errors: 0, errorDetails: [] }
  for (let i = 0; i < rows.length; i++) {
    const line = i + 2
    try {
      const data: Record<string, string | number | bigint> = filterFields(rows[i] ?? {}, ALLOWED_FIELDS.clients)
      if (!data.nome) { result.skipped++; continue }

      if (data.cpf_cnpj) {
        const cpf = String(data.cpf_cnpj).replace(/[^0-9]/g, '')
        data.cpf_cnpj = cpf
        const dup = await prisma.clients.findFirst({
          where: { cpf_cnpj: cpf, tenant_id: BigInt(tenantId) }, select: { id: true },
        })
        if (dup) { result.skipped++; continue }
      }

      data.tenant_id = BigInt(tenantId)
      data.status = 'ativo'
      await runInsert('clients', data)
      result.imported++
    } catch (err) {
      result.errors++
      result.errorDetails.push({ line, message: err instanceof Error ? err.message : String(err) })
    }
  }
  return result
}

async function importDevices(tenantId: number, rows: Array<Record<string, unknown>>): Promise<ImportResult> {
  const result: ImportResult = { imported: 0, skipped: 0, errors: 0, errorDetails: [] }
  for (let i = 0; i < rows.length; i++) {
    const line = i + 2
    try {
      const data: Record<string, string | number | bigint> = filterFields(rows[i] ?? {}, ALLOWED_FIELDS.devices)
      if (!data.imei) { result.skipped++; continue }

      const dup = await prisma.devices.findFirst({
        where: { imei: String(data.imei), tenant_id: BigInt(tenantId) }, select: { id: true },
      })
      if (dup) { result.skipped++; continue }

      if (!data.status) data.status = 'estoque'
      data.tenant_id = BigInt(tenantId)
      await runInsert('devices', data)
      result.imported++
    } catch (err) {
      result.errors++
      result.errorDetails.push({ line, message: err instanceof Error ? err.message : String(err) })
    }
  }
  return result
}

async function importChips(tenantId: number, rows: Array<Record<string, unknown>>): Promise<ImportResult> {
  const result: ImportResult = { imported: 0, skipped: 0, errors: 0, errorDetails: [] }
  for (let i = 0; i < rows.length; i++) {
    const line = i + 2
    try {
      const data: Record<string, string | number | bigint> = filterFields(rows[i] ?? {}, ALLOWED_FIELDS.chips)
      if (!data.iccid && !data.numero) { result.skipped++; continue }

      if (data.iccid) {
        const dup = await prisma.chips.findFirst({
          where: { iccid: String(data.iccid), tenant_id: BigInt(tenantId) }, select: { id: true },
        })
        if (dup) { result.skipped++; continue }
      }

      if (!data.status) data.status = 'disponivel'
      data.tenant_id = BigInt(tenantId)
      await runInsert('chips', data)
      result.imported++
    } catch (err) {
      result.errors++
      result.errorDetails.push({ line, message: err instanceof Error ? err.message : String(err) })
    }
  }
  return result
}

bulkImportRouter.post('/admin/bulk-import', async (req, res, next) => {
  try {
    const input = importSchema.parse(req.body)

    const tenant = await prisma.tenants.findUnique({ where: { id: BigInt(input.tenant_id) }, select: { id: true } })
    if (!tenant) throw errors.notFound('Empresa nao encontrada.')

    let result: ImportResult
    switch (input.entity) {
      case 'vehicles': result = await importVehicles(input.tenant_id, input.rows); break
      case 'clients': result = await importClients(input.tenant_id, input.rows); break
      case 'devices': result = await importDevices(input.tenant_id, input.rows); break
      case 'chips': result = await importChips(input.tenant_id, input.rows); break
    }

    success(res, result, `Importacao de ${input.entity} concluida.`)
  } catch (e) { next(e) }
})

// Reuse Prisma type to silence unused import warning while typing the dynamic insert.
void Prisma
