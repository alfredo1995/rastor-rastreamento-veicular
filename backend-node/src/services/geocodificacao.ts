/**
 * ENDERECO -> COORDENADA, uma vez por endereco.
 *
 * Pedido do dono em 06/10/2026: ver o ponto de instalacao no mapa, na ficha do
 * ponto e dentro da ordem de servico. Desenhar endereco exige coordenada, e o
 * cadastro so tinha texto.
 *
 * ─── Por que no servidor, e nao no navegador ──────────────────────────
 *
 * 1. A CSP do painel so permite `connect-src 'self'`, viacep e brasilapi (ver
 *    `docker/nginx/conf.d/snippets/seguranca.conf`). Geocodificar no navegador
 *    exigiria abrir mais um destino para TODA a aplicacao — e a CSP e o que
 *    impede que um script injetado leve o token embora.
 * 2. O resultado e GRAVADO (`installation_points.latitude/longitude`). Cada
 *    endereco e consultado uma vez na vida, e nao a cada abertura de tela.
 *
 * ─── O servico, e as condicoes dele ───────────────────────────────────
 *
 * Nominatim (OpenStreetMap) e de cortesia e tem regra publicada: no maximo uma
 * consulta por segundo e `User-Agent` que identifique quem chama. As duas
 * estao respeitadas aqui — a fila serializa as chamadas e o cabecalho leva o
 * nome do sistema e o dominio. Quebrar isso faz o IP da VPS ser bloqueado, e
 * quem paga e o cadastro de todo mundo.
 *
 * Erro NUNCA sobe: ponto sem coordenada e um ponto como qualquer outro, so
 * sem mapa. Falhar o cadastro de uma oficina porque um servico de terceiro
 * esta fora do ar seria trocar um problema pequeno por um grande.
 */
import { httpRequest } from './http-client.js'
import { logger } from '../utils/logger.js'

export interface Coordenada {
  latitude: number
  longitude: number
}

const BASE = 'https://nominatim.openstreetmap.org/search'

/**
 * O Nominatim pede no maximo UMA consulta por segundo.
 *
 * A fila e um encadeamento de promessas: cada chamada espera a anterior
 * terminar e mais um segundo. Com isso, importar dez pontos de uma vez leva
 * dez segundos em vez de levar o IP para a lista de bloqueio.
 */
let fila: Promise<unknown> = Promise.resolve()
function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const proxima = fila.then(tarefa)
  fila = proxima.catch(() => undefined).then(() => new Promise((r) => setTimeout(r, 1100)))
  return proxima
}

/** O endereco como o geocodificador entende: rua, cidade, UF, Brasil. */
export function enderecoParaBusca(
  endereco?: string | null, cidade?: string | null, estado?: string | null
): string | null {
  const partes = [endereco, cidade, estado].map((p) => String(p ?? '').trim()).filter(Boolean)
  // Sem cidade, "RUA DAS OFICINAS, 45" existe em meia duzia de municipios e o
  // primeiro resultado seria um palpite — pior que nao ter mapa, porque parece
  // informacao. Exigir dois pedacos e o minimo para a resposta significar algo.
  if (partes.length < 2) return null
  return `${partes.join(', ')}, Brasil`
}

/**
 * POR QUE nao houve coordenada — e nao so "nao houve".
 *
 * ─── O defeito que isto conserta, medido em producao em 07/10/2026 ────
 *
 * A primeira carga das 290 ordens da empresa 66 resolveu 37 enderecos e
 * depois tomou **HTTP 429** do Nominatim, seguidamente. O codigo tratava 429
 * igual a "endereco desconhecido": gravava `geocodificado_em` com coordenada
 * nula. E `geocodificado_em` e exatamente a marca que diz "ja tentamos, nao
 * tente de novo".
 *
 * Resultado: 42 enderecos BONS — "AV. BRASIL, 3455", "AV. COLOMBO, 9727" —
 * ficaram marcados como irresoluveis para sempre, por causa de um minuto de
 * recusa do servico. Nenhum erro, nenhum alarme: so um mapa que nunca mais
 * apareceria naquelas ordens.
 *
 * E o mesmo formato de defeito de [[vigia-que-mede-o-proprio-carimbo]]: duas
 * coisas diferentes com a mesma cara. "Nao existe" e definitivo; "o servico
 * recusou" e temporario, e tem de ser tentado de novo.
 */
