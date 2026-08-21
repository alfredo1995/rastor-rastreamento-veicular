import { Agent, request } from 'undici'
import { env } from '../config/env.js'
import { logger } from '../utils/logger.js'
import { exigirDestinoPermitido } from './destino-permitido.js'

/**
 * Compativel com api/services/HttpClient.php do PHP.
 *
 * Diferencas: usa undici (HTTP nativo do Node 22) em vez de cURL.
 * Mesma interface: request(method, url, data, headers, timeout, options).
 * options: verify_tls, form, return_headers, cookie, raw_body.
 */

export interface HttpClientOptions {
  verify_tls?: boolean
  form?: boolean
  return_headers?: boolean
  cookie?: string
  /**
   * Corpo enviado tal como esta, sem JSON nem urlencode. Existe para SOAP: o
   * envelope XML e montado por quem chama e nao pode passar por serializacao
   * nenhuma. Quando presente, `data` e ignorado.
   *
   * Aceita `Buffer` desde 21/08/2026, para o multipart do envio de midia no
   * WhatsApp. Um JPEG passado como string vira texto: o Node o reinterpreta em
   * UTF-8 e todo byte fora do ASCII e substituido pelo caractere de
   * substituicao — o arquivo chega corrompido e o gateway responde 200, porque
   * do ponto de vista dele o upload deu certo. Binario tem de trafegar como
   * binario.
   */
  raw_body?: string | Buffer
  /** Content-Type do corpo cru. Ignorado sem `raw_body`. */
  content_type?: string
}

export interface HttpClientResult {
  success: boolean
  http_code: number
  data: unknown
  error?: string
  cookie?: string | null
  headers_raw?: string
}

const dispatchersByVerify = new Map<boolean, Agent>()

function dispatcher(verifyTls: boolean): Agent {
  const cached = dispatchersByVerify.get(verifyTls)
  if (cached) return cached
  const agent = new Agent({
    connect: { rejectUnauthorized: verifyTls, timeout: 10_000 },
  })
  dispatchersByVerify.set(verifyTls, agent)
  return agent
}

export async function httpRequest(
  method: string,
  url: string,
  data: Record<string, unknown> | unknown[] = {},
  headers: string[] = [],
  timeoutSec = 30,
  options: HttpClientOptions = {}
): Promise<HttpClientResult> {
  // Toda saida do sistema passa por aqui, entao e aqui que o destino e
  // conferido: URL de integracao vem do banco, e a do importador vem do corpo
  // da requisicao. Ver services/destino-permitido.ts.
  try {
    await exigirDestinoPermitido(url)
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e)
    logger.warn({ evento: 'destino_recusado', url, motivo }, 'requisicao de saida bloqueada')
    return { success: false, http_code: 0, data: null, error: motivo }
  }

  const verifyTls = options.verify_tls ?? env.HTTP_TLS_VERIFY_DEFAULT
  const asForm = !!options.form
  const returnHeaders = !!options.return_headers
  const cookie = options.cookie

  // Header array (formato PHP) -> objeto
  const headerObj: Record<string, string> = { Accept: 'application/json' }
  for (const h of headers) {
    const idx = h.indexOf(':')
    if (idx > 0) headerObj[h.slice(0, idx).trim()] = h.slice(idx + 1).trim()
  }
  if (cookie) headerObj.Cookie = cookie

  let body: string | Buffer | undefined
  let finalUrl = url

  const verb = method.toUpperCase()
  const hasBody = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb)
  const hasData = data !== null && (Array.isArray(data) ? data.length > 0 : Object.keys(data).length > 0)

  if (hasBody && options.raw_body !== undefined) {
    body = options.raw_body
    headerObj['Content-Type'] = options.content_type ?? 'text/xml; charset=utf-8'
  } else if (hasBody && hasData) {
    if (asForm) {
      body = new URLSearchParams(data as Record<string, string>).toString()
      headerObj['Content-Type'] = 'application/x-www-form-urlencoded'
    } else {
      body = JSON.stringify(data)
      if (!headerObj['Content-Type']) headerObj['Content-Type'] = 'application/json'
    }
  } else if (verb === 'GET' && hasData && !url.includes('?')) {
    finalUrl = url + '?' + new URLSearchParams(data as Record<string, string>).toString()
  }

  try {
    const res = await request(finalUrl, {
      method: verb as 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
      headers: headerObj,
      body,
      bodyTimeout: timeoutSec * 1000,
      headersTimeout: 10_000,
      dispatcher: dispatcher(verifyTls),
    })

    const text = await res.body.text()
    let parsed: unknown = text
    try {
      parsed = JSON.parse(text)
    } catch {
      /* mantem texto cru se nao for JSON */
    }

    const result: HttpClientResult = {
      success: res.statusCode >= 200 && res.statusCode < 300,
      http_code: res.statusCode,
      data: parsed,
    }

    if (returnHeaders) {
      const headerLines: string[] = []
      for (const [k, v] of Object.entries(res.headers)) {
        if (Array.isArray(v)) {
          for (const item of v) headerLines.push(`${k}: ${item}`)
        } else if (v !== undefined) {
          headerLines.push(`${k}: ${v}`)
        }
      }
      result.headers_raw = headerLines.join('\r\n')
      result.cookie = extractCookie(res.headers['set-cookie'])
    }
    return result
  } catch (err) {
    return {
      success: false,
      http_code: 0,
      data: '',
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

function extractCookie(setCookie: string | string[] | undefined): string | null {
  if (!setCookie) return null
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie]
  // Prioriza JSESSIONID (padrao Traccar)
  for (const c of cookies) {
    const m = c.match(/(JSESSIONID=[^;\s]+)/i)
    if (m) return m[1] ?? null
  }
  const first = cookies[0]
  if (!first) return null
  const m = first.match(/^([^;\r\n]+)/)
  return m && m[1] ? m[1].trim() : null
}

/**
 * Normaliza datas para UTC ISO8601 (YYYY-MM-DDTHH:MM:SSZ),
 * formato exigido pela API Traccar.
 */
export function utcIso8601(input?: string | number | Date | null): string {
  if (input == null) return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  let d: Date
  if (input instanceof Date) d = input
  else if (typeof input === 'number') d = new Date(input * 1000)
  else {
    const ts = Date.parse(input)
    if (isNaN(ts)) return ''
    d = new Date(ts)
  }
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}
