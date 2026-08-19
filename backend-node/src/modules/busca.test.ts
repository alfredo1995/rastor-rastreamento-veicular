import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../test-support/api.js'
import { itensDa } from '../test-support/contrato-crud.js'
import { prisma } from '../config/database.js'

/**
 * A barra de busca, nas duas coisas que ela errava.
 *
 * ─── 1. Maiusculas ────────────────────────────────────────────────────
 * O `contains` do Prisma vira `LIKE '%termo%'`, e os bancos discordam: o
 * MariaDB compara sem diferenciar maiusculas, o PostgreSQL diferencia. No
 * corte de banco de 19/08/2026 a busca de TODAS as listagens passou a exigir a
 * grafia exata, em silencio — a tela nao da erro, so devolve "nenhum
 * resultado" para um nome que existe.
 *
 * E o pior caso e o normal: o cadastro grava em MAIUSCULAS e gente digita em
 * minusculas.
 *
 * ─── 2. Modelos de rastreador ─────────────────────────────────────────
 * Ali a busca nunca chegou ao banco. O schema do zod nao declarava `search`, e
 * o zod descarta chave desconhecida sem reclamar: `?search=X` entrava e sumia.
 * Digitar filtrava nada e a tela nao dizia nada.
 *
 * Os testes rodam contra o banco ATIVO, entao o de maiusculas so tem valor
 * real no PostgreSQL — no MariaDB ele passaria mesmo com o defeito. E de
 * proposito: e a suite em matriz que cobre o par.
 */
describe('barra de busca', () => {
  let api: ApiDeTeste
  let tenantId: number
  const criados: { clientes: bigint[]; modelos: bigint[] } = { clientes: [], modelos: [] }

  // Sufixo unico para nao colidir com o que ja existe no banco de teste.
  const marca = `ZZBUSCA${String(Date.now()).slice(-7)}`

  beforeAll(async () => {
    api = await subirApi()
    await api.autenticar()
    tenantId = await tenantDeTeste()
    const agora = new Date()

    const cliente = await prisma.clients.create({
      data: {
        tenant_id: BigInt(tenantId),
        nome: `${marca} DA SILVA`,   // como o cadastro grava: tudo maiusculo
        status: 'ativo',
        created_at: agora,
        updated_at: agora,
      },
    })
    criados.clientes.push(cliente.id)

    const modelo = await prisma.device_models.create({
      data: {
        tenant_id: BigInt(tenantId),
        nome: `${marca}-V1`,
        fabricante: 'TrackMax',
        status: 'ativo',
        created_at: agora,
        updated_at: agora,
      },
    })
    criados.modelos.push(modelo.id)
  })

  afterAll(async () => {
    await prisma.clients.deleteMany({ where: { id: { in: criados.clientes } } })
    await prisma.device_models.deleteMany({ where: { id: { in: criados.modelos } } })
    await api.encerrar()
  })

  async function buscar(recurso: string, termo: string): Promise<Array<Record<string, unknown>>> {
    const r = await api.get(`/api/${recurso}?search=${encodeURIComponent(termo)}&per_page=100`)
    expect(r.status, `${recurso}?search=${termo}`).toBe(200)
    return itensDa(r.json) as Array<Record<string, unknown>>
  }

  describe('clientes', () => {
    it('acha digitando em MAIUSCULAS', async () => {
      const itens = await buscar('clients', marca)
      expect(itens.map((c) => c.nome)).toContain(`${marca} DA SILVA`)
    })

    it('acha digitando em minusculas — era o que o PostgreSQL nao achava', async () => {
      const itens = await buscar('clients', marca.toLowerCase())
      expect(itens.map((c) => c.nome)).toContain(`${marca} DA SILVA`)
    })

    it('acha digitando com as letras trocadas', async () => {
      const misto = marca.slice(0, 4).toLowerCase() + marca.slice(4)
      const itens = await buscar('clients', misto)
      expect(itens.map((c) => c.nome)).toContain(`${marca} DA SILVA`)
    })

    it('continua separando: termo que nao existe devolve lista vazia', async () => {
      // Sem isto, "acha sempre" passaria nos testes acima por acidente.
      expect(await buscar('clients', `${marca}INEXISTENTE`)).toHaveLength(0)
    })
  })

  describe('modelos de rastreador', () => {
    it('a busca filtra — antes o parametro era descartado em silencio', async () => {
      const itens = await buscar('device-models', marca)
      expect(itens.map((m) => m.nome)).toContain(`${marca}-V1`)
      expect(itens).toHaveLength(1)
    })

    it('acha em minusculas', async () => {
      const itens = await buscar('device-models', marca.toLowerCase())
      expect(itens.map((m) => m.nome)).toContain(`${marca}-V1`)
    })

    it('acha pelo fabricante, e nao so pelo nome', async () => {
      const itens = await buscar('device-models', 'trackmax')
      expect(itens.length).toBeGreaterThan(0)
      expect(itens.map((m) => m.id).map(String)).toContain(String(criados.modelos[0]))
    })

    it('os cartoes contadores nao mudam com a busca', async () => {
      // Eles mostram a distribuicao do cadastro inteiro; se acompanhassem a
      // busca, "TODOS" viraria o numero de resultados e a tela perderia a
      // referencia de quantos existem.
      //
      // A comparacao e contra a contagem SEM busca, e nao contra um numero
      // escolhido a dedo: o teste roda em bancos com cadastros diferentes, e
      // esperar "mais de um" so passava onde ja havia catalogo.
      const semBusca = await api.get('/api/device-models')
      const comBusca = await api.get(`/api/device-models?search=${marca}`)
      expect(Number(comBusca.json.meta.counts.todos)).toBe(Number(semBusca.json.meta.counts.todos))
    })

    it('`%` digitado e procurado como texto, nao como curinga', async () => {
      // `%` sozinho casa com tudo no LIKE: sem escapar, digitar `%` devolveria
      // o catalogo inteiro em vez de "nada encontrado".
      const itens = await buscar('device-models', '%')
      expect(itens).toHaveLength(0)
    })

    it('termo que nao existe devolve lista vazia', async () => {
      expect(await buscar('device-models', `${marca}INEXISTENTE`)).toHaveLength(0)
    })
  })
})
