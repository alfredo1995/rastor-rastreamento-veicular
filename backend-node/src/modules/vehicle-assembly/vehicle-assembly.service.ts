import { Prisma } from '@prisma/client'
import { prisma, sql, empty } from '../../config/database.js'
import { errors } from '../../core/response.js'

export interface ListParams {
  tenantId: number
  page: number
  per_page: number
  search?: string
  status?: string
}

export async function list(p: ListParams) {
  const tid = BigInt(p.tenantId)
  const search = p.search ? `%${p.search}%` : null

  const filterSearch = search
    ? sql`AND (v.placa LIKE ${search} OR v.modelo LIKE ${search} OR d.imei LIKE ${search} OR ch.numero LIKE ${search} OR c.nome LIKE ${search})`
    : empty
  const filterStatus = p.status ? sql`AND da.status = ${p.status}` : empty

  const totalRows = await prisma.$queryRaw<Array<{ total: bigint }>>`
    SELECT COUNT(*) AS total FROM device_assignments da
    LEFT JOIN vehicles v ON v.id = da.vehicle_id
    LEFT JOIN devices d ON d.id = da.device_id
    LEFT JOIN chips ch ON ch.id = da.chip_id
    LEFT JOIN clients c ON c.id = v.client_id
    WHERE da.tenant_id = ${tid} ${filterSearch} ${filterStatus}
  `
  const total = Number(totalRows[0]?.total ?? 0)

  const items = await prisma.$queryRaw`
    SELECT da.id, da.device_id, da.vehicle_id, da.chip_id,
           da.data_instalacao, da.data_remocao, da.status,
           v.placa, v.marca, v.modelo AS veiculo_modelo, v.cor, v.ano,
           d.imei, d.modelo AS device_modelo, d.fabricante,
           ch.iccid, ch.numero AS chip_numero, ch.operadora,
           c.nome AS client_nome, c.id AS client_id
    FROM device_assignments da
    LEFT JOIN vehicles v ON v.id = da.vehicle_id
    LEFT JOIN devices d ON d.id = da.device_id
    LEFT JOIN chips ch ON ch.id = da.chip_id
    LEFT JOIN clients c ON c.id = v.client_id
    WHERE da.tenant_id = ${tid} ${filterSearch} ${filterStatus}
    ORDER BY da.created_at DESC
    LIMIT ${p.per_page} OFFSET ${(p.page - 1) * p.per_page}
  `

  return { items, total }
}

export async function available(tenantId: number) {
  const tid = BigInt(tenantId)
  const [vehicles, devices, chips] = await Promise.all([
    prisma.$queryRaw`
      SELECT v.id, v.placa, v.marca, v.modelo, v.cor, v.ano, c.nome AS client_nome
      FROM vehicles v
      LEFT JOIN clients c ON c.id = v.client_id
      WHERE v.tenant_id = ${tid} AND v.status = 'ativo'
        AND v.id NOT IN (
          SELECT vehicle_id FROM device_assignments WHERE tenant_id = ${tid} AND status = 'ativo'
        )
      ORDER BY v.placa ASC
    `,
    prisma.$queryRaw`
      SELECT d.id, d.imei, d.modelo, d.fabricante
      FROM devices d
      WHERE d.tenant_id = ${tid} AND d.status IN ('estoque', 'ativo')
        AND d.id NOT IN (
          SELECT device_id FROM device_assignments WHERE tenant_id = ${tid} AND status = 'ativo'
        )
      ORDER BY d.imei ASC
    `,
    prisma.$queryRaw`
      SELECT ch.id, ch.iccid, ch.numero, ch.operadora
      FROM chips ch
      WHERE ch.tenant_id = ${tid} AND ch.status = 'disponivel'
        AND ch.id NOT IN (
          SELECT chip_id FROM device_assignments WHERE tenant_id = ${tid} AND status = 'ativo' AND chip_id IS NOT NULL
        )
      ORDER BY ch.numero ASC
    `,
  ])
  return { vehicles, devices, chips }
}

export interface CreateInput {
  vehicle_id: number
  device_id: number
  chip_id?: number | null
  data_instalacao: string
}

/**
 * Confere que veiculo, rastreador e chip sao MESMO desta empresa.
 *
 * Os ids chegam no corpo da requisicao, escolhidos por quem chama. As
 * checagens de "ja esta ocupado" logo abaixo filtram por tenant e por isso
 * NAO encontram nada quando o id e da concorrente — o que fazia a montagem
 * seguir adiante e, dentro da transacao, gravar `status` no `devices` e no
 * `chips` de outra empresa. A resposta ainda devolvia placa, IMEI, ICCID e
 * nome do cliente da vitima, porque o SELECT final busca por id da montagem.
 *
 * A mensagem e a mesma de "nao encontrado" de proposito: quem sonda ids nao
 * deve conseguir distinguir "existe, mas e de outro" de "nao existe".
 */
