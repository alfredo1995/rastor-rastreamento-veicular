/**
 * Quem e quem: IMEI, placa, CPF/CNPJ e o id da plataforma nao se repetem.
 *
 * ─── O que esta guarda protege ────────────────────────────────────────
 * A vistoria de 27/08/2026 mediu DUAS colunas de identidade com restricao no
 * banco, em 76 tabelas: `chips.iccid` e `users.email`. Nao havia duplicata
 * nenhuma em producao — a disciplina de codigo tinha funcionado por 403
 * veiculos e 110 clientes — mas nada a garantia.
 *
 * ─── A parte que so um teste de COMPORTAMENTO pega ────────────────────
 * Conferir que o indice existe nao basta, porque a pergunta que importa nao e
 * "ha um unico?" e sim "ele recusa o que precisa recusar?". Um
 * `UNIQUE (tenant_id, placa)` cru existiria, apareceria no catalogo do banco,
 * e ainda assim aceitaria `ABC-1234` ao lado de `ABC1234`.
 *
 * Por isso metade destes testes INSERE de verdade: valor repetido, valor
 * repetido com outra pontuacao, nulo repetido, e o mesmo valor noutra empresa.
 *
 * O teste afirma sobre o SCHEMA EM USO, e nao sobre o arquivo de migracao:
 * migracao que nao rodou nao protege nada, e este projeto ja instalou banco
 * sem metade dos deltas por rodar so o `db push` — que, alias, REMOVE estes
 * indices, porque sao sobre expressao. Ver `prisma/sql/repetiveis/06`.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from './database.js'
import { ehViolacaoDeUnicidade } from './database.js'
import { mensagemDeDuplicado, textoDoAlvo } from '../core/registro-duplicado.js'

const MARCA = 'TESTE_UNICIDADE'

/** Os indices que a migracao criou, e o que cada um impede. */
const ESPERADOS = [
  ['uk_devices_imei', 'devices'],
  ['uk_vehicles_placa', 'vehicles'],
  ['uk_clients_cpf_cnpj', 'clients'],
  ['uk_vehicles_id_traccar', 'vehicles'],
] as const

let tenantId: bigint
let vizinhoId: bigint

interface LinhaIndice { nome: string; tabela: string; definicao: string }

async function indicesDoBanco(): Promise<LinhaIndice[]> {
  return prisma.$queryRaw<LinhaIndice[]>`
    SELECT indexname AS nome, tablename AS tabela, indexdef AS definicao
      FROM pg_indexes
     WHERE schemaname = 'public'
  `
}

async function criarEmpresa(ordem: number): Promise<bigint> {
  const sufixo = String(Date.now()).slice(-8)
  const agora = new Date()
  const t = await prisma.tenants.create({
    data: {
      empresa_nome: `${MARCA} ${sufixo}-${ordem}`,
      cnpj: `92.${sufixo.slice(0, 3)}.${sufixo.slice(3, 6)}/000${ordem}-92`,
      email: `uniq.${sufixo}.${ordem}@unicidade-teste.local`,
      status: 'ativo', plano: 'basico', created_at: agora, updated_at: agora,
    },
  })
  return t.id
}

const agora = () => new Date()

const novoVeiculo = (tenant: bigint, dados: Record<string, unknown>) =>
  prisma.vehicles.create({
    data: { tenant_id: tenant, marca: MARCA, modelo: 'TESTE', status: 'ativo',
      created_at: agora(), updated_at: agora(), ...dados },
  })

const novoCliente = (tenant: bigint, cpfCnpj: string | null) =>
  prisma.clients.create({
    data: { tenant_id: tenant, nome: `${MARCA} CLIENTE`, cpf_cnpj: cpfCnpj,
      status: 'ativo', created_at: agora(), updated_at: agora() },
  })

const novoRastreador = (tenant: bigint, imei: string) =>
  prisma.devices.create({
    data: { tenant_id: tenant, imei, status: 'estoque', created_at: agora(), updated_at: agora() },
  })

/** Executa e devolve o erro, ou null se passou. */
async function recusa(fn: () => Promise<unknown>): Promise<unknown | null> {
  try {
    await fn()
    return null
  } catch (e) {
    return e
  }
}

beforeAll(async () => {
  tenantId = await criarEmpresa(1)
  vizinhoId = await criarEmpresa(2)
})

afterAll(async () => {
  const ids = [tenantId, vizinhoId]
  await prisma.vehicles.deleteMany({ where: { tenant_id: { in: ids } } })
  await prisma.devices.deleteMany({ where: { tenant_id: { in: ids } } })
  await prisma.clients.deleteMany({ where: { tenant_id: { in: ids } } })
  await prisma.tenants.deleteMany({ where: { id: { in: ids } } })
})

