/**
 * O gerador de faturas nao cobra doze vezes o devido.
 *
 * ─── O defeito que este arquivo impede ────────────────────────────────
 *
 * A consulta do worker seleciona cliente por `valor_mensal > 0` e, ate
 * 26/08/2026, NUNCA leu `clients.periodicidade`. Em producao, 12 dos clientes
 * com valor estao marcados como `anual`, e para eles `valor_mensal` guarda o
 * valor do ANO — a aritmetica de uma prefeitura confirma:
 * R$ 28.000 / 40 veiculos / 12 = R$ 58,33/mes, o mesmo que os clientes de um
 * veiculo pagam.
 *
 * Ligado como estava, o worker geraria fatura mensal do valor anual, todo mes,
 * para os maiores clientes da base. Foi por isso que ele nasceu desligado.
 *
 * A correcao nao ESCOLHE a regra do cliente anual — isso e decisao comercial,
 * e as duas leituras sao defensaveis. Ela impede o palpite: quem o worker nao
 * sabe faturar sai sem cobranca e COM registro.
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
  it('NAO gera fatura para cliente anual — o defeito de 26/08/2026', async () => {
    prismaFalso.$queryRaw.mockResolvedValue([cliente(1n, 28000, 'anual')])

    const r = await gerarFaturasDoTenant(2, { manual: true })

    // O ponto inteiro: antes desta guarda, sairia uma fatura de R$ 28.000
    // TODO MES para um contrato que vale R$ 28.000 no ANO.
    expect(prismaFalso.invoices.create).not.toHaveBeenCalled()
    expect(r.geradas).toBe(0)
    expect(r.adiados_por_periodicidade).toEqual({ anual: 1 })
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
    ])

    const r = await gerarFaturasDoTenant(2, { manual: true })

    expect(r.geradas).toBe(1)
    expect(r.adiados_por_periodicidade).toEqual({ anual: 1 })
  })

  it('AVISA quem ficou sem fatura — silencio aqui e receita que nao entra', async () => {
    prismaFalso.$queryRaw.mockResolvedValue([cliente(1n, 28000, 'anual')])

    await gerarFaturasDoTenant(2, { manual: true })

    // `warn`, e nao `info`: sao clientes com valor cadastrado que nao foram
    // cobrados. Precisa aparecer para alguem.
    const aviso = avisos.find((a) => a.evento === 'faturas_adiadas_por_periodicidade')
    expect(aviso).toBeDefined()
    expect(aviso?.adiados).toEqual({ anual: 1 })
  })
})
