import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../../test-support/api.js'
import { itensDa } from '../../test-support/contrato-crud.js'
import { chaveDoGrupo, GRUPO_VAZIO } from './devices.service.js'
import { prisma } from '../../config/database.js'

/**
 * O teste de unidade cobre o agrupamento em memoria. O que ele nao alcanca e a
 * traducao do grupo em consulta: `AND` de condicoes, `in` com as variantes,
 * ramo separado para o nulo. Ali um erro nao quebra nada — apenas devolve
 * MENOS registros do que a propria contagem prometeu, em silencio.
 *
 * Entao a verificacao aqui e sempre a mesma: o numero que o seletor exibe tem
 * de ser o numero de linhas que a listagem devolve ao escolher aquela opcao.
 */

interface Grupo {
  chave: string
  rotulo: string
  total: number
  variantes: string[]
  temNulo: boolean
}

describe('rastreadores — filtro por fabricante e modelo', () => {
  let api: ApiDeTeste
  let tenantId: number

  beforeAll(async () => {
    api = await subirApi()
    await api.autenticar()
    tenantId = await tenantDeTeste()
  })
  afterAll(() => api.encerrar())

  async function facets(query = ''): Promise<{ fabricantes: Grupo[]; modelos: Grupo[] }> {
    const r = await api.get(`/api/devices/facets${query}`)
    expect(r.status).toBe(200)
    return r.json.data
  }

  it('responde as opcoes dos dois seletores', async () => {
    const f = await facets()
    expect(Array.isArray(f.fabricantes)).toBe(true)
    expect(Array.isArray(f.modelos)).toBe(true)
  })

  it('as opcoes somam o total de rastreadores do tenant', async () => {
    // Nenhum aparelho pode ficar de fora de todo grupo: o que nao aparece em
    // nenhuma opcao e invisivel para quem so usa o filtro.
    const noBanco = await prisma.devices.count({ where: { tenant_id: BigInt(tenantId) } })
    const f = await facets()
    for (const campo of ['fabricantes', 'modelos'] as const) {
      const soma = f[campo].reduce((s, g) => s + g.total, 0)
      expect(soma, campo).toBe(noBanco)
    }
  })

  it('filtrar por um grupo devolve exatamente a contagem que ele anunciou', async () => {
    const f = await facets()
    for (const campo of ['fabricante', 'modelo'] as const) {
      const grupos = campo === 'fabricante' ? f.fabricantes : f.modelos
      for (const g of grupos) {
        const r = await api.get(`/api/devices?${campo}=${encodeURIComponent(g.chave)}&per_page=1`)
        expect(r.status, `${campo}=${g.chave}`).toBe(200)
        expect(r.json.meta?.total, `${campo}=${g.rotulo}`).toBe(g.total)
      }
    }
  })

  it('so devolve registro que pertence mesmo ao grupo escolhido', async () => {
    const f = await facets()
    const alvo = f.fabricantes.find((g) => g.chave !== GRUPO_VAZIO && g.total > 0)
    if (!alvo) return
    const r = await api.get(`/api/devices?fabricante=${encodeURIComponent(alvo.chave)}&per_page=100`)
    const itens = itensDa(r.json) as Array<{ fabricante: string | null }>
    expect(itens.length).toBeGreaterThan(0)
    for (const d of itens) {
      expect(chaveDoGrupo(d.fabricante), String(d.fabricante)).toBe(alvo.chave)
    }
  })

  it('o grupo dos sem valor traz so os sem valor', async () => {
    const f = await facets()
    const vazio = f.fabricantes.find((g) => g.chave === GRUPO_VAZIO)
    if (!vazio) return
    const r = await api.get(`/api/devices?fabricante=${GRUPO_VAZIO}&per_page=100`)
    expect(r.json.meta?.total).toBe(vazio.total)
    for (const d of itensDa(r.json) as Array<{ fabricante: string | null }>) {
      expect(chaveDoGrupo(d.fabricante)).toBe('')
    }
  })

  it('combina os dois seletores em vez de um anular o outro', async () => {
    const f = await facets()
    const fab = f.fabricantes.find((g) => g.chave !== GRUPO_VAZIO)
    if (!fab) return

    // Modelos JA no recorte do fabricante escolhido: e o que a tela mostra
    // depois de escolher o fabricante.
    const dentro = await facets(`?fabricante=${encodeURIComponent(fab.chave)}`)
    const somaDosModelos = dentro.modelos.reduce((s, g) => s + g.total, 0)
    expect(somaDosModelos).toBe(fab.total)

    const mod = dentro.modelos[0]
    if (!mod) return
    const r = await api.get(
      `/api/devices?fabricante=${encodeURIComponent(fab.chave)}&modelo=${encodeURIComponent(mod.chave)}&per_page=100`
    )
    expect(r.json.meta?.total).toBe(mod.total)
    for (const d of itensDa(r.json) as Array<{ fabricante: string | null; modelo: string | null }>) {
      expect(chaveDoGrupo(d.fabricante)).toBe(fab.chave)
      expect(chaveDoGrupo(d.modelo)).toBe(mod.chave)
    }
  })

  it('a lista de fabricantes nao encolhe ao escolher um fabricante', async () => {
    // Sem isto o seletor viraria uma armadilha: escolhido um valor, os demais
    // sumiriam da lista e nao haveria como trocar sem limpar o filtro.
    const todos = await facets()
    const fab = todos.fabricantes.find((g) => g.chave !== GRUPO_VAZIO)
    if (!fab) return
    const depois = await facets(`?fabricante=${encodeURIComponent(fab.chave)}`)
    expect(depois.fabricantes.map((g) => g.chave).sort()).toEqual(
      todos.fabricantes.map((g) => g.chave).sort()
    )
  })

  it('grupo inexistente devolve vazio, e nao a lista inteira', async () => {
    const r = await api.get('/api/devices?fabricante=NAOEXISTEESTEGRUPO123&per_page=10')
    expect(r.status).toBe(200)
    expect(r.json.meta?.total).toBe(0)
    expect(itensDa(r.json)).toHaveLength(0)
  })

  it('o filtro convive com a busca em vez de substitui-la', async () => {
    const f = await facets()
    const fab = f.fabricantes.find((g) => g.chave !== GRUPO_VAZIO)
    if (!fab) return
    const primeiro = await api.get(`/api/devices?fabricante=${encodeURIComponent(fab.chave)}&per_page=1`)
    const item = (itensDa(primeiro.json) as Array<{ imei: string }>)[0]
    if (!item?.imei) return

    const r = await api.get(
      `/api/devices?fabricante=${encodeURIComponent(fab.chave)}&search=${encodeURIComponent(item.imei)}&per_page=10`
    )
    expect(r.status).toBe(200)
    const itens = itensDa(r.json) as Array<{ imei: string; fabricante: string | null }>
    expect(itens.length).toBeGreaterThan(0)
    for (const d of itens) {
      expect(chaveDoGrupo(d.fabricante)).toBe(fab.chave)
    }
  })

  it('nao vaza rastreador de outro tenant para as opcoes', async () => {
    const f = await facets()
    const soma = f.fabricantes.reduce((s, g) => s + g.total, 0)
    const doTenant = await prisma.devices.count({ where: { tenant_id: BigInt(tenantId) } })
    const total = await prisma.devices.count()
    expect(soma).toBe(doTenant)
    if (total > doTenant) expect(soma).toBeLessThan(total)
  })
})