export type MotivoDaGeocodificacao =
  /** Achou. */
  | 'achou'
  /** O servico respondeu, e nao conhece este endereco. Nao adianta insistir. */
  | 'nao_encontrado'
  /** 429, 5xx, timeout: o servico nao respondeu. Tentar de novo depois. */
  | 'servico_indisponivel'
  /** Falta cidade — a consulta nem chegou a ser feita. */
  | 'endereco_incompleto'

export interface ResultadoDaGeocodificacao {
  coordenada: Coordenada | null
  motivo: MotivoDaGeocodificacao
}

/** A coordenada de um endereco, com o motivo quando nao ha coordenada. */
export async function geocodificarComMotivo(
  endereco?: string | null, cidade?: string | null, estado?: string | null
): Promise<ResultadoDaGeocodificacao> {
  const busca = enderecoParaBusca(endereco, cidade, estado)
  if (!busca) return { coordenada: null, motivo: 'endereco_incompleto' }

  return naFila(async () => {
    try {
      const url = `${BASE}?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(busca)}`
      const r = await httpRequest('GET', url, {}, [
        // Identificacao exigida pela politica de uso do Nominatim.
        'User-Agent: RASTOR/6.8 (painel.rastor.com.br)',
        'Accept-Language: pt-BR',
      ], 8)
      if (!r.success) {
        logger.warn({ http: r.http_code, busca }, 'geocodificacao nao respondeu')
        return { coordenada: null, motivo: 'servico_indisponivel' as const }
      }
      const lista = r.data as Array<{ lat?: string; lon?: string }> | undefined
      const primeiro = Array.isArray(lista) ? lista[0] : undefined
      const latitude = Number(primeiro?.lat)
      const longitude = Number(primeiro?.lon)
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return { coordenada: null, motivo: 'nao_encontrado' as const }
      }
      return { coordenada: { latitude, longitude }, motivo: 'achou' as const }
    } catch (e) {
      logger.warn({ err: e, busca }, 'geocodificacao falhou')
      return { coordenada: null, motivo: 'servico_indisponivel' as const }
    }
  })
}

/**
 * A coordenada de um endereco, ou `null`.
 *
 * Quem so quer a coordenada usa esta; quem precisa decidir se vale tentar de
 * novo usa `geocodificarComMotivo`. O cadastro de PONTO DE INSTALACAO usa
 * esta: ele e gravado a mao, uma vez, e a pessoa que salva ve o resultado na
 * tela — se nao vier mapa, ela salva de novo.
 */
export async function geocodificar(
  endereco?: string | null, cidade?: string | null, estado?: string | null
): Promise<Coordenada | null> {
  return (await geocodificarComMotivo(endereco, cidade, estado)).coordenada
}

/**
 * ─── ENDERECO ESCRITO POR GENTE, e nao por cadastro ───────────────────
 *
 * O endereco da ORDEM DE SERVICO e texto livre digitado por quem atende o
 * telefone, e vem com a instrucao de campo colada: "AV. DUQUE DE CAXIAS, 455 -
 * EM FRENTE AO POSTO", "AV. COLOMBO, 9727 - PARQUE INDUSTRIAL, GALPAO 4,
 * PROCURAR O ENCARREGADO DA MANUTENCAO".
 *
 * Medido contra o Nominatim em 07/10/2026, com enderecos reais da empresa 66:
 *
 *   "AV. DUQUE DE CAXIAS, 455 - EM FRENTE AO POSTO"  ->  sem resultado
 *   "AV. DUQUE DE CAXIAS, 455"                       ->  -23.4141, -51.9395
 *   "AV. COLOMBO, 9727 - PARQUE INDUSTRIAL, ..."     ->  sem resultado
 *   "AV. COLOMBO, 9727"                              ->  -23.4176, -51.9775
 *
 * Ou seja: o complemento e a diferenca entre ter mapa e nao ter. Nao e detalhe
 * de qualidade — e a funcionalidade inteira para a maioria das ordens.
 */

