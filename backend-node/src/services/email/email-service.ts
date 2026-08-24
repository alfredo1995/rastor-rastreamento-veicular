// EmailService - envio de email via SMTP usando nodemailer.
// Configuracao por tenant em tenant_integrations tipo='smtp':
//   - url       = host:port  (ex.: smtp.gmail.com:587)  ou apenas host
//   - usuario   = SMTP user
//   - senha     = SMTP password (decifra ENC: prefix)
//   - api_key   = remetente "from" (ex: "RASTOR <noreply@empresa.com>")
//   - config_extra = JSON {"secure":true,"port":465} opcional

import { createHash } from 'node:crypto'
import nodemailer, { Transporter } from 'nodemailer'
import { prisma } from '../../config/database.js'
import { maybeDecrypt } from '../../core/crypto.js'
import { env } from '../../config/env.js'

export interface EmailResult {
  success: boolean
  messageId?: string
  error?: string
}

interface SmtpConfig {
  host: string
  port: number
  secure: boolean
  user: string
  pass: string
  from: string
}

/**
 * Por que a configuracao devolve TAMBEM o que falta.
 *
 * `loadConfig` devolvia `null` para quatro situacoes diferentes — linha
 * inexistente, linha inativa, servidor em branco, usuario ou senha ausentes —
 * e quem chamava so podia dizer "SMTP nao configurado". Numa tela de
 * diagnostico isso e quase inutil: a pessoa acabou de preencher o formulario e
 * a resposta nao diz o que ficou faltando.
 *
 * `faltando` lista NOMES de campo, nunca valores. E o suficiente para a tela
 * apontar o campo e insuficiente para vazar segredo em log ou em resposta.
 */
export interface DiagnosticoSmtp {
  cfg: SmtpConfig | null
  faltando: string[]
}

async function carregarConfig(tenantId: bigint): Promise<DiagnosticoSmtp> {
  const integ = await prisma.tenant_integrations.findFirst({
    where: { tenant_id: tenantId, tipo: 'smtp', status: 'ativo' },
  })
  if (!integ) return { cfg: null, faltando: ['integracao'] }

  const url = (integ.url ?? '').trim()
  if (!url) return { cfg: null, faltando: ['servidor'] }

  // Aceita "host:port" ou "host" (porta vem do config_extra)
  let host = url
  let port = 587
  let secure = false
  if (url.includes(':')) {
    const [h, p] = url.split(':')
    host = (h ?? '').trim()
    if (p) {
      const n = Number(p)
      if (Number.isFinite(n) && n > 0) port = n
    }
  }
  if (port === 465) secure = true

  // Override via config_extra
  try {
    const extra = integ.config_extra ? JSON.parse(integ.config_extra) : null
    if (extra && typeof extra === 'object') {
      if (typeof (extra as Record<string, unknown>).port === 'number') port = (extra as Record<string, unknown>).port as number
      if (typeof (extra as Record<string, unknown>).secure === 'boolean') secure = (extra as Record<string, unknown>).secure as boolean
    }
  } catch { /* ignora json invalido */ }

  const user = integ.usuario ?? ''
  const pass = maybeDecrypt(integ.senha ?? '', env.APP_KEY)

  // `api_key` guarda o REMETENTE, e a rota de integracoes cifra esse campo
  // junto com senha e token (`ENCRYPTED_FIELDS`). Sem decifrar aqui, o `from`
  // sairia como o literal `ENC:...` — e o servidor SMTP recusaria a mensagem,
  // ou ela partiria com remetente ilegivel. O sintoma seria "o e-mail nao
  // chega", sem nada no caminho apontando para um campo cifrado.
  //
  // Estava assim desde que o servico existe e nunca apareceu porque **nenhuma
  // empresa tinha SMTP configurado**: o defeito esperava a primeira.
  const from = maybeDecrypt(integ.api_key ?? '', env.APP_KEY).trim() || user

  const faltando: string[] = []
  if (!user) faltando.push('usuario')
  if (!pass) faltando.push('senha')
  if (faltando.length > 0) return { cfg: null, faltando }

  return { cfg: { host, port, secure, user, pass, from }, faltando: [] }
}

async function loadConfig(tenantId: bigint): Promise<SmtpConfig | null> {
  return (await carregarConfig(tenantId)).cfg
}

const transporterCache = new Map<string, Transporter>()

