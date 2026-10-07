import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { tenantDeTeste } from '../../test-support/api.js'
import { prisma } from '../../config/database.js'

/**
 * "O SERVICO RECUSOU" NAO E "O ENDERECO NAO EXISTE".
 *
 * ─── O defeito, medido em producao em 07/10/2026 ──────────────────────
 *
 * A primeira carga das ordens da empresa 66 resolveu 37 enderecos e, a partir
 * dai, tomou **HTTP 429** do Nominatim, seguidamente. O codigo tratava a
 * recusa igual a "nao conheco este endereco": gravava `geocodificado_em` com
 * coordenada nula.
 *
 * `geocodificado_em` e, literalmente, a marca de "ja tentamos, nao tente de
 * novo" — ela existe para o endereco impossivel ("EM FRENTE AO POSTO") nao ser
 * reconsultado para sempre. Com ela gravada por engano, 42 enderecos BONS —
 * "AV. BRASIL, 3455", "AV. COLOMBO, 9727" — ficariam sem mapa PARA SEMPRE, por
 * causa de um minuto de recusa de um servico de terceiro.
 *
 * E o tipo de defeito que nao da erro, nao reprova build e nao aparece em
 * lugar nenhum: so um mapa que nunca mais aparece. Dai este teste.
 *
 * Aqui o geocodificador e dublado — o que se mede e a DECISAO de gravar ou
 * nao, e nao a rede.
 */

const geocodificarEnderecoLivre = vi.fn()
vi.mock('../../services/geocodificacao.js', () => ({
  geocodificarEnderecoLivre: (...a: unknown[]) => geocodificarEnderecoLivre(...a),
  geocodificar: vi.fn(),
  enderecoParaBusca: vi.fn(),
  semComplemento: (s: string) => s,
  semTipoDeLogradouro: (s: string) => s,
}))

const { coordenadasDoAtendimento } = await import('./mapa-do-atendimento.js')

let tenantA: number
let clienteId: bigint

beforeAll(async () => {
  tenantA = await tenantDeTeste()
  const c = await prisma.clients.findFirst({ where: { tenant_id: BigInt(tenantA) }, select: { id: true } })
  if (!c) throw new Error('semente sem cliente')
  clienteId = c.id
})

afterAll(() => { vi.restoreAllMocks() })

describe('quando o geocodificador recusa', () => {
  it('NAO grava nada — nem a marca de "ja tentamos"', async () => {
    geocodificarEnderecoLivre.mockResolvedValueOnce({ coordenada: null, motivo: 'servico_indisponivel' })

    const campos = await coordenadasDoAtendimento(
      { endereco: 'AV. QUE O SERVICO RECUSOU, 429', client_id: clienteId }, tenantA
    )

    // Vazio = a ordem fica sem `geocodificado_em`, e a proxima gravacao (ou a
    // proxima rodada da carga) tenta de novo. Qualquer campo aqui — inclusive
    // `latitude: null` — fecharia a porta para sempre.
    expect(campos).toEqual({})
  })

  it('grava a marca quando o servico RESPONDE que nao conhece o endereco', async () => {
    geocodificarEnderecoLivre.mockResolvedValueOnce({ coordenada: null, motivo: 'nao_encontrado' })

    const campos = await coordenadasDoAtendimento(
      { endereco: 'RUA QUE NAO EXISTE, 1 — EM FRENTE AO POSTO', client_id: clienteId }, tenantA
    )

    expect(campos.latitude).toBeNull()
    expect(campos.longitude).toBeNull()
    // Aqui a marca VAI: insistir num endereco que o servico conhece e nao acha
    // e gastar consulta de um servico limitado a uma por segundo.
    expect(campos.geocodificado_em).toBeInstanceOf(Date)
  })

  it('grava a coordenada quando acha', async () => {
    geocodificarEnderecoLivre.mockResolvedValueOnce({
      coordenada: { latitude: -23.4141509, longitude: -51.9395832 }, motivo: 'achou',
    })

    const campos = await coordenadasDoAtendimento(
      { endereco: 'AV. DUQUE DE CAXIAS, 455', client_id: clienteId }, tenantA
    )

    expect(Number(campos.latitude)).toBeCloseTo(-23.4141509, 6)
    expect(Number(campos.longitude)).toBeCloseTo(-51.9395832, 6)
  })
})
