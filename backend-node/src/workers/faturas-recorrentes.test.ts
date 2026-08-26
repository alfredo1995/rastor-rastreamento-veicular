/**
 * O gerador de faturas nao cobra doze vezes o devido.
 *
 * ─── O defeito que este arquivo impede ────────────────────────────────
 *
 * A consulta do worker seleciona cliente por `valor_mensal > 0` e, ate
 * 26/08/2026, NUNCA leu `clients.periodicidade`. Gerava mensal para todo
 * mundo — inclusive para quem e anual, cujo `valor_mensal` guarda o valor do
 * ANO. Cobraria DOZE VEZES o devido, todo mes, dos maiores clientes da base.
 * Foi por isso que o worker nasceu desligado.
 *
 * ─── A decisao, tomada pelo dono em 26/08/2026 ────────────────────────
 *
 * **Cliente anual recebe UMA fatura por ano** — e nao doze de um doze avos.
 * A escolha vive na JANELA da consulta: quem e anual so volta a ser faturado
 * depois de 12 meses. Com a janela mensal aplicada ao anual, a fatura de
 * janeiro nao excluiria o cliente em fevereiro, e sairia uma por MES.
 *
 * ─── E a limpeza de dado que veio junto ───────────────────────────────
 *
 * A tese "anual => valor_mensal e o valor do ano" so fechava para UM cliente
 * (a prefeitura: 28.000 / 40 veiculos / 12 = R$ 58,33/veiculo/mes). Nos outros
 * cinco produzia R$ 1,94 por veiculo/mes numa frota de doze — eles estavam com
 * a PERIODICIDADE errada, e foram corrigidos para mensal. Restou um unico
 * cliente anual com valor na base.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

const prismaFalso = {
  $queryRaw: vi.fn(),
  invoices: { create: vi.fn() },
}
const avisos: Array<Record<string, unknown>> = []

vi.mock('../config/database.js', () => ({ prisma: prismaFalso }))
vi.mock('../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn((obj: Record<string, unknown>) => { avisos.push(obj) }),
    error: vi.fn(),
  },
}))
vi.mock('../modules/empresa/empresa.parametros.js', () => ({
  parametros: vi.fn(async () => ({
    gerar_fatura_automatica: 1,
    dias_antecedencia_geracao: 30,
    dia_vencimento_padrao: 10,
    carencia_primeira_fatura_dias: 0,
  })),
}))

const { gerarFaturasDoTenant } = await import('./faturas-recorrentes.js')

/** Um cliente elegivel, com a periodicidade que o teste quiser. */
function cliente(id: bigint, valor: number, periodicidade: string | null) {
  return {
    id, nome: `Cliente ${id}`, valor_mensal: valor, desconto: 0,
    cpf_cnpj: null, telefone: null, created_at: null,
    periodicidade, ja_faturado: 0n,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  avisos.length = 0
  prismaFalso.invoices.create.mockReset().mockResolvedValue({ id: 1n })
})

describe('faturas recorrentes e periodicidade', () => {
  it('GERA para cliente anual — uma fatura, do valor do ano', async () => {
    // Decisao do dono em 26/08/2026: cliente anual recebe UMA fatura por ano.
    // A consulta e quem garante o "por ano" (janela de 12 meses); aqui se
    // prova que ele deixou de ser pulado e que o valor sai inteiro.
    prismaFalso.$queryRaw.mockResolvedValue([cliente(1n, 28000, 'anual')])

    const r = await gerarFaturasDoTenant(2, { manual: true })

    expect(r.geradas).toBe(1)
    expect(prismaFalso.invoices.create.mock.calls[0][0].data.valor).toBe(28000)
    expect(r.adiados_por_periodicidade).toBeUndefined()
  })

  it('a JANELA do anual e de 12 meses, e a do mensal e o mes corrente', async () => {
    // Esta e a diferenca que impede a cobranca doze vezes: com a janela mensal
    // aplicada ao anual, a fatura de janeiro nao excluiria o cliente em
    // fevereiro, e sairia uma de R$ 28.000 por MES.
    prismaFalso.$queryRaw.mockResolvedValue([])
    await gerarFaturasDoTenant(2, { manual: true })

    // O SQL e montado por template tag: os valores viajam no array de
    // parametros. Confere-se que HA duas datas de corte, e que a do anual e
    // cerca de um ano mais velha que a do mensal.
    const params = prismaFalso.$queryRaw.mock.calls[0].slice(1).flat()
    const datas = params.filter((p: unknown): p is Date => p instanceof Date)
    expect(datas.length, 'a consulta precisa de duas datas de corte').toBeGreaterThanOrEqual(2)

    const [maisVelha, maisNova] = [...datas].sort((a, b) => a.getTime() - b.getTime())
    const meses = (maisNova!.getFullYear() - maisVelha!.getFullYear()) * 12
      + (maisNova!.getMonth() - maisVelha!.getMonth())
    expect(meses, 'a janela do anual deve recuar ~12 meses').toBeGreaterThanOrEqual(11)
  })

  it('gera normalmente para mensal, vazio e nulo', async () => {
    prismaFalso.$queryRaw.mockResolvedValue([
      cliente(1n, 100, 'mensal'),
      cliente(2n, 200, ''),
      cliente(3n, 300, null),
    ])

    const r = await gerarFaturasDoTenant(2, { manual: true })

    // Periodicidade em branco e o caso da maioria da base: continuar
    // faturando esses e o comportamento que ja existia e esta certo.
    expect(r.geradas).toBe(3)
    expect(r.adiados_por_periodicidade).toBeUndefined()
  })

  it('lista de PERMISSAO: periodicidade nova fica de fora sozinha', async () => {
    prismaFalso.$queryRaw.mockResolvedValue([
      cliente(1n, 100, 'trimestral'),
      cliente(2n, 100, 'semestral'),
      cliente(3n, 100, 'mensal'),
    ])

    const r = await gerarFaturasDoTenant(2, { manual: true })

    // Com lista de bloqueio, 'trimestral' seria cobrado como mensal ate
    // alguem lembrar de acrescentar mais um `if`.
    expect(r.geradas).toBe(1)
    expect(r.adiados_por_periodicidade).toEqual({ trimestral: 1, semestral: 1 })
  })

  it('nao se deixa enganar por maiuscula nem espaco', async () => {
    prismaFalso.$queryRaw.mockResolvedValue([
      cliente(1n, 100, ' ANUAL '),
      cliente(2n, 100, ' Mensal'),
      cliente(3n, 100, ' TRIMESTRAL '),
    ])

    const r = await gerarFaturasDoTenant(2, { manual: true })

    // Anual e mensal geram; trimestral continua fora, com a marca normalizada.
    expect(r.geradas).toBe(2)
    expect(r.adiados_por_periodicidade).toEqual({ trimestral: 1 })
  })

  it('AVISA quem ficou sem fatura — silencio aqui e receita que nao entra', async () => {
    prismaFalso.$queryRaw.mockResolvedValue([cliente(1n, 28000, 'trimestral')])

    await gerarFaturasDoTenant(2, { manual: true })

    // `warn`, e nao `info`: sao clientes com valor cadastrado que nao foram
    // cobrados. Precisa aparecer para alguem.
    const aviso = avisos.find((a) => a.evento === 'faturas_adiadas_por_periodicidade')
    expect(aviso).toBeDefined()
    expect(aviso?.adiados).toEqual({ trimestral: 1 })
  })
})
