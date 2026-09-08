import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../../test-support/api.js'
import { testarContratoDeListagem, itensDa } from '../../test-support/contrato-crud.js'
import { prisma } from '../../config/database.js'

/**
 * Clientes e o modulo central do CRM: 14 endpoints, e quase todo o resto do
 * sistema referencia um cliente. O contrato comum cobre auth, escopo de tenant
 * e paginacao; abaixo ficam as regras proprias do modulo.
 */

testarContratoDeListagem({ nome: 'clientes', rota: '/api/clients', tabela: 'clients' })

describe('clientes — regras do modulo', () => {
  let api: ApiDeTeste
  let tenantId: number

  beforeAll(async () => {
    api = await subirApi()
    await api.autenticar()
    tenantId = await tenantDeTeste()
  })
  afterAll(() => api.encerrar())

  it('filtra por status', async () => {
    const r = await api.get('/api/clients?status=ativo')
    expect(r.status).toBe(200)
    for (const c of itensDa(r.json) as any[]) {
      if (c.status) expect(c.status).toBe('ativo')
    }
  })

  it('busca por nome encontra o proprio registro', async () => {
    const alvo = await prisma.clients.findFirst({
      where: { tenant_id: BigInt(tenantId) },
      select: { id: true, nome: true },
    })
    if (!alvo) return
    const termo = alvo.nome.split(' ')[0]!
    const r = await api.get(`/api/clients?search=${encodeURIComponent(termo)}`)
    expect(r.status).toBe(200)
    const nomes = (itensDa(r.json) as any[]).map((c) => String(c.nome ?? ''))
    expect(nomes.some((n) => n.toLowerCase().includes(termo.toLowerCase()))).toBe(true)
  })

  /**
   * A CHECAGEM DE DUPLICIDADE, COM O FORMATO QUE A TELA REALMENTE MANDA.
   *
   * O teste que estava aqui lia o CPF **do banco** e o devolvia ao endpoint sem
   * alterar. Ele sempre enviava o formato ARMAZENADO — entao a divergencia era
   * impossivel de detectar por construcao, e ficou verde por meses sobre uma
   * checagem que nunca encontrou nada.
   *
   * O que a tela faz de verdade (`Clients.jsx`): grava com mascara e consulta
   * com `digits`. Sao formatos DIFERENTES, e a comparacao era literal.
   *
   * Ele tambem tinha um `if (!existente) return` — num banco sem cliente com
   * documento, passava sem afirmar nada. A fixture abaixo e criada aqui, entao
   * nao ha caminho em que este teste se satisfaca sem exercitar a regra.
   */
  const DOC_MASCARADO = '555.444.333-22'
  const DOC_DIGITOS = '55544433322'

  async function limparFixtureDeDocumento() {
    await prisma.$executeRaw`
      DELETE FROM clients
       WHERE tenant_id = ${BigInt(tenantId)}
         AND regexp_replace(cpf_cnpj, '[^0-9]', '', 'g') = ${DOC_DIGITOS}
    `
  }

  it('acha o duplicado quando a tela consulta so com digitos', async () => {
    await limparFixtureDeDocumento()
    // Gravado COM mascara, que e como a tela grava.
    await prisma.clients.create({
      data: {
        tenant_id: BigInt(tenantId),
        nome: 'FIXTURE DUPLICIDADE POR FORMATO',
        cpf_cnpj: DOC_MASCARADO,
        status: 'ativo',
      },
    })

    try {
      // Consultado SO COM DIGITOS, que e como a tela consulta.
      const r = await api.get(`/api/clients/check-duplicate?field=cpf_cnpj&value=${DOC_DIGITOS}`)
      expect(r.status).toBe(200)
      expect(
        r.json.data.exists,
        'A checagem nao encontrou um documento que EXISTE. A tela manda so os ' +
          'digitos e o banco guarda com mascara: comparando literal, ela responde ' +
          '"nao ha duplicata" para todo cliente cadastrado pelo painel.',
      ).toBe(true)
    } finally {
      await limparFixtureDeDocumento()
    }
  })

  it('acha o duplicado no sentido inverso — gravado sem mascara, consultado com', async () => {
    await limparFixtureDeDocumento()
    await prisma.clients.create({
      data: {
        tenant_id: BigInt(tenantId),
        nome: 'FIXTURE DUPLICIDADE POR FORMATO INVERSO',
        cpf_cnpj: DOC_DIGITOS,
        status: 'ativo',
      },
    })

    try {
      const r = await api.get(
        `/api/clients/check-duplicate?field=cpf_cnpj&value=${encodeURIComponent(DOC_MASCARADO)}`,
      )
      expect(r.status).toBe(200)
      // A importacao em lote e a sincronizacao gravam sem mascara. Cobrir so um
      // sentido deixaria metade da base fora da checagem.
      expect(r.json.data.exists).toBe(true)
    } finally {
      await limparFixtureDeDocumento()
    }
  })

  it('nao acusa duplicidade para documento inedito', async () => {
    // A guarda contra o oposto: normalizar dos dois lados nao pode virar
    // "acusa tudo". Sem este, trocar a comparacao por um `true` fixo passaria.
    const r = await api.get('/api/clients/check-duplicate?field=cpf_cnpj&value=000.000.000-00')
    expect(r.status).toBe(200)
    expect(r.json.data.exists).toBe(false)
  })

  it('nao acusa o proprio cliente ao editar', async () => {
    await limparFixtureDeDocumento()
    const proprio = await prisma.clients.create({
      data: {
        tenant_id: BigInt(tenantId),
        nome: 'FIXTURE DUPLICIDADE EXCLUDE',
        cpf_cnpj: DOC_MASCARADO,
        status: 'ativo',
      },
    })

    try {
      // Sem `exclude_id`, abrir o proprio cadastro e salvar acusaria o cliente
      // de ser duplicata de si mesmo — e a normalizacao, que agora ENCONTRA o
      // registro, e justamente o que torna esse risco real.
      const r = await api.get(
        `/api/clients/check-duplicate?field=cpf_cnpj&value=${DOC_DIGITOS}&exclude_id=${proprio.id}`,
      )
      expect(r.status).toBe(200)
      expect(r.json.data.exists).toBe(false)
    } finally {
      await limparFixtureDeDocumento()
    }
  })

  it('recusa campo fora do permitido na checagem de duplicidade', async () => {
    const r = await api.get('/api/clients/check-duplicate?field=senha&value=x')
    expect(r.status).toBeGreaterThanOrEqual(400)
  })

  it('404 para cliente inexistente', async () => {
    const r = await api.get('/api/clients/99999999')
    expect(r.status).toBe(404)
  })

  it('recusa criacao sem os campos obrigatorios', async () => {
    const r = await api.post('/api/clients', { telefone: '11999999999' })
    expect(r.status).toBeGreaterThanOrEqual(400)
    expect(r.json.success).toBe(false)
  })

  it('nao aceita id de outro tenant na consulta direta', async () => {
    const outro = await prisma.clients.findFirst({
      where: { tenant_id: { not: BigInt(tenantId) } },
      select: { id: true },
    })
    if (!outro) return
    const r = await api.get(`/api/clients/${outro.id}`)
    expect([403, 404]).toContain(r.status)
  })
})
