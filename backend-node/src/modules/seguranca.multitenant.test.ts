import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../test-support/api.js'
import { criarTenantVizinho, removerTenantVizinho, type TenantVizinho } from '../test-support/dois-tenants.js'
import { itensDa } from '../test-support/contrato-crud.js'
import { prisma } from '../config/database.js'
import { encode } from '../core/jwt.js'

/**
 * Isolamento entre tenants — IDOR / BOLA / Broken Access Control.
 *
 * Cria uma SEGUNDA empresa completa e tenta, com o token da primeira, ler,
 * alterar e apagar os registros dela trocando o id na URL. E o teste que
 * so faz sentido com dois tenants no banco: com um so, qualquer consulta
 * "passa" e o vazamento fica invisivel.
 *
 * As chamadas vao direto na API, sem passar pelo frontend — esconder botao
 * nao e controle de acesso.
 */

let api: ApiDeTeste
let vizinho: TenantVizinho
let tenantA: number

/** Um acesso negado corretamente responde 403 (sem permissao) ou 404 (nao existe para voce). */
const NEGADO = [403, 404]

beforeAll(async () => {
  api = await subirApi()
  await api.autenticar()               // token do tenant A (admin do seed)
  tenantA = await tenantDeTeste()
  vizinho = await criarTenantVizinho() // tenant B, com dados proprios
})

afterAll(async () => {
  await removerTenantVizinho(vizinho)
  await api.encerrar()
})

describe('leitura cruzada entre tenants (IDOR em GET)', () => {
  for (const [recurso, _] of Object.entries({
    clients: 1, vehicles: 1, devices: 1, chips: 1, invoices: 1,
    'service-orders': 1, sellers: 1, installers: 1, expenses: 1,
    plans: 1, 'support-tickets': 1, users: 1,
  })) {
    it(`nao devolve ${recurso} do outro tenant pelo id direto`, async () => {
      const id = vizinho.recursos[recurso]!
      const r = await api.get(`/api/${recurso}/${id}`)
      expect(NEGADO, `GET /api/${recurso}/${id} devolveu ${r.status}`).toContain(r.status)
    })
  }
})

describe('escrita cruzada entre tenants (IDOR em PUT e DELETE)', () => {
  for (const recurso of ['clients', 'vehicles', 'devices', 'invoices', 'service-orders', 'sellers', 'expenses', 'plans']) {
    it(`nao altera ${recurso} do outro tenant`, async () => {
      const id = vizinho.recursos[recurso]!
      const r = await api.put(`/api/${recurso}/${id}`, { nome: 'INVADIDO', descricao: 'INVADIDO' })
      expect(NEGADO, `PUT /api/${recurso}/${id} devolveu ${r.status}`).toContain(r.status)
    })
  }

  it('nao apaga cliente do outro tenant, nem com o corpo valido', async () => {
    // DELETE /clients/:id exige `motivo`. Sem ele a resposta e 422 pela
    // validacao, o que mascara a checagem de autorizacao — entao o teste
    // envia o corpo COMPLETO e valido, para chegar de fato na autorizacao.
    const id = vizinho.recursos.clients!
    const r = await api.chamar('DELETE', `/api/clients/${id}`, {
      body: { motivo_tipo: 'outros', motivo_detalhe: 'tentativa de invasao' },
    })
    expect(NEGADO, `DELETE com corpo valido devolveu ${r.status}`).toContain(r.status)

    const aindaExiste = await prisma.clients.findUnique({ where: { id } })
    expect(aindaExiste, 'o cliente do outro tenant foi APAGADO').not.toBeNull()
  })

  it('DELETE sem corpo nao permite enumerar ids validos', async () => {
    // A validacao do corpo roda ANTES de qualquer consulta ao banco, entao a
    // resposta e a mesma para id do vizinho, id proprio e id inexistente.
    // Isso e desejavel: se os status divergissem, daria para mapear quais ids
    // existem so observando o codigo de retorno.
    const [doVizinho, inexistente, proprio] = await Promise.all([
      api.delete(`/api/clients/${vizinho.recursos.clients}`),
      api.delete('/api/clients/99999999'),
      api.delete('/api/clients/1'),
    ])
    expect(doVizinho.status).toBe(422)
    expect(inexistente.status).toBe(422)
    expect(proprio.status).toBe(422)
    expect(doVizinho.json.message).toBe(inexistente.json.message)
  })
})