describe('os indices existem no banco em uso', () => {
  it('o extrator enxerga — o banco devolveu indices de verdade', async () => {
    // Sem esta afirmacao, uma consulta quebrada devolveria lista vazia e as
    // verificacoes abaixo falhariam por motivo errado.
    const achados = await indicesDoBanco()
    expect(achados.length).toBeGreaterThan(50)
  })

  it.each(ESPERADOS)('%s existe em %s', async (nome, tabela) => {
    const achados = await indicesDoBanco()
    const idx = achados.find((i) => i.nome === nome)
    expect(idx, `${nome} nao existe. Rode 'npm run db:migrar' — 'prisma db push' ` +
      'sozinho NAO aplica prisma/sql/, e ainda REMOVE indice sobre expressao.').toBeDefined()
    expect(idx!.tabela).toBe(tabela)
    expect(idx!.definicao, `${nome} deixou de ser UNIQUE`).toContain('UNIQUE')
  })

  it('todos comecam por tenant_id — unico global vazaria dado entre empresas', async () => {
    const achados = await indicesDoBanco()
    for (const [nome] of ESPERADOS) {
      const def = achados.find((i) => i.nome === nome)?.definicao ?? ''
      // Um unico global responderia "este documento ja existe" para um valor
      // que esta na base de OUTRA empresa: bastaria tentar cadastrar CPFs para
      // descobrir quem e cliente de quem, sem nunca ter acesso ao dado.
      expect(def, `${nome} precisa ser por empresa`).toMatch(/\(\s*tenant_id\s*,/)
    }
  })

  it('os tres de texto comparam o valor NORMALIZADO', async () => {
    const achados = await indicesDoBanco()
    // O indice cru existiria, apareceria no catalogo, e aceitaria ABC-1234 ao
    // lado de ABC1234. A prova de comportamento esta mais abaixo; esta aqui
    // impede que alguem "simplifique" o indice sem rodar aquela.
    for (const nome of ['uk_devices_imei', 'uk_vehicles_placa', 'uk_clients_cpf_cnpj']) {
      const def = achados.find((i) => i.nome === nome)?.definicao ?? ''
      expect(def, `${nome} voltou a comparar a coluna crua`).toContain('regexp_replace')
    }
  })
})

describe('placa', () => {
  it('recusa a mesma placa na mesma empresa', async () => {
    await novoVeiculo(tenantId, { placa: 'UNQ1A11' })
    const erro = await recusa(() => novoVeiculo(tenantId, { placa: 'UNQ1A11' }))
    expect(erro, 'a segunda placa igual entrou').not.toBeNull()
    expect(ehViolacaoDeUnicidade(erro)).toBe(true)
  })

  /** O teste que separa esta entrega de um `UNIQUE` cru. */
  it('recusa a mesma placa com pontuacao diferente', async () => {
    await novoVeiculo(tenantId, { placa: 'UNQ2B22' })
    const erro = await recusa(() => novoVeiculo(tenantId, { placa: 'unq-2b22' }))
    expect(erro, 'ABC-1234 entrou ao lado de ABC1234 — o indice esta comparando o valor cru')
      .not.toBeNull()
  })

  it('mas aceita a mesma placa em OUTRA empresa', async () => {
    await novoVeiculo(tenantId, { placa: 'UNQ3C33' })
    // Duas transportadoras podem atender o mesmo veiculo — e durante uma troca
    // de fornecedor, ao mesmo tempo.
    const erro = await recusa(() => novoVeiculo(vizinhoId, { placa: 'UNQ3C33' }))
    expect(erro, 'unico global barraria cliente novo ate o antigo apagar o registro').toBeNull()
  })

  it('aceita quantos veiculos SEM placa quiser', async () => {
    // 91 dos 403 veiculos em producao nao tem placa: maquina pesada,
    // implemento, equipamento.
    await novoVeiculo(tenantId, { placa: null })
    const erro = await recusa(() => novoVeiculo(tenantId, { placa: null }))
    expect(erro, 'o indice precisa ser parcial: 91 veiculos reais nao tem placa').toBeNull()
  })
})

describe('IMEI e documento', () => {
  it('recusa o mesmo IMEI, com ou sem pontuacao', async () => {
    await novoRastreador(tenantId, '860111222333444')
    expect(await recusa(() => novoRastreador(tenantId, '860111222333444'))).not.toBeNull()
    expect(await recusa(() => novoRastreador(tenantId, '860.111.222.333444'))).not.toBeNull()
  })

  it('recusa o mesmo CPF/CNPJ com e sem mascara', async () => {
    await novoCliente(tenantId, '11222333000181')
    const erro = await recusa(() => novoCliente(tenantId, '11.222.333/0001-81'))
    expect(erro, 'o mesmo CNPJ entrou duas vezes so por causa da mascara').not.toBeNull()
  })

  it('aceita varios clientes SEM documento', async () => {
    // 9 dos 110 clientes em producao nao tem documento.
    await novoCliente(tenantId, null)
    expect(await recusa(() => novoCliente(tenantId, null))).toBeNull()
  })
})

describe('id do aparelho na plataforma', () => {
  /**
   * A duplicata aqui nao gera erro, gera SUMICO: `mapaDeVeiculos` monta um Map
   * com o id da plataforma como chave, e a segunda linha sobrescreve a
   * primeira. Um dos veiculos para de receber posicao, sem log e sem alerta,
   * com o mapa mostrando a ultima posicao conhecida como se fosse atual.
   */
  it('recusa dois veiculos apontando para o mesmo aparelho', async () => {
    await novoVeiculo(tenantId, { placa: 'UNQ4D44', id_traccar: BigInt(987001) })
    const erro = await recusa(() =>
      novoVeiculo(tenantId, { placa: 'UNQ5E55', id_traccar: BigInt(987001) }))
    expect(erro, 'dois veiculos no mesmo aparelho: um deles pararia de receber posicao')
      .not.toBeNull()
  })

  it('aceita veiculo sem vinculo com a plataforma', async () => {
    await novoVeiculo(tenantId, { placa: 'UNQ6F66', id_traccar: null })
    expect(await recusa(() =>
      novoVeiculo(tenantId, { placa: 'UNQ7G77', id_traccar: null }))).toBeNull()
  })
})

describe('a mensagem que o usuario le', () => {
  /**
   * Sem isto a recusa cairia no 500 do middleware e a pessoa leria "Estamos
   * passando por uma instabilidade... acione o suporte tecnico" — esperaria,
   * tentaria de novo e ligaria para o suporte por causa de um campo repetido.
   */
  it('a violacao real vira mensagem sobre o CAMPO, e nao sobre instabilidade', async () => {
    await novoVeiculo(tenantId, { placa: 'UNQ8H88' })
    const erro = await recusa(() => novoVeiculo(tenantId, { placa: 'UNQ8H88' }))
    const msg = mensagemDeDuplicado(erro)

    expect(msg).toContain('placa')
    expect(msg.toLowerCase()).not.toContain('instabilidade')
    // A pessoa digitou com hifen, recebeu "ja existe", e vai encontrar na lista
    // um texto diferente do que digitou. Sem o aviso, conclui que o sistema
    // errou.
    expect(msg, 'a mensagem precisa avisar que pontuacao nao separa um registro do outro')
      .toMatch(/hifen|ponto|maiuscula|digito/i)
  })

  it('restricao desconhecida ainda diz "ja existe", e nomeia a restricao', () => {
    // Ultimo galho: melhor anunciar como duplicata do que como falha do
    // sistema — e o alvo sai junto para quem for investigar.
    const msg = mensagemDeDuplicado({ code: 'P2002', meta: { target: 'coisa_nova_qualquer' } })
    expect(msg).toContain('Ja existe')
    expect(msg).toContain('coisa_nova_qualquer')
  })

  it('entende tambem o formato do MariaDB, que manda a lista de colunas', () => {
    // O projeto roda os dois bancos: tratar so o formato do PostgreSQL faria a
    // mensagem certa aparecer num e sumir no outro.
    const msg = mensagemDeDuplicado({ code: 'P2002', meta: { target: ['tenant_id', 'placa'] } })
    expect(msg).toContain('placa')
  })

  /**
   * A forma que o PostgreSQL REALMENTE devolve para indice sobre expressao,
   * capturada do erro de verdade em 27/08/2026 — e nao inventada. A primeira
   * versao do catalogo indexava pelo NOME do indice e nunca casaria com isto:
   * toda violacao cairia na frase generica, e um teste com alvo sintetico
   * teria passado verde.
   */
  it('entende a definicao de expressao quebrada nas virgulas', () => {
    const alvoReal = [
      'tenant_id',
      'upper(regexp_replace(placa::text',
      "'[^A-Za-z0-9]'::text",
      "''::text",
      "'g'::text))",
    ]
    expect(textoDoAlvo({ meta: { target: alvoReal } })).toContain('placa')
    expect(mensagemDeDuplicado({ code: 'P2002', meta: { target: alvoReal } })).toContain('placa')
  })
})
