import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../test-support/api.js'
import { prisma } from '../config/database.js'

/**
 * Registro do motivo de inativar, excluir e reativar.
 *
 * O painel sempre EXIGIU esse motivo — o botao fica desabilitado sem ele — e
 * ate 19/08/2026 o descartava em ~24 telas: a tela chamava
 * `update(id, { status: 'inativo' })` sem enviar o campo. Quem preenchia
 * acreditava que ficava registrado, e nao ficava.
 *
 * O que estes testes travam:
 *   - motivo enviado num PUT vira linha em `motivos_de_acao`
 *   - motivo enviado num DELETE tambem (o axios so manda corpo no DELETE pela
 *     opcao `data`, e era outro lugar onde o campo se perdia)
 *   - acao que FALHOU nao gera registro — senao o historico contaria coisas
 *     que nao aconteceram
 *   - requisicao sem motivo nao inventa registro
 */

const MARCA = 'TESTE_MOTIVO'

let api: ApiDeTeste
let tenantId: number
let chipId: bigint

const motivosDe = (registroId: bigint) =>
  prisma.motivos_de_acao.findMany({
    where: { entidade: 'chips', registro_id: String(registroId) },
    orderBy: { id: 'desc' },
  })

/**
 * Espera o registro aparecer.
 *
 * A gravacao acontece DEPOIS da resposta, de proposito: antes dela nao se sabe
 * se a acao deu certo, e registrar acao que falhou contaria no historico coisa
 * que nunca aconteceu. O efeito colateral e que o registro nao esta visivel no
 * instante em que o cliente recebe o 200 — por isso o teste espera em vez de
 * ler direto, e nao porque seja "lento".
 */
async function esperarRegistros(registroId: bigint, quantos: number) {
  for (let i = 0; i < 40; i++) {
    const r = await motivosDe(registroId)
    if (r.length >= quantos) return r
    await new Promise((ok) => setTimeout(ok, 25))
  }
  return motivosDe(registroId)
}

beforeAll(async () => {
  api = await subirApi()
  await api.autenticar()
  tenantId = await tenantDeTeste()
})

beforeEach(async () => {
  const agora = new Date()
  const c = await prisma.chips.create({
    data: {
      tenant_id: BigInt(tenantId), iccid: `8955${Date.now()}`.slice(0, 20),
      operadora: MARCA, status: 'disponivel', created_at: agora, updated_at: agora,
    },
  })
  chipId = c.id
  await prisma.motivos_de_acao.deleteMany({ where: { entidade: 'chips' } })
})

afterAll(async () => {
  await prisma.motivos_de_acao.deleteMany({ where: { entidade: 'chips' } })
  await prisma.chips.deleteMany({ where: { operadora: MARCA } })
  await api.encerrar()
})

describe('motivo enviado com a acao', () => {
  it('inativar grava o motivo', async () => {
    const r = await api.put(`/api/chips/${chipId}`, {
      status: 'inativo',
      motivo_tipo: 'inadimplente',
      motivo_detalhe: 'tres faturas em aberto',
    })
    expect(r.status).toBe(200)

    const registros = await esperarRegistros(chipId, 1)
    expect(registros).toHaveLength(1)
    expect(registros[0]!.acao).toBe('inativar')
    expect(registros[0]!.motivo_tipo).toBe('inadimplente')
    expect(registros[0]!.motivo_detalhe).toBe('tres faturas em aberto')
    expect(Number(registros[0]!.tenant_id)).toBe(tenantId)
    expect(registros[0]!.usuario_id).not.toBeNull()
  })

  it('reativar e distinguido de inativar', async () => {
    await api.put(`/api/chips/${chipId}`, { status: 'ativo', motivo_tipo: 'outros' })
    const registros = await esperarRegistros(chipId, 1)
    expect(registros[0]!.acao).toBe('reativar')
  })

  it('excluir grava o motivo — o corpo do DELETE tambem viaja', async () => {
    const r = await api.delete(`/api/chips/${chipId}`, {
      body: { motivo_tipo: 'servicos_cancelados', motivo_detalhe: 'contrato encerrado' },
    })
    expect([200, 204]).toContain(r.status)

    const registros = await esperarRegistros(chipId, 1)
    expect(registros).toHaveLength(1)
    expect(registros[0]!.acao).toBe('excluir')
    expect(registros[0]!.motivo_tipo).toBe('servicos_cancelados')
  })
})

describe('o que NAO deve virar registro', () => {
  it('acao sem motivo nao inventa linha', async () => {
    await api.put(`/api/chips/${chipId}`, { status: 'inativo' })
    await new Promise((ok) => setTimeout(ok, 300))
    expect(await motivosDe(chipId)).toHaveLength(0)
  })

  it('acao que falhou nao entra no historico', async () => {
    // Id inexistente: a resposta e de erro, e o motivo nao pode ser gravado —
    // senao o historico contaria uma inativacao que nunca aconteceu.
    const r = await api.put('/api/chips/99999999', {
      status: 'inativo', motivo_tipo: 'inadimplente',
    })
    expect(r.status).toBeGreaterThanOrEqual(400)

    await new Promise((ok) => setTimeout(ok, 300))
    const registros = await prisma.motivos_de_acao.findMany({
      where: { entidade: 'chips', registro_id: '99999999' },
    })
    expect(registros).toHaveLength(0)
  })
})
