import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../../test-support/api.js'
import { prisma } from '../../config/database.js'

/**
 * O MRR do painel nao pode contar o cliente anual doze vezes.
 *
 * ─── O defeito, e como ele apareceu ───────────────────────────────────
 *
 * `clients.valor_mensal` MENTE no nome quando o cliente e anual: para ele o
 * campo guarda o valor do ANO. Isso e a convencao que a v6.8.18 fixou, junto
 * com a decisao de que cliente anual recebe UMA fatura por ano — e
 * `faturas-recorrentes` fatura exatamente assim.
 *
 * `GET /reports/strategic` somava os dois juntos. Cada cliente anual entrava no
 * MRR **doze vezes**, e no ARR (que e `mrr * 12`) **cento e quarenta e quatro**.
 *
 * Apareceu em 02/09/2026, quando o cadastro do cliente 102 da empresa 2 foi
 * corrigido para `anual` a pedido do dono — justamente para ele NAO ser cobrado
 * doze vezes. A correcao estava certa e o painel passou a anunciar
 * **R$ 30.132,00** de MRR numa empresa cuja receita mensal de verdade e
 * R$ 4.465,33: os R$ 28.000 da prefeitura sao anuais, ou R$ 2.333,33 por mes.
 *
 * ─── Por que o teste mede o DELTA ─────────────────────────────────────
 *
 * O banco de teste ja tem clientes, e o valor absoluto do MRR depende de quem
 * mais esta la — inclusive do que outras suites criam. Medir antes e depois
 * isola a contribuicao destes dois clientes, e o numero afirmado passa a ser o
 * da REGRA, e nao o do estado do banco.
 *
 * ─── Por que pela ROTA ────────────────────────────────────────────────
 *
 * Porque e a rota que o painel abre. Este projeto ja publicou um modulo inteiro
 * que respondia 403 para todo mundo com 17 testes de regra verdes
 * (`reajuste.routes.ts`, v6.8.34): testar a regra nao testa a porta.
 */

let api: ApiDeTeste
let tenantId: number
let idMensal: bigint
let idAnual: bigint

const VALOR_MENSAL = 100
const VALOR_ANUAL = 1200
/** 100 por mes + 1200 por ano (= 100/mes). O errado seria 100 + 1200. */
const MRR_ESPERADO = 200
const MRR_SE_O_DEFEITO_VOLTAR = 1300

async function mrrEArr(): Promise<{ mrr: number; arr: number }> {
  const r = await api.get('/api/reports/strategic')
  expect(r.status, `GET /reports/strategic devolveu ${r.status}`).toBe(200)
  return {
    mrr: Number(r.json?.data?.mrr_atual ?? 0),
    arr: Number(r.json?.data?.arr_atual ?? 0),
  }
}

beforeAll(async () => {
  api = await subirApi()
  await api.autenticar()
  tenantId = await tenantDeTeste()
})

afterAll(async () => {
  await prisma.clients.deleteMany({ where: { id: { in: [idMensal, idAnual].filter(Boolean) } } })
  api.encerrar()
})

describe('MRR com cliente anual', () => {
  it('conta o anual por um doze avos, e nao doze vezes', async () => {
    const antes = await mrrEArr()

    const agora = new Date()
    const marca = String(Date.now()).slice(-9)
    const base = {
      tenant_id: BigInt(tenantId),
      status: 'ativo' as const,
      created_at: agora,
      updated_at: agora,
    }

    const m = await prisma.clients.create({
      data: { ...base, nome: `MRR MENSAL ${marca}`, valor_mensal: VALOR_MENSAL, periodicidade: 'mensal' },
      select: { id: true },
    })
    idMensal = m.id

    const a = await prisma.clients.create({
      data: { ...base, nome: `MRR ANUAL ${marca}`, valor_mensal: VALOR_ANUAL, periodicidade: 'anual' },
      select: { id: true },
    })
    idAnual = a.id

    const depois = await mrrEArr()
    const delta = Math.round((depois.mrr - antes.mrr) * 100) / 100

    expect(
      delta,
      `o cliente anual entrou no MRR pelo valor do ANO. Esperado ${MRR_ESPERADO}, ` +
      `e ${MRR_SE_O_DEFEITO_VOLTAR} e exatamente o defeito de volta`
    ).toBe(MRR_ESPERADO)
    expect(delta, 'somando valor_mensal sem olhar periodicidade').not.toBe(MRR_SE_O_DEFEITO_VOLTAR)
  })

  /**
   * O ARR e `mrr * 12`, entao o erro do MRR chega aqui MULTIPLICADO: o anual
   * entrava 144 vezes. Afirmado a parte porque um dia alguem pode calcular o
   * ARR por outro caminho, e ai a correcao do MRR nao o alcancaria.
   */
  it('o ARR acompanha, e o anual nao entra 144 vezes', async () => {
    const r = await api.get('/api/reports/strategic')
    const mrr = Number(r.json?.data?.mrr_atual ?? 0)
    const arr = Number(r.json?.data?.arr_atual ?? 0)
    expect(Math.round(arr * 100) / 100).toBe(Math.round(mrr * 12 * 100) / 100)
  })

  /**
   * O criterio tem de ser o MESMO de `ehAnual` — minuscula, sem espaco em
   * volta. Um cadastro com "Anual " (como uma importacao produz) precisa contar
   * igual, senao o painel e a fatura discordam sobre o mesmo cliente.
   */
  it('reconhece a periodicidade escrita com maiuscula e espaco', async () => {
    const antes = await mrrEArr()
    await prisma.clients.update({
      where: { id: idAnual },
      data: { periodicidade: ' Anual ' },
    })
    const depois = await mrrEArr()
    expect(
      Math.round((depois.mrr - antes.mrr) * 100) / 100,
      'a periodicidade nao foi normalizada antes de comparar'
    ).toBe(0)
  })
})
