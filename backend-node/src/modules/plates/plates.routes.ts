import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors, HttpError } from '../../core/response.js'
import { httpRequest } from '../../services/http-client.js'
import { env } from '../../config/env.js'

export const platesRouter = Router()
platesRouter.use('/plates', requireAuth, requireTenant)

const lookupSchema = z.object({ placa: z.string().min(1) })

interface PlateData {
  placa?: string
  MARCA?: string
  marca?: string
  MODELO?: string
  modelo?: string
  ano?: string
  anoModelo?: string
  cor?: string
  chassi?: string
  municipio?: string
  uf?: string
  origem?: string
  situacao?: string
  message?: string
  extra?: Record<string, string | undefined>
}

function extractFields(data: PlateData): Record<string, string> {
  const extra = data.extra ?? {}
  let chassi = data.chassi ?? ''
  if (chassi.includes('*') && extra.chassi) chassi = extra.chassi

  const anoFab = extra.ano_fabricacao ?? data.ano ?? ''
  const anoMod = extra.ano_modelo ?? data.anoModelo ?? ''

  return {
    placa: data.placa ?? extra.placa_modelo_novo ?? '',
    marca: data.MARCA ?? data.marca ?? '',
    modelo: data.MODELO ?? data.modelo ?? '',
    ano: anoFab.slice(0, 4),
    ano_fabricacao: anoFab.slice(0, 4),
    ano_modelo: anoMod.slice(0, 4),
    cor: data.cor ?? '',
    chassi,
    tipo_veiculo: extra.tipo_veiculo ?? '',
    combustivel: extra.combustivel ?? '',
    municipio: data.municipio ?? extra.municipio ?? '',
    uf: data.uf ?? extra.uf ?? '',
    origem: data.origem ?? extra.nacionalidade ?? '',
    especie: extra.especie ?? '',
    cilindradas: extra.cilindradas ?? '',
    situacao: data.situacao ?? '',
  }
}

// GET /plates/lookup?placa=ABC1D23 (admin/supervisor)
platesRouter.get(
  '/plates/lookup',
  requireProfile('admin', 'supervisor'),
  async (req, res, next) => {
    try {
      const input = lookupSchema.parse(req.query)
      const placa = input.placa.toUpperCase().replace(/[^A-Z0-9]/g, '')
      if (placa.length < 7) throw errors.unprocessable('Placa invalida. Use o formato AAA0X00 ou AAA9999.')

      // 1. cache
      const cached = await prisma.plate_cache.findUnique({ where: { placa } })
      if (cached) {
        const data = JSON.parse(cached.response_json) as PlateData
        success(res, {
          source: 'cache',
          placa,
          data,
          fields: extractFields(data),
          cached_at: cached.created_at,
        })
        return
      }

      // 2. consulta API
      if (!env.PLATE_API_TOKEN) {
        throw new HttpError(500, 'Token da API de placas nao configurado. Configure PLATE_API_TOKEN no .env')
      }

      const url = `https://wdapi2.com.br/consulta/${placa}/${env.PLATE_API_TOKEN}`
      const r = await httpRequest('GET', url, {}, [], 15, { verify_tls: true })

      if (r.error) throw new HttpError(500, 'Erro ao consultar API: ' + r.error)
      if (r.http_code !== 200) {
        const data = (r.data && typeof r.data === 'object' ? r.data : {}) as PlateData
        const msg = data.message ?? `Erro HTTP ${r.http_code}`
        throw new HttpError(r.http_code === 429 ? 429 : 422, `Consulta falhou: ${msg}`)
      }

      const data = (r.data && typeof r.data === 'object' ? r.data : null) as PlateData | null
      if (!data || data.message) {
        throw errors.notFound('Placa nao encontrada: ' + (data?.message ?? 'sem resultado'))
      }

      // 3. cache
      await prisma.plate_cache.upsert({
        where: { placa },
        create: { placa, response_json: JSON.stringify(data), created_at: new Date() },
        update: { response_json: JSON.stringify(data), created_at: new Date() },
      })

      success(res, {
        source: 'api',
        placa,
        data,
        fields: extractFields(data),
      })
    } catch (e) { next(e) }
  }
)

// GET /plates/saldo (admin)
platesRouter.get('/plates/saldo', requireProfile('admin'), async (_req, res, next) => {
  try {
    if (!env.PLATE_API_TOKEN) throw new HttpError(500, 'Token nao configurado.')
    const r = await httpRequest('GET', `https://wdapi2.com.br/saldo/${env.PLATE_API_TOKEN}`, {}, [], 10, { verify_tls: true })
    success(res, r.data && typeof r.data === 'object' ? r.data : {})
  } catch (e) { next(e) }
})
