import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../../test-support/api.js'
import { prisma } from '../../config/database.js'

/**
 * A MESMA COMISSAO NAO SAI DUAS VEZES (17/09/2026).
 *
 * Havia dois caminhos de pagamento de comissao que nao se enxergavam:
 *
 *   1. o botao "$" da tela de Vendedores
 *      (`POST /sellers/:id/commissions/pay`), que marca as pendentes como
 *      pagas;
 *   2. o fechamento do mes, que somava `seller_commissions` **sem olhar o
 *      status** — o comentario no codigo dizia, com todas as letras, "pagas +
 *      pendentes".
 *
 * O financeiro que clicasse no "$" e depois gerasse e quitasse o fechamento
 * pagava o mesmo dinheiro duas vezes, sem nenhum aviso. Estes testes cobram as
 * duas metades: o que ja foi pago nao volta a ser apurado, e quitar o
 * fechamento marca as comissoes do periodo.
 */

let api: ApiDeTeste
let tenant: bigint
let sellerId: bigint
const comissoes: bigint[] = []
const fechamentos: bigint[] = []

/** Julho de 2026: periodo fechado, sem colisao com o que o seed gera. */
const PERIODO = '2026-07'
const DENTRO_DO_PERIODO = new Date(2026, 6, 15, 12, 0, 0)
/** Outro mes: o unico de `payouts` impede dois fechamentos do mesmo periodo. */
const PERIODO_2 = '2026-06'
const DENTRO_DO_PERIODO_2 = new Date(2026, 5, 15, 12, 0, 0)

beforeAll(async () => {
  api = await subirApi()
  await api.autenticar()
  tenant = BigInt(await tenantDeTeste())
  const s = await prisma.sellers.create({
    data: {
      tenant_id: tenant, nome: 'COMISSAO DOBRADA vendedor', status: 'ativo',
      created_at: new Date(), updated_at: new Date(),
    },
    select: { id: true },
  })
  sellerId = s.id
}, 60_000)

afterAll(async () => {
  if (fechamentos.length) await prisma.payouts.deleteMany({ where: { id: { in: fechamentos } } })
  if (comissoes.length) await prisma.seller_commissions.deleteMany({ where: { id: { in: comissoes } } })
  await prisma.sellers.deleteMany({ where: { id: sellerId } })
  await api.encerrar()
})

async function comissao(valor: number, status = 'pendente', quando = DENTRO_DO_PERIODO): Promise<bigint> {
  const c = await prisma.seller_commissions.create({
    data: {
      tenant_id: tenant, seller_id: sellerId, valor, status,
      created_at: quando, updated_at: quando,
    },
    select: { id: true },
  })
  comissoes.push(c.id)
  return c.id
}

/** O que o fechamento apuraria para este vendedor no periodo. */
async function apurado(periodo = PERIODO): Promise<number> {
  const r = await api.get(`/api/payouts/preview?tipo=vendedor&periodo=${periodo}`)
  expect(r.status, r.texto.slice(0, 200)).toBe(200)
  const linhas = (r.json.data?.items ?? []) as Array<Record<string, unknown>>
  const minha = linhas.find((l) => Number(l.pessoa_id) === Number(sellerId))
  return Number(minha?.valor_total ?? 0)
}

const statusDa = async (id: bigint) =>
  (await prisma.seller_commissions.findUniqueOrThrow({ where: { id }, select: { status: true } })).status

describe('comissao ja paga nao volta ao fechamento', () => {
  it('a apuracao soma so o que esta pendente', async () => {
    await comissao(100)
    await comissao(70, 'pago') // ja paga pelo botao "$"

    // Ate 17/09/2026 isto somava 170: o dinheiro ja pago era apurado de novo.
    expect(await apurado()).toBe(100)
  })

  it('o botao "$" tira a comissao da proxima apuracao', async () => {
    const antes = await apurado()
    const nova = await comissao(50)
    expect(await apurado()).toBe(antes + 50)

    const pago = await api.post(`/api/sellers/${Number(sellerId)}/commissions/pay`, {})
    expect(pago.status, pago.texto.slice(0, 200)).toBe(200)

    expect(await statusDa(nova)).toBe('pago')
    expect(await apurado()).toBe(0)
  })
})

describe('fechamento quitado marca as comissoes do periodo', () => {
  it('quitar o fechamento paga as comissoes, e elas nao sao apuradas de novo', async () => {
    const c = await comissao(80)
    expect(await apurado()).toBe(80)

    const criado = await api.post('/api/payouts', {
      tipo: 'vendedor',
      pessoa_id: Number(sellerId),
      pessoa_origem: 'sellers',
      pessoa_nome: 'COMISSAO DOBRADA vendedor',
      periodo: PERIODO,
      valor_total: 80,
    })
    expect(criado.status, criado.texto.slice(0, 200)).toBe(201)
    const id = Number(criado.json.data.id)
    fechamentos.push(BigInt(id))

    const quitado = await api.put(`/api/payouts/${id}`, { status: 'pago', valor_pago: 80 })
    expect(quitado.status, quitado.texto.slice(0, 200)).toBe(200)

    // A outra metade do defeito: sem isto, o mes seguinte apuraria de novo a
    // mesma comissao, e o botao "$" a pagaria uma segunda vez.
    expect(await statusDa(c)).toBe('pago')
    expect(await apurado()).toBe(0)
  })

  it('fechamento ainda pendente nao marca nada', async () => {
    // Outro periodo: `payouts` tem unico por (empresa, tipo, pessoa, periodo),
    // e um segundo fechamento de julho seria recusado — corretamente.
    const c = await comissao(30, 'pendente', DENTRO_DO_PERIODO_2)
    const criado = await api.post('/api/payouts', {
      tipo: 'vendedor', pessoa_id: Number(sellerId), pessoa_origem: 'sellers',
      pessoa_nome: 'COMISSAO DOBRADA vendedor', periodo: PERIODO_2, valor_total: 30,
    })
    expect(criado.status, criado.texto.slice(0, 200)).toBe(201)
    const id = Number(criado.json.data.id)
    fechamentos.push(BigInt(id))

    await api.put(`/api/payouts/${id}`, { observacao: 'aguardando o dia do pagamento' })

    expect(await statusDa(c)).toBe('pendente')
    expect(await apurado(PERIODO_2)).toBe(30)
  })
})
