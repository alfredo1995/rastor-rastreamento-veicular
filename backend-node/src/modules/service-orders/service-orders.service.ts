import { Prisma } from '@prisma/client'
import { prisma, sql, empty } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'

const FILLABLE = [
  'tipo_servico', 'client_id', 'vehicle_id', 'device_id', 'installer_id',
  'endereco', 'valor', 'data_agendada', 'descricao_problema', 'observacoes',
] as const
const UPDATABLE = [...FILLABLE, 'status'] as const

function pick<K extends string>(input: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>
  for (const f of fields) if (f in input) out[f] = input[f]
  return out
}

function coerceFKs(data: Record<string, unknown>): void {
  for (const f of ['client_id', 'vehicle_id', 'device_id', 'installer_id']) {
    const v = data[f]
    if (v != null && v !== '' && typeof v !== 'bigint') {
      data[f] = BigInt(v as string | number)
    } else if (v == null || v === '') {
      delete data[f]
    }
  }
  if (data.data_agendada && typeof data.data_agendada === 'string') {
    data.data_agendada = new Date(data.data_agendada)
  }
}

export interface ListParams {
  tenantId: number
  page: number
  per_page: number
  search?: string
  status?: string
  tipo_servico?: string
  client_id?: number
}

export async function list(p: ListParams) {
  const tid = BigInt(p.tenantId)
  const search = p.search ? `%${p.search}%` : null

  // UPPER dos dois lados: o PostgreSQL diferencia maiusculas no LIKE e o
  // MariaDB nao. Estas listagens montam SQL na mao, entao nao passam pelo
  // helper `contem` — e ficaram para tras quando a busca das outras telas foi
  // corrigida. Ver core/busca.ts.
  const filterSearch = search
    ? sql`AND (UPPER(so.numero_os) LIKE UPPER(${search}) OR UPPER(c.nome) LIKE UPPER(${search}))`
    : empty
  const filterStatus = p.status ? sql`AND so.status = ${p.status}` : empty
  const filterTipo = p.tipo_servico ? sql`AND so.tipo_servico = ${p.tipo_servico}` : empty
  const filterClient = p.client_id ? sql`AND so.client_id = ${BigInt(p.client_id)}` : empty

  const totalRows = await prisma.$queryRaw<Array<{ total: bigint }>>`
    SELECT COUNT(*) AS total
    FROM service_orders so
    LEFT JOIN clients c ON c.id = so.client_id
    WHERE so.tenant_id = ${tid} ${filterSearch} ${filterStatus} ${filterTipo} ${filterClient}
  `
  const total = Number(totalRows[0]?.total ?? 0)

  const [items, counts] = await Promise.all([
    prisma.$queryRaw`
      SELECT so.*, c.nome AS client_nome,
             v.placa AS vehicle_placa, v.modelo AS vehicle_modelo,
             i.nome AS installer_nome
      FROM service_orders so
      LEFT JOIN clients c ON c.id = so.client_id
      LEFT JOIN vehicles v ON v.id = so.vehicle_id
      LEFT JOIN installers i ON i.id = so.installer_id
      WHERE so.tenant_id = ${tid} ${filterSearch} ${filterStatus} ${filterTipo} ${filterClient}
      ORDER BY so.created_at DESC
      LIMIT ${p.per_page} OFFSET ${(p.page - 1) * p.per_page}
    `,
    statusCounts(prisma, 'service_orders', p.tenantId, ['aberta', 'agendada', 'em_andamento', 'aguardando_peca', 'concluida', 'cancelada']),
  ])
  return { items, total, counts }
}

export async function findOrFail(id: number, tenantId: number) {
  const o = await prisma.service_orders.findFirst({
    where: { id: BigInt(id), tenant_id: BigInt(tenantId) },
  })
  if (!o) throw errors.notFound('Ordem de servico nao encontrada.')
  return o
}

export async function show(id: number, tenantId: number) {
  const order = await findOrFail(id, tenantId)
  const tid = BigInt(tenantId)

  const [client, vehicle, installer, items, photos, checklists] = await Promise.all([
    order.client_id
      ? prisma.clients.findFirst({
          where: { id: order.client_id, tenant_id: tid },
          select: { id: true, nome: true, cpf_cnpj: true, telefone: true, email: true },
        })
      : null,
    order.vehicle_id
      ? prisma.vehicles.findFirst({
          where: { id: order.vehicle_id, tenant_id: tid },
          select: { id: true, placa: true, marca: true, modelo: true },
        })
      : null,
    order.installer_id
      ? prisma.installers.findFirst({
          where: { id: order.installer_id, tenant_id: tid },
          select: { id: true, nome: true, telefone: true },
        })
      : null,
    prisma.service_order_items.findMany({ where: { service_order_id: BigInt(id), tenant_id: tid } }),
    prisma.service_order_photos.findMany({ where: { service_order_id: BigInt(id), tenant_id: tid } }),
    prisma.service_order_checklists.findMany({
      where: { service_order_id: BigInt(id), tenant_id: tid },
    }),
  ])

  return { ...order, client, vehicle, installer, items, photos, checklists }
}

