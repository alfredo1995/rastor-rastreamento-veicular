import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors, HttpError } from '../../core/response.js'
import { httpRequest } from '../../services/http-client.js'
import { env } from '../../config/env.js'
import { situacaoDoModulo, registrarConsumo } from '../precos/precos.service.js'
import { MODULO_POR_CHAVE } from '../precos/precos.catalogo.js'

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

/**
 * A consulta paga, no fornecedor (wdapi2).
 *
 * Toda saida daqui e "deu certo": erro de rede, HTTP fora de 200 e resposta
 * sem dado viram excecao. Quem chama nao precisa reexaminar o resultado antes
 * de registrar o consumo — e registrar consumo de consulta que falhou seria
 * cobrar por resposta que o cliente nao teve.
 */
async function consultarFornecedor(placa: string): Promise<PlateData> {
  if (!env.PLATE_API_TOKEN) {
    throw new HttpError(500, 'Token da API de placas nao configurado. Configure PLATE_API_TOKEN no .env')
  }

  const url = `https://wdapi2.com.br/consulta/${placa}/${env.PLATE_API_TOKEN}`
  const r = await httpRequest('GET', url, {}, [], 15, { verify_tls: true })

  if (r.error) throw new HttpError(500, 'Erro ao consultar API: ' + r.error)
  if (r.http_code !== 200) {
    const corpo = (r.data && typeof r.data === 'object' ? r.data : {}) as PlateData
    const msg = corpo.message ?? `Erro HTTP ${r.http_code}`
    // 429 do fornecedor vai como 429 para quem chamou: e limite de taxa, e a
    // tela precisa distinguir "tente de novo" de "esta placa nao existe".
    throw new HttpError(r.http_code === 429 ? 429 : 422, `Consulta falhou: ${msg}`)
  }

  const data = (r.data && typeof r.data === 'object' ? r.data : null) as PlateData | null
  if (!data || data.message) {
    throw errors.notFound('Placa nao encontrada: ' + (data?.message ?? 'sem resultado'))
  }
  return data
}

/**
 * Confere a franquia de consulta de placa antes de gastar uma no fornecedor.
 *
 * Chamada DEPOIS do cache, de proposito: consulta que o cache respondeu nao
 * vai ao fornecedor e nao custa nada. Cobrar por ela faria a empresa pagar
 * duas vezes pela mesma placa, e o numero da tela nao bateria com a fatura do
 * fornecedor.
 *
 * A franquia gratuita e de 100 por mes, sem contratar nada — ver
 * `franquiaGratuita` em precos.catalogo.ts.
 */
async function conferirFranquia(tenantId: number) {
  const modulo = MODULO_POR_CHAVE.get('consulta_placa')
  if (!modulo) throw new HttpError(500, 'Modulo de consulta de placa ausente do catalogo.')

  const situacao = await situacaoDoModulo(tenantId, modulo)
  if (!situacao.pode_usar) {
    throw new HttpError(422, situacao.mensagem, { modulo: [situacao.motivo] })
  }
  return { situacao, estourou: situacao.uso >= situacao.franquia_total }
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

      // 2. franquia
      const tenantId = req.auth?.tenantId
      if (!tenantId) throw errors.forbidden('Tenant nao definido.')
      const { situacao, estourou } = await conferirFranquia(tenantId)

      // 3. consulta ao fornecedor
      const data = await consultarFornecedor(placa)

      // 4. cache
      await prisma.plate_cache.upsert({
        where: { placa },
        create: { placa, response_json: JSON.stringify(data), created_at: new Date() },
        update: { response_json: JSON.stringify(data), created_at: new Date() },
      })

      // 5. consumo
      //
      // DEPOIS de a consulta ter dado certo. Registrar antes contaria a
      // tentativa que falhou, e o cliente pagaria por resposta que nao teve.
      // `registrarConsumo` nao lanca: perder o registro nao pode derrubar a
      // consulta que ja foi paga ao fornecedor.
      await registrarConsumo(tenantId, 'consulta_placa', { referencia: placa, excedente: estourou })

      success(res, {
        source: 'api',
        placa,
        data,
        fields: extractFields(data),
        consumo: {
          usadas: situacao.uso + 1,
          franquia: situacao.franquia_total,
          excedente: estourou,
        },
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
