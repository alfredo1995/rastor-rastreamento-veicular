import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { env } from '../config/env.js'

/**
 * Para onde o sistema pode fazer requisicao de saida.
 *
 * ─── O ataque que isto fecha ──────────────────────────────────────────
 * Varias URLs de destino vem do BANCO ou do CORPO da requisicao — a URL da
 * plataforma de rastreamento, a do provedor de WhatsApp, a do gateway de SMS,
 * a que o importador de plataformas recebe em `POST /api/migration/read-tables`.
 * Nada conferia para onde elas apontavam.
 *
 * Como a API roda numa rede Docker junto com o banco e o nginx, um admin de
 * qualquer empresa podia gravar `http://mariadb:3306` ou
 * `http://127.0.0.1:3000` e usar o sistema como sonda: a mensagem de erro
 * (recusou / demorou / respondeu) ja diz se a porta esta aberta, e quando a
 * resposta e um JSON o corpo volta inteiro. Pior no caso das integracoes: o
 * `Authorization: Bearer <credencial do tenant>` sai junto, entregando a
 * credencial ao host que o atacante escolheu.
 *
 * O endereco de metadados das nuvens (169.254.169.254) e o caso classico: ele
 * responde sem autenticacao e devolve credencial da instancia.
 *
 * ─── O que fica de fora ───────────────────────────────────────────────
 * A checagem resolve o nome e olha o IP. Entre a resolucao e a conexao, um DNS
 * hostil pode responder outro endereco (DNS rebinding) — fechar isso exigiria
 * conectar no IP ja validado, prendendo o Host no header. Nao esta feito, e
 * fica registrado aqui: o que este modulo garante e que nome que RESOLVE para
 * a rede interna nao passa.
 */

/** Faixas que nunca sao destino legitimo de integracao. */
function ehInterno(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v6 = ip.toLowerCase()
    if (v6 === '::1' || v6 === '::') return true
    // Mapeado de IPv4 (::ffff:10.0.0.1) — checa a parte v4.
    const mapeado = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapeado) return ehInterno(mapeado[1]!)
    if (/^f[cd]/.test(v6)) return true          // unique local, fc00::/7
    if (/^fe[89ab]/.test(v6)) return true        // link-local, fe80::/10
    return false
  }

  const o = ip.split('.').map(Number)
  if (o.length !== 4 || o.some((n) => Number.isNaN(n))) return true  // ilegivel: recusa
  const [a, b] = o as [number, number, number, number]

  if (a === 0) return true                       // 0.0.0.0/8
  if (a === 10) return true                      // 10/8
  if (a === 127) return true                     // loopback
  if (a === 169 && b === 254) return true        // link-local, inclui metadados da nuvem
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true  // CGNAT, 100.64/10
  if (a >= 224) return true                      // multicast e reservado
  return false
}

export class DestinoRecusado extends Error {
  constructor(motivo: string) {
    super(motivo)
    this.name = 'DestinoRecusado'
  }
}

/**
 * Recusa a saida quando o destino nao e legitimo. Lanca `DestinoRecusado`.
 *
 * `HTTP_PERMITIR_REDE_INTERNA=true` desliga a checagem — existe para
 * desenvolvimento contra um servico local, e nao para producao.
 */
export async function exigirDestinoPermitido(url: string): Promise<void> {
  if (env.HTTP_PERMITIR_REDE_INTERNA) return
  await validarDestino(url)
}

/**
 * A checagem em si, separada da chave que a liga.
 *
 * Existe assim porque a suite de testes precisa desligar a trava para apontar
 * o cliente da plataforma para um servidor local — e, se a validacao morasse
 * atras dessa mesma chave, ela ficaria sem teste nenhum justamente por causa
 * disso. Aqui a politica fica na borda e a regra continua verificavel.
 */
async function validarDestino(url: string): Promise<void> {
  let alvo: URL
  try {
    alvo = new URL(url)
  } catch {
    throw new DestinoRecusado('URL invalida.')
  }

  if (alvo.protocol !== 'http:' && alvo.protocol !== 'https:') {
    throw new DestinoRecusado(`Protocolo nao permitido: ${alvo.protocol}`)
  }

  const host = alvo.hostname.replace(/^\[|\]$/g, '')
  if (!host) throw new DestinoRecusado('URL sem host.')

  // Nome de servico da rede do compose (`mariadb`, `api`, `web`) nao tem ponto.
  // Um dominio publico sempre tem. Recusar cedo evita depender do resolvedor.
  if (isIP(host) === 0 && !host.includes('.')) {
    throw new DestinoRecusado(`Host da rede interna: ${host}`)
  }

  if (isIP(host) !== 0) {
    if (ehInterno(host)) throw new DestinoRecusado(`Endereco de rede interna: ${host}`)
    return
  }

  let enderecos: Array<{ address: string }>
  try {
    enderecos = await lookup(host, { all: true })
  } catch {
    throw new DestinoRecusado(`Nao foi possivel resolver o host: ${host}`)
  }

  // TODOS precisam ser externos: um nome que responde com dois enderecos, um
  // publico e um interno, nao pode passar pelo publico.
  for (const e of enderecos) {
    if (ehInterno(e.address)) {
      throw new DestinoRecusado(`O host ${host} aponta para a rede interna (${e.address}).`)
    }
  }
}

/** Exportados para teste: a regra, sem a chave que a liga ou desliga. */
export const _ehInterno = ehInterno
export const _validarDestino = validarDestino
