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
 * A coordenada de um endereco, ou `null` quando nao da para saber.
 *
 * `null` cobre tres casos diferentes de proposito — endereco incompleto,
 * endereco desconhecido e servico fora do ar —, porque para quem chama os tres
 * terminam igual: grava-se a tentativa e o ponto fica sem mapa.
 */
export async function geocodificar(
  endereco?: string | null, cidade?: string | null, estado?: string | null
): Promise<Coordenada | null> {
  const busca = enderecoParaBusca(endereco, cidade, estado)
  if (!busca) return null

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
        return null
      }
      const lista = r.data as Array<{ lat?: string; lon?: string }> | undefined
      const primeiro = Array.isArray(lista) ? lista[0] : undefined
      const latitude = Number(primeiro?.lat)
      const longitude = Number(primeiro?.lon)
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
      return { latitude, longitude }
    } catch (e) {
      logger.warn({ err: e, busca }, 'geocodificacao falhou')
      return null
    }
  })
}