describe('vazamento nas listagens', () => {
  for (const recurso of ['clients', 'vehicles', 'devices', 'invoices', 'service-orders', 'sellers', 'expenses']) {
    it(`a listagem de ${recurso} nao inclui registros do outro tenant`, async () => {
      const r = await api.get(`/api/${recurso}?per_page=100`)
      expect(r.status).toBe(200)
      const ids = itensDa(r.json).map((x: any) => String(x?.id))
      expect(ids).not.toContain(String(vizinho.recursos[recurso]))
    })
  }
})

describe('subrecursos e rotas aninhadas', () => {
  it('nao lista veiculos de cliente do outro tenant', async () => {
    const r = await api.get(`/api/clients/${vizinho.recursos.clients}/vehicles`)
    if (r.status === 200) {
      // Se responder 200, ao menos nao pode devolver dado do vizinho.
      expect(itensDa(r.json)).toHaveLength(0)
    } else {
      expect(NEGADO).toContain(r.status)
    }
  })

  it('nao lista faturas de cliente do outro tenant', async () => {
    const r = await api.get(`/api/clients/${vizinho.recursos.clients}/payments`)
    if (r.status === 200) expect(itensDa(r.json)).toHaveLength(0)
    else expect(NEGADO).toContain(r.status)
  })

  it('nao acessa historico de cliente do outro tenant', async () => {
    const r = await api.get(`/api/clients/${vizinho.recursos.clients}/history`)
    if (r.status === 200) expect(itensDa(r.json)).toHaveLength(0)
    else expect(NEGADO).toContain(r.status)
  })

  it('nao calcula encargos de fatura do outro tenant', async () => {
    const r = await api.get(`/api/invoices/${vizinho.recursos.invoices}/calculate`)
    expect(NEGADO).toContain(r.status)
  })
})

describe('tenant forjado no token', () => {
  it('ignora o tenant_id do token — o real vem do banco', async () => {
    // Token do usuario A, mas dizendo pertencer ao tenant B.
    const uA = await prisma.users.findFirst({
      where: { email: 'admin@rastor.com.br' }, select: { id: true },
    })
    const forjado = await encode({
      sub: Number(uA!.id),
      tenant_id: Number(vizinho.tenantId),
      perfil: 'admin',
    })

    const r = await api.get('/api/clients?per_page=100', { token: forjado })
    if (r.status === 200) {
      const ids = itensDa(r.json).map((x: any) => String(x?.id))
      expect(ids, 'o tenant_id do token foi respeitado — vazou dado do outro tenant')
        .not.toContain(String(vizinho.recursos.clients))
    } else {
      expect(NEGADO).toContain(r.status)
    }
  })

  it('usuario do tenant B nao enxerga dados do tenant A', async () => {
    // Caminho inverso: entra como a outra empresa e tenta ler o tenant 1.
    const login = await api.post('/api/auth/login',
      { email: vizinho.email, senha: vizinho.senha }, { token: null })
    expect(login.status, 'usuario do tenant vizinho deveria conseguir logar').toBe(200)
    const tokenB = login.json.data.access_token

    const clienteA = await prisma.clients.findFirst({
      where: { tenant_id: BigInt(tenantA) }, select: { id: true },
    })
    const r = await api.get(`/api/clients/${clienteA!.id}`, { token: tokenB })
    expect(NEGADO, `tenant B leu cliente do tenant A (HTTP ${r.status})`).toContain(r.status)
  })
})

describe('rotas administrativas', () => {
  it('admin de tenant nao acessa a lista de empresas', async () => {
    const r = await api.get('/api/admin/tenants')
    expect(r.status).toBe(403)
  })

  it('admin de tenant nao acessa estatisticas da plataforma', async () => {
    const r = await api.get('/api/admin/stats')
    expect(r.status).toBe(403)
  })

  it('admin de tenant nao altera outra empresa', async () => {
    const r = await api.put(`/api/admin/tenants/${vizinho.tenantId}`, { empresa_nome: 'INVADIDO' })
    expect(r.status).toBe(403)
  })
})