export async function create(input: Record<string, unknown>, tenantId: number) {
  // Gera numero_os = OS-{MAX(id)+1 zero-padded a 6}
  const maxRow = await prisma.service_orders.aggregate({
    where: { tenant_id: BigInt(tenantId) },
    _max: { id: true },
  })
  const lastId = Number(maxRow._max.id ?? 0)
  const numero_os = 'OS-' + String(lastId + 1).padStart(6, '0')

  const data = pick(input, FILLABLE)
  coerceFKs(data)

  return prisma.service_orders.create({
    data: {
      tenant_id: BigInt(tenantId),
      numero_os,
      status: 'aberta',
      ...data,
      tipo_servico: data.tipo_servico as string,
      client_id: (data.client_id as bigint),
      created_at: new Date(),
      updated_at: new Date(),
    } as Prisma.service_ordersUncheckedCreateInput,
  })
}

export async function update(id: number, tenantId: number, input: Record<string, unknown>) {
  await findOrFail(id, tenantId)
  const data = pick(input, UPDATABLE)
  coerceFKs(data)
  return prisma.service_orders.update({
    where: { id: BigInt(id) },
    data: { ...data, updated_at: new Date() } as Prisma.service_ordersUncheckedUpdateInput,
  })
}

export async function finish(id: number, tenantId: number) {
  await findOrFail(id, tenantId)
  return prisma.service_orders.update({
    where: { id: BigInt(id) },
    data: { status: 'concluida', data_conclusao: new Date(), updated_at: new Date() },
  })
}

export async function cancel(id: number, tenantId: number) {
  await findOrFail(id, tenantId)
  return prisma.service_orders.update({
    where: { id: BigInt(id) },
    data: { status: 'cancelada', updated_at: new Date() },
  })
}

// ============================================================
// SUB-RESOURCES
// ============================================================

export async function addItem(orderId: number, tenantId: number, input: { descricao: string; valor?: number; quantidade?: number }) {
  await findOrFail(orderId, tenantId)
  return prisma.service_order_items.create({
    data: {
      tenant_id: BigInt(tenantId),
      service_order_id: BigInt(orderId),
      descricao: input.descricao,
      valor: input.valor ?? 0,
      quantidade: input.quantidade ?? 1,
      created_at: new Date(),
    },
  })
}

export async function removeItem(orderId: number, tenantId: number, itemId: number) {
  await findOrFail(orderId, tenantId)
  await prisma.service_order_items.deleteMany({
    where: { id: BigInt(itemId), service_order_id: BigInt(orderId), tenant_id: BigInt(tenantId) },
  })
}

export async function saveChecklist(
  orderId: number,
  tenantId: number,
  items: Array<{ item: string; status?: boolean | number | string; observacao?: string | null }>
) {
  await findOrFail(orderId, tenantId)
  if (!items.length) throw errors.unprocessable('Informe os items do checklist.')

  return prisma.$transaction(async (tx) => {
    await tx.service_order_checklists.deleteMany({
      where: { service_order_id: BigInt(orderId), tenant_id: BigInt(tenantId) },
    })
    for (const it of items) {
      const status01 = it.status === true || it.status === 1 || it.status === '1' ? 1 : 0
      await tx.service_order_checklists.create({
        data: {
          tenant_id: BigInt(tenantId),
          service_order_id: BigInt(orderId),
          item: it.item ?? '',
          status: status01,
          observacao: it.observacao ?? null,
          created_at: new Date(),
        },
      })
    }
    return tx.service_order_checklists.findMany({
      where: { service_order_id: BigInt(orderId), tenant_id: BigInt(tenantId) },
    })
  })
}

export async function addPhoto(orderId: number, tenantId: number, input: { arquivo: string; descricao?: string | null }) {
  await findOrFail(orderId, tenantId)
  return prisma.service_order_photos.create({
    data: {
      tenant_id: BigInt(tenantId),
      service_order_id: BigInt(orderId),
      arquivo: input.arquivo,
      descricao: input.descricao ?? null,
      created_at: new Date(),
    },
  })
}

export async function removePhoto(orderId: number, tenantId: number, photoId: number) {
  await findOrFail(orderId, tenantId)
  await prisma.service_order_photos.deleteMany({
    where: { id: BigInt(photoId), service_order_id: BigInt(orderId), tenant_id: BigInt(tenantId) },
  })
}
