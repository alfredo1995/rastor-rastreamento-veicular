/**
 * O ENDERECO DA ORDEM VIRA COORDENADA — para o atendimento NO CLIENTE tambem
 * ter mapa.
 *
 * ─── O que faltava ────────────────────────────────────────────────────
 *
 * Em 06/10/2026 o detalhe da OS ganhou mapa, e a coordenada vinha do PONTO DE
 * INSTALACAO (`installation_points.latitude/longitude`). Ordem atendida no
 * cliente — que e a maioria — mostrava o endereco por escrito e nada mais.
 *
 * O dono apontou isso em 07/10/2026 com dois prints lado a lado: "esta em
 * alguns, mas nao em todos; tem que ficar que nem esse segundo print". E o
 * caso em que o desenho vale MAIS: para a oficina parceira o tecnico ja sabe
 * ir; para "AV. DUQUE DE CAXIAS, 455 — EM FRENTE AO POSTO", nao.
 *
 * ─── De onde sai a consulta ───────────────────────────────────────────
 *
 * O `endereco` da ordem e texto livre e quase nunca traz cidade. Sozinho, ele
 * existe em meia duzia de municipios e o geocodificador devolveria um palpete
 * — por isso `enderecoParaBusca` exige dois pedacos. A cidade e a UF vem do
 * CLIENTE da ordem, que e onde o servico acontece.
 *
 * Sem cliente, ou com cliente sem cidade, nao se consulta nada: fica nulo, a
 * tela diz "sem mapa", e ninguem ve um pino no lugar errado — que e pior que
 * nao ter pino, porque parece informacao.
 *
 * ─── Por que procurar antes de perguntar ──────────────────────────────
 *
 * O Nominatim e de cortesia: uma consulta por segundo, e o IP da VPS paga o
 * preco do abuso. Dez ordens no mesmo cliente tem o mesmo endereco escrito do
 * mesmo jeito, e nao ha razao para perguntar dez vezes. Entao, antes de sair
 * na rede, procura-se outra ordem DA MESMA EMPRESA com o mesmo endereco ja
 * resolvido (indice `idx_service_orders_endereco_geo`). Isso e o que faz a
 * carga inicial das ordens antigas levar minutos em vez de uma hora.
 *
 * A busca e por empresa de proposito, e nao global: endereco e dado de
 * cliente, e atravessar empresa com ele seria vazar por um caminho que nem
 * parece um vazamento. Ver [[fk-nao-protege-multi-empresa]].
 */
import { prisma } from '../../config/database.js'
import { geocodificarEnderecoLivre } from '../../services/geocodificacao.js'

export interface CoordenadasGravaveis {
  latitude?: number | null
  longitude?: number | null
  geocodificado_em?: Date | null
}

/** A cidade e a UF do cliente da ordem — o que completa o endereco escrito. */
async function cidadeDoCliente(
  clientId: bigint | number | null | undefined, tenantId: number
): Promise<{ cidade: string | null; estado: string | null }> {
  if (!clientId) return { cidade: null, estado: null }
  const c = await prisma.clients.findFirst({
    where: { id: BigInt(clientId), tenant_id: BigInt(tenantId) },
    select: { cidade: true, estado: true },
  })
  return { cidade: c?.cidade ?? null, estado: c?.estado ?? null }
}

/**
 * A coordenada que a propria empresa ja resolveu para este endereco, se houver.
 *
 * Exportada para o teste: e ela que impede a carga das ordens antigas de virar
 * uma consulta por ordem.
 */
export async function coordenadaJaConhecida(
  endereco: string, tenantId: number
): Promise<{ latitude: unknown; longitude: unknown } | null> {
  const irma = await prisma.service_orders.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      endereco,
      latitude: { not: null },
      longitude: { not: null },
    },
    select: { latitude: true, longitude: true },
  })
  return irma ?? null
}

/**
 * O que gravar de coordenada ao criar ou editar uma ordem.
 *
 * Devolve `{}` quando nao ha o que mexer — e isso importa: espalhar
 * `latitude: null` num update que nem tocou no endereco apagaria o mapa de uma
 * ordem que ja o tinha.
 *
 * Nada aqui lanca. Ordem sem coordenada e uma ordem normal, so sem mapa;
 * derrubar o cadastro de uma OS porque um servico de terceiro esta fora do ar
 * seria trocar um problema pequeno por um grande.
 */
export interface OrdemAtual {
  endereco: string | null
  client_id: bigint | null
}

type CampoDoMapa = 'endereco' | 'client_id'

/** O que vale agora: o que veio na edicao, ou o que a ordem ja tinha. */
function valorDe(campo: CampoDoMapa, data: Record<string, unknown>, atual?: OrdemAtual): unknown {
  return campo in data ? data[campo] : atual?.[campo]
}

/** A edicao mexeu neste campo? Comparado como texto — a tela manda string. */
function mudou(campo: CampoDoMapa, data: Record<string, unknown>, atual?: OrdemAtual): boolean {
  return campo in data && String(data[campo] ?? '') !== String(atual?.[campo] ?? '')
}

/** Tentamos e nao ha o que achar — que NAO e o mesmo que "nunca tentamos". */
function semCoordenada(): CoordenadasGravaveis {
  return { latitude: null, longitude: null, geocodificado_em: new Date() }
}

/**
 * O que gravar a partir de uma coordenada — venha ela da ordem irma ou do
 * geocodificador. `null` cai em `semCoordenada`, e nao em zero: (0,0) e um
 * lugar de verdade no Golfo da Guine, e pino la parece informacao.
 */
function comCoordenada(c: { latitude: unknown; longitude: unknown } | null): CoordenadasGravaveis {
  if (!c) return semCoordenada()
  return { latitude: Number(c.latitude), longitude: Number(c.longitude), geocodificado_em: new Date() }
}

export async function coordenadasDoAtendimento(
  data: Record<string, unknown>,
  tenantId: number,
  atual?: OrdemAtual
): Promise<CoordenadasGravaveis> {
  // Na EDICAO, so se mexe no mapa quando o endereco (ou o cliente, que da a
  // cidade) mudou. Na CRIACAO nao ha `atual`, e sempre se resolve.
  if (atual && !mudou('endereco', data, atual) && !mudou('client_id', data, atual)) return {}

  const endereco = String(valorDe('endereco', data, atual) ?? '').trim()
  if (!endereco) return semCoordenada()

  const jaConhecida = await coordenadaJaConhecida(endereco, tenantId)
  if (jaConhecida) return comCoordenada(jaConhecida)

  const clientId = valorDe('client_id', data, atual) as bigint | number | null
  const { cidade, estado } = await cidadeDoCliente(clientId, tenantId)
  const r = await geocodificarEnderecoLivre(endereco, cidade, estado)
  // Servico fora do ar NAO e "endereco desconhecido", e a diferenca custou
  // caro em 07/10/2026: a primeira carga tomou 429 do Nominatim e marcou 42
  // enderecos bons como irresoluveis para sempre — `geocodificado_em` e
  // exatamente a marca de "ja tentamos, nao tente de novo". Devolvendo `{}`,
  // a ordem fica sem a marca e a proxima gravacao tenta outra vez.
  if (r.motivo === 'servico_indisponivel') return {}
  return comCoordenada(r.coordenada)
}
