import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { prisma } from '../../config/database.js'
import { gravarPosicoes } from './sync.posicao.js'

/**
 * Gravacao das posicoes.
 *
 * O que estes testes travam:
 *   - a posicao cai no veiculo certo, pelo `id_traccar`
 *   - gravar duas vezes ATUALIZA, nao duplica — e o que o job automatico faz
 *     o dia inteiro, e sem o indice unico o mapa mostraria o mesmo veiculo
 *     em dois lugares
 *   - `created_at` nao se mexe na atualizacao: e quando o veiculo apareceu no
 *     mapa, nao a hora da ultima posicao
 *   - velocidade converte de no para km/h (a plataforma manda em no)
 *   - posicao de aparelho que nao existe aqui e contada, nao gravada
 *   - o veiculo de outra empresa nao e tocado
 *
 * Uma empresa propria e criada e removida ao final.
 */

const MARCA = 'TESTE_POSICOES'

let tenantId: bigint
let vizinhoId: bigint
let veiculoA: bigint
let veiculoB: bigint
let veiculoVizinho: bigint

async function criarEmpresa(ordem: number): Promise<bigint> {
  const sufixo = String(Date.now()).slice(-8)
  const agora = new Date()
  const t = await prisma.tenants.create({
    data: {
      empresa_nome: `${MARCA} ${sufixo}-${ordem}`,
      cnpj: `95.${sufixo.slice(0, 3)}.${sufixo.slice(3, 6)}/000${ordem}-95`,
      email: `pos.${sufixo}.${ordem}@posicoes-teste.local`,
      status: 'ativo', plano: 'basico', created_at: agora, updated_at: agora,
    },
  })
  return t.id
}

async function criarVeiculo(tenant: bigint, placa: string, idTraccar: number): Promise<bigint> {
  const agora = new Date()
  const v = await prisma.vehicles.create({
    data: {
      tenant_id: tenant, placa, marca: MARCA, modelo: 'TESTE',
      id_traccar: BigInt(idTraccar), status: 'ativo', created_at: agora, updated_at: agora,
    },
  })
  return v.id
}

/** Posicao no formato que a plataforma devolve. */
function posicao(deviceId: number, extra: Record<string, unknown> = {}) {
  return {
    deviceId,
    latitude: -22.13,
    longitude: -51.43,
    speed: 0,
    course: 90,
    address: 'Rua Teste, 100',
    deviceTime: '2026-08-19T12:00:00Z',
    ...extra,
  }
}

const lerPosicao = (veiculo: bigint) =>
  prisma.last_positions.findFirstOrThrow({ where: { vehicle_id: veiculo } })

beforeAll(async () => {
  tenantId = await criarEmpresa(1)
  vizinhoId = await criarEmpresa(2)
  veiculoA = await criarVeiculo(tenantId, 'TST0A01', 900001)
  veiculoB = await criarVeiculo(tenantId, 'TST0B02', 900002)
  veiculoVizinho = await criarVeiculo(vizinhoId, 'TST0V03', 900003)
})

beforeEach(async () => {
  await prisma.last_positions.deleteMany({ where: { tenant_id: { in: [tenantId, vizinhoId] } } })
})

afterAll(async () => {
  await prisma.last_positions.deleteMany({ where: { tenant_id: { in: [tenantId, vizinhoId] } } })
  await prisma.vehicles.deleteMany({ where: { tenant_id: { in: [tenantId, vizinhoId] } } })
  await prisma.tenants.deleteMany({ where: { id: { in: [tenantId, vizinhoId] } } })
})

describe('gravacao', () => {
  it('casa a posicao com o veiculo pelo id_traccar', async () => {
    const r = await gravarPosicoes([posicao(900001), posicao(900002)], tenantId)

    expect(r.recebidas).toBe(2)
    expect(r.gravadas).toBe(2)
    expect(r.sem_veiculo).toBe(0)
    expect(Number((await lerPosicao(veiculoA)).latitude)).toBeCloseTo(-22.13, 4)
    expect(await lerPosicao(veiculoB)).toBeTruthy()
  })

  it('converte a velocidade de no para km/h', async () => {
    // 10 nos = 18,52 km/h -> 19 arredondado.
    await gravarPosicoes([posicao(900001, { speed: 10 })], tenantId)
    expect((await lerPosicao(veiculoA)).velocidade).toBe(19)
  })

  it('guarda a hora do APARELHO, nao a da gravacao', async () => {
    await gravarPosicoes([posicao(900001, { deviceTime: '2026-08-19T10:30:00Z' })], tenantId)
    const p = await lerPosicao(veiculoA)
    expect(p.data_hora?.toISOString()).toBe('2026-08-19T10:30:00.000Z')
  })

  it('conta, sem gravar, a posicao de aparelho que nao existe aqui', async () => {
    const r = await gravarPosicoes([posicao(900001), posicao(777777)], tenantId)

    expect(r.gravadas).toBe(1)
    expect(r.sem_veiculo).toBe(1)
    const total = await prisma.last_positions.count({ where: { tenant_id: tenantId } })
    expect(total).toBe(1)
  })

  it('aguenta lote maior que o bloco de gravacao', async () => {
    // Repete os dois veiculos varias vezes: o ultimo valor e que vale, e o
    // caminho de mais de um bloco fica exercitado.
    const muitas = Array.from({ length: 250 }, (_, i) => posicao(i % 2 === 0 ? 900001 : 900002))
    const r = await gravarPosicoes(muitas, tenantId)

    expect(r.gravadas).toBe(250)
    const total = await prisma.last_positions.count({ where: { tenant_id: tenantId } })
    expect(total).toBe(2)
  })
})

describe('rodar de novo', () => {
  it('atualiza a posicao em vez de criar outra linha', async () => {
    await gravarPosicoes([posicao(900001, { latitude: -20.0 })], tenantId)
    await gravarPosicoes([posicao(900001, { latitude: -25.5 })], tenantId)

    const linhas = await prisma.last_positions.findMany({ where: { vehicle_id: veiculoA } })
    // O ponto do teste: UMA linha. Sem o indice unico seriam duas, e o mapa
    // mostraria o veiculo em dois lugares.
    expect(linhas).toHaveLength(1)
    expect(Number(linhas[0]!.latitude)).toBeCloseTo(-25.5, 4)
  })

  it('nao mexe em created_at ao atualizar', async () => {
    await gravarPosicoes([posicao(900001)], tenantId)
    const antes = await lerPosicao(veiculoA)

    await gravarPosicoes([posicao(900001, { latitude: -30 })], tenantId)
    const depois = await lerPosicao(veiculoA)

    expect(depois.created_at?.getTime()).toBe(antes.created_at?.getTime())
    expect(depois.updated_at!.getTime()).toBeGreaterThanOrEqual(antes.updated_at!.getTime())
  })
})

describe('isolamento entre empresas', () => {
  it('nao grava no veiculo de outra empresa, nem com o mesmo id_traccar', async () => {
    await gravarPosicoes([posicao(900003)], vizinhoId)
    const doVizinho = await lerPosicao(veiculoVizinho)

    // A nossa empresa nao tem veiculo com id_traccar 900003.
    const r = await gravarPosicoes([posicao(900003, { latitude: -1 })], tenantId)

    expect(r.gravadas).toBe(0)
    expect(r.sem_veiculo).toBe(1)
    expect(Number((await lerPosicao(veiculoVizinho)).latitude)).toBeCloseTo(Number(doVizinho.latitude), 4)
  })
})
