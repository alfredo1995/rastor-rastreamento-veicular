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

  it('detecta CPF/CNPJ ja cadastrado', async () => {
    const existente = await prisma.clients.findFirst({
      where: { tenant_id: BigInt(tenantId), cpf_cnpj: { not: null } },
      select: { cpf_cnpj: true },
    })
    if (!existente?.cpf_cnpj) return
    const r = await api.get(
      `/api/clients/check-duplicate?field=cpf_cnpj&value=${encodeURIComponent(existente.cpf_cnpj)}`
    )
    expect(r.status).toBe(200)
    expect(r.json.data.exists).toBe(true)
  })

  it('nao acusa duplicidade para documento inedito', async () => {
    const r = await api.get('/api/clients/check-duplicate?field=cpf_cnpj&value=000.000.000-00')
    expect(r.status).toBe(200)
    expect(r.json.data.exists).toBe(false)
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