export async function getTransporter(tenantId: bigint): Promise<{ transporter: Transporter; from: string } | null> {
  const cfg = await loadConfig(tenantId)
  if (!cfg) return null
  // A SENHA entra na chave (como impressao, nunca em claro). Sem ela, trocar a
  // senha na tela e mandar testar reusaria o transporter antigo: o teste
  // passaria com a credencial VELHA e diria que a nova esta boa. Teste que
  // aprova o que nao foi exercitado e o defeito que este projeto mais repete.
  const impressao = createHash('sha256').update(cfg.pass).digest('hex').slice(0, 12)
  const cacheKey = `${cfg.host}:${cfg.port}:${cfg.user}:${impressao}`
  let transporter = transporterCache.get(cacheKey)
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: { user: cfg.user, pass: cfg.pass },
      // Este servico manda texto e HTML montados aqui, nunca anexo. Com as
      // duas travas ligadas, o nodemailer recusa ler arquivo do disco ou
      // buscar URL ao montar a mensagem — entao um `path`/`href` que apareca
      // num anexo por engano, ou por dado de tenant, nao vira leitura de
      // arquivo do servidor nem requisicao de saida.
      disableFileAccess: true,
      disableUrlAccess: true,
    })
    transporterCache.set(cacheKey, transporter)
  }
  return { transporter, from: cfg.from }
}

export async function sendEmail(
  tenantId: bigint,
  to: string,
  subject: string,
  text: string,
  html?: string
): Promise<EmailResult> {
  try {
    const t = await getTransporter(tenantId)
    if (!t) return { success: false, error: 'SMTP nao configurado para este tenant.' }
    const info = await t.transporter.sendMail({
      from: t.from,
      to,
      subject,
      text,
      html: html ?? `<pre style="font-family:Arial,sans-serif;font-size:14px">${text}</pre>`,
    })
    return { success: true, messageId: info.messageId }
  } catch (e: unknown) {
    const err = e as { message?: string }
    return { success: false, error: err.message ?? 'Erro desconhecido no envio.' }
  }
}

export async function isEmailConfigured(tenantId: bigint): Promise<boolean> {
  const cfg = await loadConfig(tenantId)
  return cfg != null
}

export interface ResultadoDoTesteSmtp {
  success: boolean
  message: string
  /** Nomes de campo que faltam. Vazio quando a configuracao esta completa. */
  faltando: string[]
  /** `true` so quando uma mensagem REAL foi aceita pelo servidor. */
  enviou: boolean
}

/**
 * Prova que o SMTP da empresa funciona — e diz em qual altura falhou.
 *
 * ─── Por que ha dois niveis ───────────────────────────────────────────
 * `verify()` abre a conexao e autentica: pega host errado, porta errada, TLS
 * incompativel e senha invalida. Nao pega o que so aparece na hora de mandar —
 * remetente que o servidor recusa (relay negado, dominio nao verificado), que
 * e justamente o defeito que o campo cifrado produzia.
 *
 * Por isso o envio de verdade e OPCIONAL e sob demanda: mandar sempre encheria
 * a caixa de quem so quer conferir a senha, e nunca mandar deixaria a metade
 * mais cara do problema fora do teste. Mesmo criterio ja usado no WhatsApp com
 * provedor sem endpoint de status.
 */
/** Traduz os nomes de campo para uma frase que a tela possa mostrar. */
function explicarFaltas(faltando: string[]): string {
  const comoDizer: Record<string, string> = {
    integracao: 'nao ha servidor de e-mail cadastrado (ou ele esta inativo)',
    servidor: 'falta o endereco do servidor',
    usuario: 'falta o usuario',
    senha: 'falta a senha',
  }
  return faltando.map((f) => comoDizer[f] ?? f).join(' e ')
}

export async function verificarSmtp(tenantId: bigint, destino?: string): Promise<ResultadoDoTesteSmtp> {
  const { cfg, faltando } = await carregarConfig(tenantId)

  if (!cfg) {
    return {
      success: false,
      faltando,
      enviou: false,
      message: `E-mail nao configurado: ${explicarFaltas(faltando)}.`,
    }
  }

  const t = await getTransporter(tenantId)
  if (!t) {
    return { success: false, faltando: [], enviou: false, message: 'Nao foi possivel montar a conexao SMTP.' }
  }

  try {
    await t.transporter.verify()
  } catch (e: unknown) {
    const err = e as { message?: string }
    return {
      success: false,
      faltando: [],
      enviou: false,
      message: `O servidor ${cfg.host}:${cfg.port} recusou a conexao: ${err.message ?? 'erro desconhecido'}`,
    }
  }

  if (!destino) {
    return {
      success: true,
      faltando: [],
      enviou: false,
      message:
        `Conexao e senha OK em ${cfg.host}:${cfg.port} (remetente ${cfg.from}). ` +
        `Para provar o envio, refaca o teste informando um e-mail de destino.`,
    }
  }

  const envio = await sendEmail(
    tenantId,
    destino,
    'RASTOR: teste do servidor de e-mail',
    'Se voce recebeu esta mensagem, o servidor de e-mail da sua empresa esta configurado corretamente no RASTOR.'
  )

  return {
    success: envio.success,
    faltando: [],
    enviou: envio.success,
    message: envio.success
      ? `Mensagem enviada para ${destino} com remetente ${cfg.from}. Confira a caixa de entrada.`
      : `Conexao OK, mas o envio falhou: ${envio.error ?? 'erro desconhecido'}`,
  }
}
