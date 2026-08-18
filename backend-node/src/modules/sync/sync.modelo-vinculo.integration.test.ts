import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '../../config/database.js'
import { gravarDispositivos } from './sync.routes.js'
import { sincronizarModelos } from '../device-models/device-models.service.js'

/**
 * O rastreador tem de apontar para o MODELO cadastrado, nao so guardar o nome
 * dele como texto.
 *
 * Enquanto guardava so texto, o cadastro de Modelos ficava ao lado sem ninguem
 * apontando para ele: a coluna "aparelhos" de cada modelo mostrava zero com
 * 402 rastreadores no parque, e nada na tela denunciava isso — os dois lados
 * pareciam certos.
 */

const TENANT = 1n

function dispositivoDaPlataforma(n: number, hardware: string, vendor = 'TRACKMAX') {
  return {
    id: 900000 + n,
    name: `TESTEVINCMOD${n}`,
    uniqueId: `TESTEVINCMOD${n}`,
    imeiequipamento: `86999000000${n}`,
    hardware,
    vendor,
    disabled: false,
  }
}

describe('sync — rastreador aponta para o modelo cadastrado', () => {
  const brutos = [
    dispositivoDaPlataforma(1, 'TRACKMAX 4G'),
    dispositivoDaPlataforma(2, 'TRACKMAX 4G'),
    // grafia diferente do mesmo modelo: tem de cair no mesmo cadastro
    dispositivoDaPlataforma(3, 'trackmax  4g'),
  ]

  afterAll(async () => {
    const imeis = brutos.map((b) => String(b.imeiequipamento))
    const devices = await prisma.devices.findMany({ where: { imei: { in: imeis } }, select: { id: true } })
    await prisma.device_assignments.deleteMany({ where: { device_id: { in: devices.map((d) => d.id) } } })
    await prisma.devices.deleteMany({ where: { imei: { in: imeis } } })
    await prisma.vehicles.deleteMany({ where: { id_traccar: { in: brutos.map((b) => BigInt(b.id)) } } })
    await prisma.device_models.deleteMany({ where: { tenant_id: TENANT, nome: 'TRACKMAX 4G' } })
  })

  beforeAll(async () => {
    await prisma.device_models.deleteMany({ where: { tenant_id: TENANT, nome: 'TRACKMAX 4G' } })
  })

  it('cria o modelo a partir da leva e liga os rastreadores nele', async () => {
    const r = await sincronizarModelos(brutos, Number(TENANT))
    expect(r.modelos_na_plataforma).toBe(1)

    await gravarDispositivos(brutos, TENANT)

    const modelo = await prisma.device_models.findFirst({
      where: { tenant_id: TENANT, nome: 'TRACKMAX 4G' },
      select: { id: true },
    })
    expect(modelo).not.toBeNull()

    const devices = await prisma.devices.findMany({
      where: { imei: { in: brutos.map((b) => String(b.imeiequipamento)) } },
      select: { imei: true, device_model_id: true, modelo: true },
    })
    expect(devices).toHaveLength(3)
    for (const d of devices) {
      // Todos os tres — inclusive o de grafia diferente — apontam para o mesmo
      // cadastro.
      expect(String(d.device_model_id), d.imei).toBe(String(modelo!.id))
    }
  })

  it('rodar de novo nao duplica o modelo nem perde o vinculo', async () => {
    await sincronizarModelos(brutos, Number(TENANT))
    await gravarDispositivos(brutos, TENANT)

    const modelos = await prisma.device_models.findMany({
      where: { tenant_id: TENANT, nome: 'TRACKMAX 4G' },
      select: { id: true },
    })
    expect(modelos).toHaveLength(1)

    const semVinculo = await prisma.devices.count({
      where: { imei: { in: brutos.map((b) => String(b.imeiequipamento)) }, device_model_id: null },
    })
    expect(semVinculo).toBe(0)
  })
})
