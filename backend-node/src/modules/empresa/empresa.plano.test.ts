import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import { prisma } from '../../config/database.js'
import { tenantDeTeste } from '../../test-support/api.js'
import { usoDoPlano } from './empresa.plano.js'

/**
 * O AVISO DE ESTOURO DE PLANO.
 *
 * Metade do valor deste arquivo esta em `quando NAO avisar`: um alarme que
 * dispara sem ter o que fazer ensina a ignorar todos os outros, e o primeiro
 * a ser ignorado sera justamente o que importa.
 *
 * Os cenarios sao montados trocando o PLANO da empresa de teste e criando
 * placas de verdade — e nao chamando a funcao com numeros inventados. O que
 * se quer provar e a contagem, e contagem remendada nao prova contagem.
 */

let tenant: bigint
const limpar = { veiculos: [] as bigint[], planos: [] as bigint[] }
let planoOriginal: bigint | null = null

/** Cria um plano de faixa e aponta a empresa de teste para ele. */
async function comPlano(opcoes: { min: number; max: number; sobConsulta?: boolean }) {
  const agora = new Date()
  const p = await prisma.platform_plans.create({
    data: {
      plataforma: 'trackmax',
      nome: `FAIXA TESTE ${opcoes.min}-${opcoes.max}`,
      min_veiculos: opcoes.min,
      max_veiculos: opcoes.max,
      valor: 100,
      sob_consulta: opcoes.sobConsulta ? 1 : 0,
      status: 'ativo',
      created_at: agora,
      updated_at: agora,
    },
    select: { id: true },
  })
  limpar.planos.push(p.id)
  await prisma.tenants.update({ where: { id: tenant }, data: { platform_plan_id: p.id } })
  return p.id
}

/** Cria N placas nao canceladas. */
async function comPlacas(quantidade: number, status = 'ativo') {
  const agora = new Date()
  for (let i = 0; i < quantidade; i++) {
    const v = await prisma.vehicles.create({
      data: {
        tenant_id: tenant,
        placa: `PL${String(Date.now()).slice(-5)}${String(i).padStart(2, '0')}`,
        status,
        created_at: agora,
        updated_at: agora,
      },
      select: { id: true },
    })
    limpar.veiculos.push(v.id)
  }
}

beforeAll(async () => {
  tenant = BigInt(await tenantDeTeste())
  const t = await prisma.tenants.findUnique({ where: { id: tenant }, select: { platform_plan_id: true } })
  planoOriginal = t?.platform_plan_id ?? null
  // A empresa de teste pode ter placas de outros arquivos. O teste mede a
  // DIFERENCA que ele mesmo cria, e por isso zera o ponto de partida aqui.
  await prisma.vehicles.deleteMany({ where: { tenant_id: tenant } })
}, 60_000)

afterEach(async () => {
  await prisma.vehicles.deleteMany({ where: { id: { in: limpar.veiculos } } })
  limpar.veiculos.length = 0
})

afterAll(async () => {
  await prisma.tenants.update({ where: { id: tenant }, data: { platform_plan_id: planoOriginal } })
  await prisma.platform_plans.deleteMany({ where: { id: { in: limpar.planos } } })
})

describe('dentro da faixa contratada', () => {
  it('nao avisa, e diz quanto ainda cabe', async () => {
    await comPlano({ min: 50, max: 101 })
    await comPlacas(3)

    const r = await usoDoPlano(Number(tenant))
    expect(r.usados).toBe(3)
    expect(r.max_veiculos).toBe(101)
    expect(r.min_veiculos).toBe(50)
    expect(r.estourou).toBe(false)
    expect(r.excedentes).toBe(0)
    expect(r.restantes).toBe(98)
  })

  it('EXATAMENTE no teto ainda nao estourou', async () => {
    // A faixa e "50 a 101": 101 placas e a ultima que CABE. Errar o sinal aqui
    // faria o aviso disparar em todo cliente que preencheu o plano direitinho
    // — e um alarme que acusa quem esta certo e desligado na primeira semana.
    await comPlano({ min: 1, max: 3 })
    await comPlacas(3)

    const r = await usoDoPlano(Number(tenant))
    expect(r.usados).toBe(3)
    expect(r.estourou).toBe(false)
    expect(r.restantes).toBe(0)
  })
})

describe('passou da faixa', () => {
  it('avisa e diz QUANTAS passaram', async () => {
    await comPlano({ min: 1, max: 3 })
    await comPlacas(5)

    const r = await usoDoPlano(Number(tenant))
    expect(r.usados).toBe(5)
    expect(r.estourou).toBe(true)
    expect(r.excedentes).toBe(2)
    // Nunca negativo: "restam -2" nao quer dizer nada na tela.
    expect(r.restantes).toBe(0)
  })

  it('placa CANCELADA nao ocupa vaga', async () => {
    // Mesmo criterio do `veiculos_total` do Dashboard. Contar cancelada faria
    // o aviso acusar estouro por placa que a empresa ja devolveu — e o numero
    // do aviso brigaria com o do painel, na mesma tela.
    await comPlano({ min: 1, max: 3 })
    await comPlacas(3)
    await comPlacas(4, 'cancelado')

    const r = await usoDoPlano(Number(tenant))
    expect(r.usados).toBe(3)
    expect(r.estourou).toBe(false)
  })
})

describe('quando NAO avisar', () => {
  it('empresa sem plano nenhum nao estoura teto nenhum', async () => {
    // Pedir "aumente seu plano" a quem nao tem plano e um alarme sem acao
    // possivel. E ha empresa assim em producao: plano e coluna anulavel.
    await prisma.tenants.update({ where: { id: tenant }, data: { platform_plan_id: null } })
    await comPlacas(9)

    const r = await usoDoPlano(Number(tenant))
    expect(r.usados).toBe(9)
    expect(r.max_veiculos).toBeNull()
    expect(r.estourou).toBe(false)
    expect(r.restantes).toBeNull()
  })

  it('faixa SOB CONSULTA tem rotulo, nao teto', async () => {
    // "Acima de 10.000 placas" nao tem preco de tabela: o `max_veiculos` dela
    // e um rotulo. Tratar como limite acusaria estouro justamente em quem ja
    // esta no maior contrato que existe.
    await comPlano({ min: 10000, max: 10000, sobConsulta: true })
    await comPlacas(4)

    const r = await usoDoPlano(Number(tenant))
    expect(r.sob_consulta).toBe(true)
    expect(r.estourou).toBe(false)
    expect(r.restantes).toBeNull()
    // O numero continua vindo, para a tela poder exibir a faixa contratada.
    expect(r.max_veiculos).toBe(10000)
  })
})