/**
 * O endereco sem o complemento: fica o logradouro e o numero.
 *
 * Corta no primeiro travessao (` - ` ou ` — `), que e como quem digita separa
 * "onde fica" de "como achar". Depois, se ainda houver virgulas, guarda so os
 * dois primeiros pedacos — rua e numero —, porque o terceiro em diante e
 * bairro, galpao ou recado.
 */
export function semComplemento(endereco: string): string {
  const semTravessao = String(endereco).split(/\s+[-—]\s+/)[0] ?? ''
  const partes = semTravessao.split(',').map((p) => p.trim()).filter(Boolean)
  return partes.slice(0, 2).join(', ')
}

/**
 * O mesmo endereco sem o TIPO do logradouro.
 *
 * Tambem medido: "TRAV. SAO JOAO, 15" nao existe para o Nominatim e "SAO JOAO,
 * 15" existe. A base do OpenStreetMap guarda o nome da via de um jeito so, e
 * abreviacao brasileira ("TRAV.", "R.", "PCA.") raramente bate. Tirar o tipo
 * perde precisao em teoria — na pratica, na mesma cidade, a rua com aquele
 * nome e uma so.
 */
export function semTipoDeLogradouro(endereco: string): string {
  return String(endereco)
    .replace(/^\s*(AV|AVENIDA|R|RUA|TRAV|TRAVESSA|ROD|RODOVIA|PCA|PRACA|AL|ALAMEDA|EST|ESTRADA)\.?\s+/i, '')
    .trim()
}

/**
 * Geocodifica endereco ESCRITO POR GENTE, tentando ate duas formas.
 *
 * A ordem importa e e economica: a primeira tentativa ja vai sem o complemento
 * (que, medido, so atrapalha), e a segunda — sem o tipo do logradouro — so
 * acontece quando a primeira nao achou nada. Endereco bom custa UMA consulta;
 * endereco dificil custa duas, e o Nominatim permite uma por segundo.
 *
 * Nao existe terceira tentativa "so a cidade" de proposito: um pino no centro
 * de Maringa para um endereco que ninguem reconheceu nao e um mapa pior, e um
 * mapa ERRADO — e o tecnico que confia nele vai para o lugar errado. Sem
 * coordenada, a tela diz que nao ha mapa, que e a verdade.
 */
export async function geocodificarEnderecoLivre(
  endereco?: string | null, cidade?: string | null, estado?: string | null
): Promise<ResultadoDaGeocodificacao> {
  const base = semComplemento(String(endereco ?? '').trim())
  if (!base) return { coordenada: null, motivo: 'endereco_incompleto' }

  const primeira = await geocodificarComMotivo(base, cidade, estado)
  // Servico fora do ar nao vira segunda tentativa: insistir com outra forma do
  // mesmo endereco, no mesmo segundo, so aprofunda a recusa — e o 429 do
  // Nominatim ja estava la por volume. Quem chamou decide se tenta de novo
  // mais tarde, e `motivo` e o que permite essa decisao.
  if (primeira.coordenada || primeira.motivo === 'servico_indisponivel') return primeira

  const semTipo = semTipoDeLogradouro(base)
  if (!semTipo || semTipo === base) return primeira
  return geocodificarComMotivo(semTipo, cidade, estado)
}
