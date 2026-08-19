// EmailService - envio de email via SMTP usando nodemailer.
// Configuracao por tenant em tenant_integrations tipo='smtp':
//   - url       = host:port  (ex.: smtp.gmail.com:587)  ou apenas host
//   - usuario   = SMTP user
//   - senha     = SMTP password (decifra ENC: prefix)
//   - api_key   = remetente "from" (ex: "RASTOR <noreply@empresa.com>")
//   - config_extra = JSON {"secure":true,"port":465} opcional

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

async function loadConfig(tenantId: bigint): Promise<SmtpConfig | null> {
  const integ = await prisma.tenant_integrations.findFirst({
    where: { tenant_id: tenantId, tipo: 'smtp', status: 'ativo' },
  })
  if (!integ) return null

  const url = (integ.url ?? '').trim()
  if (!url) return null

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
  const from = (integ.api_key ?? user).trim() || user
  if (!user || !pass) return null

  return { host, port, secure, user, pass, from }
}

const transporterCache = new Map<string, Transporter>()

export async function getTransporter(tenantId: bigint): Promise<{ transporter: Transporter; from: string } | null> {
  const cfg = await loadConfig(tenantId)
  if (!cfg) return null
  const cacheKey = `${cfg.host}:${cfg.port}:${cfg.user}`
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
