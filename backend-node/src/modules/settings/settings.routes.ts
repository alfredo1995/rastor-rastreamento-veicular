import { Router } from 'express'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import multer from 'multer'
import crypto from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'

export const settingsRouter = Router()
settingsRouter.use('/settings', requireAuth, requireTenant, requireProfile('admin'))

// Storage para upload de logos. UPLOADS_DIR fica num volume Docker
// dedicado (rastor_uploads) montado em /app/storage/uploads no container.
// O nginx web serve /uploads/ direto desse volume, sem passar pelo Node.
const UPLOADS_DIR = process.env.UPLOADS_DIR ?? '/app/storage/uploads'
const LOGOS_DIR = path.join(UPLOADS_DIR, 'logos')
fs.mkdirSync(LOGOS_DIR, { recursive: true })

const ALLOWED_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/svg+xml': '.svg',
  'image/webp': '.webp',
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME[file.mimetype]) cb(null, true)
    else cb(new Error('Formato nao permitido. Use png, jpg, svg ou webp.'))
  },
})

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

const ALLOWED = [
  'timezone', 'moeda', 'dias_bloqueio', 'dias_notificacao',
  'texto_contrato', 'texto_fatura', 'texto_fatura_atraso',
  'texto_bot_whatsapp', 'bot_whatsapp_ativo',
  'hora_inicio_disparo', 'hora_fim_disparo',
  'chave_pix', 'pix_tipo', 'pix_beneficiario',
  'juros_atraso', 'multa_atraso',
  'empresa_nome', 'empresa_nome_fantasia', 'empresa_cnpj',
  'empresa_ie', 'empresa_im',
  'empresa_cpf_responsavel', 'empresa_responsavel',
  'empresa_email', 'empresa_email_financeiro',
  'empresa_telefone', 'empresa_whatsapp',
  'empresa_site', 'empresa_logo_url',
  'empresa_cep', 'empresa_endereco', 'empresa_numero',
  'empresa_complemento', 'empresa_bairro',
  'empresa_cidade', 'empresa_uf', 'empresa_pais',
  'google_analytics_id', 'google_tag_manager_id',
  'facebook_pixel_id', 'link_afiliado', 'newsletter_ativo',
] as const

const updateSchema = z.object(
  Object.fromEntries(ALLOWED.map((f) => [f, z.unknown().optional()])) as Record<string, z.ZodType<unknown>>
)

async function ensureExists(tenantId: bigint): Promise<void> {
  // SQL bruto evita drift entre schema Prisma e o banco real (algumas
  // colunas declaradas no schema podem nao existir nesta instalacao,
  // o que faz prisma.create() falhar mesmo passando so 3 campos).
  const existing = await prisma.$queryRaw<Array<{ id: bigint }>>`
    SELECT id FROM tenant_settings WHERE tenant_id = ${tenantId} LIMIT 1
  `
  if (!existing.length) {
    await prisma.$executeRaw`
      INSERT INTO tenant_settings (tenant_id, created_at, updated_at)
      VALUES (${tenantId}, NOW(), NOW())
    `
  }
}

settingsRouter.get('/settings', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    await ensureExists(tenantId)
    const settings = await prisma.tenant_settings.findFirst({ where: { tenant_id: tenantId } })
    success(res, settings)
  } catch (e) { next(e) }
})

settingsRouter.put('/settings', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const input = updateSchema.parse(req.body ?? {})

    const data: Prisma.tenant_settingsUncheckedUpdateInput = { updated_at: new Date() }
    let hasFields = false
    for (const f of ALLOWED) {
      if (f in input && input[f] !== undefined) {
        ;(data as Record<string, unknown>)[f] = input[f] as unknown
        hasFields = true
      }
    }
    if (!hasFields) throw errors.unprocessable('Nenhum campo para atualizar.')

    await ensureExists(tenantId)
    await prisma.tenant_settings.updateMany({ where: { tenant_id: tenantId }, data })

    const settings = await prisma.tenant_settings.findFirst({ where: { tenant_id: tenantId } })
    success(res, settings, 'Configuracoes atualizadas.')
  } catch (e) { next(e) }
})

// POST /api/settings/logo - upload do logo da empresa (white-label)
// Form-data: logo=<file>. Retorna { url } e atualiza tenant_settings.empresa_logo_url
settingsRouter.post('/settings/logo', upload.single('logo'), async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const file = req.file
    if (!file) throw errors.unprocessable('Arquivo "logo" nao enviado.')

    const ext = ALLOWED_MIME[file.mimetype] ?? '.bin'
    // Hash inclui tenant_id + secret + ext + conteudo, para nome opaco e
    // cache-bust automatico em re-uploads.
    const hash = crypto.createHash('sha256')
      .update(String(tenantId))
      .update(file.buffer)
      .digest('hex')
      .slice(0, 16)
    const filename = `${tenantId}-${hash}${ext}`
    const filepath = path.join(LOGOS_DIR, filename)

    // Remove logos antigos do mesmo tenant para nao acumular lixo
    try {
      for (const f of fs.readdirSync(LOGOS_DIR)) {
        if (f.startsWith(`${tenantId}-`) && f !== filename) {
          fs.unlinkSync(path.join(LOGOS_DIR, f))
        }
      }
    } catch { /* ignora erros de cleanup */ }

    fs.writeFileSync(filepath, file.buffer)
    const url = `/uploads/logos/${filename}`

    await ensureExists(tenantId)
    await prisma.tenant_settings.updateMany({
      where: { tenant_id: tenantId },
      data: { empresa_logo_url: url, updated_at: new Date() },
    })

    success(res, { url, size: file.size, mime: file.mimetype }, 'Logo atualizado.')
  } catch (e) { next(e) }
})

// DELETE /api/settings/logo - remove logo do tenant
settingsRouter.delete('/settings/logo', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))

    try {
      for (const f of fs.readdirSync(LOGOS_DIR)) {
        if (f.startsWith(`${tenantId}-`)) fs.unlinkSync(path.join(LOGOS_DIR, f))
      }
    } catch { /* ignora */ }

    await prisma.tenant_settings.updateMany({
      where: { tenant_id: tenantId },
      data: { empresa_logo_url: null, updated_at: new Date() },
    })

    success(res, { url: null }, 'Logo removido.')
  } catch (e) { next(e) }
})