async function exigirDoTenant(
  tid: bigint,
  vehicleId: bigint,
  deviceId: bigint,
  chipId: bigint | null
): Promise<void> {
  const [veiculo, rastreador, chip] = await Promise.all([
    prisma.vehicles.findFirst({ where: { id: vehicleId, tenant_id: tid }, select: { id: true } }),
    prisma.devices.findFirst({ where: { id: deviceId, tenant_id: tid }, select: { id: true } }),
    chipId ? prisma.chips.findFirst({ where: { id: chipId, tenant_id: tid }, select: { id: true } }) : Promise.resolve(null),
  ])

  if (!veiculo) throw errors.notFound('Veiculo nao encontrado.')
  if (!rastreador) throw errors.notFound('Rastreador nao encontrado.')
  if (chipId && !chip) throw errors.notFound('Chip nao encontrado.')
}

export async function create(input: CreateInput, tenantId: number) {
  const tid = BigInt(tenantId)
  const vehicleId = BigInt(input.vehicle_id)
  const deviceId = BigInt(input.device_id)
  const chipId = input.chip_id ? BigInt(input.chip_id) : null

  // Antes de qualquer outra coisa: os tres ids vieram do corpo e precisam ser
  // desta empresa. Ver a nota em exigirDoTenant.
  await exigirDoTenant(tid, vehicleId, deviceId, chipId)

  // Validacoes pre-transacao (mensagens claras p/ usuario)
  const [vehicleBusy, deviceBusy] = await Promise.all([
    prisma.device_assignments.findFirst({ where: { vehicle_id: vehicleId, tenant_id: tid, status: 'ativo' } }),
    prisma.device_assignments.findFirst({ where: { device_id: deviceId, tenant_id: tid, status: 'ativo' } }),
  ])
  if (vehicleBusy) throw errors.unprocessable('Este veiculo ja possui uma montagem ativa. Remova antes de criar outra.')
  if (deviceBusy) throw errors.unprocessable('Este dispositivo ja esta vinculado a outro veiculo. Remova antes.')

  if (chipId) {
    const chipBusy = await prisma.device_assignments.findFirst({
      where: { chip_id: chipId, tenant_id: tid, status: 'ativo' },
    })
    if (chipBusy) throw errors.unprocessable('Este chip ja esta vinculado a outro dispositivo. Remova antes.')
  }

  const created = await prisma.$transaction(async (tx) => {
    const a = await tx.device_assignments.create({
      data: {
        tenant_id: tid,
        device_id: deviceId,
        vehicle_id: vehicleId,
        chip_id: chipId,
        data_instalacao: new Date(input.data_instalacao),
        status: 'ativo',
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    await tx.devices.update({
      where: { id: deviceId },
      data: { status: 'instalado', updated_at: new Date() },
    })
    if (chipId) {
      await tx.chips.update({
        where: { id: chipId },
        data: { status: 'em_uso', updated_at: new Date() },
      })
    }
    return a
  })

  // Retorna view enriquecida (mesmo shape do PHP)
  const detail = await prisma.$queryRaw<Array<Record<string, unknown>>>`
    SELECT da.*, v.placa, v.marca, v.modelo AS veiculo_modelo,
           d.imei, d.modelo AS device_modelo, d.fabricante,
           ch.iccid, ch.numero AS chip_numero, ch.operadora,
           c.nome AS client_nome
    FROM device_assignments da
    LEFT JOIN vehicles v ON v.id = da.vehicle_id
    LEFT JOIN devices d ON d.id = da.device_id
    LEFT JOIN chips ch ON ch.id = da.chip_id
    LEFT JOIN clients c ON c.id = v.client_id
    WHERE da.id = ${created.id}
  `
  return detail[0]
}

export async function destroy(id: number, tenantId: number) {
  const tid = BigInt(tenantId)
  const aid = BigInt(id)
  const assignment = await prisma.device_assignments.findFirst({
    where: { id: aid, tenant_id: tid },
  })
  if (!assignment) throw errors.notFound('Montagem nao encontrada.')

  await prisma.$transaction(async (tx) => {
    await tx.device_assignments.update({
      where: { id: aid },
      data: { status: 'removido', data_remocao: new Date(), updated_at: new Date() },
    })
    await tx.devices.update({
      where: { id: assignment.device_id },
      data: { status: 'estoque', updated_at: new Date() },
    })
    if (assignment.chip_id) {
      await tx.chips.update({
        where: { id: assignment.chip_id },
        data: { status: 'disponivel', updated_at: new Date() },
      })
    }
  })
}
