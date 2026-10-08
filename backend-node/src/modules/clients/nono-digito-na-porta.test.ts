/**
 * O CELULAR SEM O NONO DIGITO E RECUSADO NA PORTA DO CLIENTE.
 *
 * ─── O prejuizo real, medido em 08/10/2026 ────────────────────────────
 *
 * O campo aceitava qualquer texto de ate vinte caracteres. No banco de
 * producao, no dia em que a regra entrou: **12 clientes** com celular de dez
 * digitos — numero de antes da migracao da Anatel, copiado de cadastro velho —
 * e um com onze digitos sem o 9 na terceira casa (truncado pela mascara
 * antiga). Dois deles sao clientes reais da empresa 2.
 *
 * Nenhum tinha reclamacao aberta, e e esse o ponto: o erro nao volta como erro.
 * Volta como ligacao que nao completa, `wa.me` dizendo que o numero nao existe
 * e cobranca mandada para o vazio — meses depois, como "cliente que sumiu".
 *
 * ─── Por que este arquivo passa pela ROTA ─────────────────────────────
 *
 * `core/telefone.test.ts` ja prova a regra sozinha. Isso nao prova que ela
 * esta LIGADA no cadastro: o zod do cliente podia continuar com
 * `z.string().max(20)` e o teste de unidade ficaria verde igual (ver
 * [[testar-a-regra-nao-testa-a-porta]]). O que o usuario abre e a rota.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../../test-support/api.js'
import { prisma } from '../../config/database.js'

const marca = `NONO${Date.now().toString().slice(-8)}`

/** Celular real de producao, do jeito que estava: dez digitos, sem o 9. */
const CELULAR_SEM_O_9 = '6796638364'
const FIXO = '(41) 3555-0100'

describe('cadastro de cliente · o nono digito', () => {
  let api: ApiDeTeste
  let tenantId: number
  const criados: bigint[] = []

  beforeAll(async () => {
    api = await subirApi()
    await api.autenticar()
    tenantId = await tenantDeTeste()
  })

  afterAll(async () => {
    if (criados.length) await prisma.clients.deleteMany({ where: { id: { in: criados } } })
    api.encerrar()
  })

  async function criar(campos: Record<string, unknown>, sufixo: string) {
    const r = await api.post('/api/clients', { nome: `${marca} ${sufixo}`, ...campos })
    const id = (r.json as { data?: { id?: number | string } })?.data?.id
    if (id) criados.push(BigInt(id))
    return r
  }

  it('recusa o celular de dez digitos, e diz o que falta', async () => {
    const r = await criar({ telefone: CELULAR_SEM_O_9 }, 'SEM 9')
    expect(r.status, 'o cadastro aceitou um celular que nao completa chamada').toBe(422)
    // A mensagem precisa dizer o que a pessoa faz a seguir: "Dados invalidos"
    // manda ela adivinhar qual dos quatro campos de telefone esta errado.
    expect(JSON.stringify(r.json)).toMatch(/NOVE digitos/i)
  })

  it('recusa tambem no WhatsApp, e nomeia esse campo', async () => {
    const r = await criar({ whatsapp: CELULAR_SEM_O_9 }, 'SEM 9 WPP')
    expect(r.status).toBe(422)
    expect(JSON.stringify(r.json)).toContain('WhatsApp')
  })

  it('recusa na EDICAO — e o que tira do banco os 12 que ja estao la', async () => {
    /*
     * O ciclo que faz o defeito se sustentar: a ficha abre, a pessoa mexe
     * noutro campo, o Salvar manda o telefone de volta e o numero ruim se
     * regrava. Monto a situacao pelo BANCO, como ela existe em producao, fora
     * do alcance da rota.
     */
    const criado = await prisma.clients.create({
      data: { tenant_id: BigInt(tenantId), nome: `${marca} JA NO BANCO`, telefone: CELULAR_SEM_O_9 },
    })
    criados.push(criado.id)

    const r = await api.put(`/api/clients/${criado.id}`, { telefone: CELULAR_SEM_O_9 })
    expect(r.status, 'o Salvar regravou o numero incompleto — o ciclo continua aberto').toBe(422)

    const depois = await prisma.clients.findUniqueOrThrow({ where: { id: criado.id } })
    expect(depois.telefone, 'a recusa nao pode ter mexido no dado').toBe(CELULAR_SEM_O_9)

    // E o conserto passa: o numero com o 9 entra normalmente.
    const ok = await api.put(`/api/clients/${criado.id}`, { telefone: '67996638364' })
    expect(ok.status).toBe(200)
  })

  it('o FIXO de dez digitos passa — a recusa nao pode ser "tem dez digitos"', async () => {
    const r = await criar({ telefone: FIXO, telefone_fixo: FIXO }, 'FIXO')
    expect(r.status, 'a recusa esta larga demais e bloqueou o telefone de empresa').toBe(201)
  })

  it('o celular inteiro e o campo vazio passam', async () => {
    expect((await criar({ whatsapp: '(44) 99998-0053' }, 'CELULAR OK')).status).toBe(201)
    expect((await criar({ telefone: '' }, 'VAZIO')).status).toBe(201)
  })
})
