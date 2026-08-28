// Reajuste anual — clausula 12.3 do contrato.
//
// Rotas:
//   GET  /reajustes/preview           o que aconteceria se aplicasse agora
//   GET  /reajustes                   os que ja foram aplicados
//   POST /reajustes/aplicar           aplica nas placas escolhidas
//   GET  /indices                     a serie do indice
//   POST /indices                     grava a variacao de um mes
//
// A regra de negocio vive em `reajuste.ts`; aqui so entra HTTP.

import { Router } from 'express'
import { z } from 'zod'

import { prisma, ehViolacaoDeUnicidade } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { preverReajuste, aplicarReajuste, INDICE_PADRAO } from './reajuste.js'

export const reajusteRouter = Router()

// `admin` e `financeiro`: reajuste muda o que o cliente paga. Supervisor e
// vendedor veem preco, mas nao decidem preco.
reajusteRouter.use('/reajustes', requireAuth, requireTenant, requireProfile('admin', 'financeiro'))
reajusteRouter.use('/indices', requireAuth, requireTenant, requireProfile('admin', 'financeiro'))

/**
 * A empresa da sessao.
 *
 * Le `req.auth.tenantId`, que e onde `requireAuth` grava — e nao `req.tenantId`,
 * que NAO EXISTE. Foi assim que este arquivo nasceu (v6.8.23), e o efeito era
 * total: as cinco rotas do modulo respondiam 403 "Empresa nao identificada" para
 * TODO MUNDO, e a tela de Reajuste Anual nunca mostrou uma linha desde que foi
 * publicada.
 *
 * Nada acusou por dois motivos que valem a pena ficar escritos:
 *
 *  - o TypeScript foi CALADO A MAO. O parametro era um tipo estrutural inventado
 *    aqui (`{ tenantId?: number }`), opcional, e cada chamada vinha com
 *    `tid(req as never)`. O `as never` desliga a verificacao no ponto exato
 *    onde ela pegaria o erro;
 *
 *  - os testes chamam `preverReajuste()` direto, pulando a camada HTTP. Eles
 *    provavam a REGRA e nunca a ROTA, entao a suite ficou verde sobre um modulo
 *    que ninguem conseguia abrir.
 *
 * O mesmo formato dos outros 47 modulos. Divergir daqui foi o defeito.
 */
function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Empresa nao identificada.')
  return req.auth.tenantId
}

const INDICE = z.string().trim().toLowerCase().min(2).max(20)

/** `YYYY-MM`, o mes de competencia. O dia nao entra: a serie e mensal. */
const COMPETENCIA = z.string().regex(/^\d{4}-\d{2}$/, 'use o formato AAAA-MM')

// ─── Previsao ─────────────────────────────────────────────────────────

reajusteRouter.get('/reajustes/preview', async (req, res, next) => {
  try {
    const indice = req.query.indice ? INDICE.parse(req.query.indice) : INDICE_PADRAO
    const p = await preverReajuste(tid(req), { indice })
    success(res, p)
  } catch (e) { next(e) }
})

reajusteRouter.get('/reajustes', async (req, res, next) => {
  try {
    const items = await prisma.reajustes.findMany({
      where: { tenant_id: BigInt(tid(req)) },
      orderBy: [{ vigencia: 'desc' }, { id: 'desc' }],
      take: 500,
    })
    success(res, items)
  } catch (e) { next(e) }
})

// ─── Aplicacao ────────────────────────────────────────────────────────

const APLICAR = z.object({
  // Obrigatorio e nao-vazio DE PROPOSITO: sem ele, um POST sem corpo
  // reajustaria a base inteira. "Aplicar em todas" tem de ser uma lista que
  // alguem montou, e nao a ausencia de um campo.
  vehicle_ids: z.array(z.number().int().positive()).min(1, 'escolha ao menos uma placa'),
  indice: INDICE.optional(),
  observacao: z.string().trim().max(500).optional(),
})

reajusteRouter.post('/reajustes/aplicar', async (req, res, next) => {
  try {
    const body = APLICAR.parse(req.body)
    const usuarioId = (req as { user?: { id?: number } }).user?.id
    const r = await aplicarReajuste(tid(req), body.vehicle_ids, {
      ...(body.indice ? { indice: body.indice } : {}),
      ...(usuarioId ? { usuarioId } : {}),
      ...(body.observacao ? { observacao: body.observacao } : {}),
    })
    success(res, r)
  } catch (e) { next(e) }
})

// ─── A serie do indice ────────────────────────────────────────────────

reajusteRouter.get('/indices', async (req, res, next) => {
  try {
    const indice = req.query.indice ? INDICE.parse(req.query.indice) : INDICE_PADRAO
    const items = await prisma.indices_economicos.findMany({
      where: { indice },
      orderBy: { competencia: 'desc' },
      take: 240,
    })
    success(res, items)
  } catch (e) { next(e) }
})

const NOVO_INDICE = z.object({
  indice: INDICE.default(INDICE_PADRAO),
  competencia: COMPETENCIA,
  // Aceita negativo: deflacao existe, e recusa-la faria a serie mentir sobre
  // o mes em vez de registra-lo.
  variacao_pct: z.number().min(-50).max(50),
  fonte: z.string().trim().max(255).optional(),
})

reajusteRouter.post('/indices', async (req, res, next) => {
  try {
    const body = NOVO_INDICE.parse(req.body)
    const agora = new Date()
    const competencia = new Date(`${body.competencia}-01T00:00:00Z`)

    // Atualiza em vez de recusar: o IBGE revisa numero divulgado, e a serie
    // tem de poder acompanhar. O historico de quem ja foi reajustado nao muda
    // — `reajustes` guarda o acumulado que foi usado no dia.
    const linha = await prisma.indices_economicos.upsert({
      where: { indice_competencia: { indice: body.indice, competencia } },
      update: {
        variacao_pct: body.variacao_pct,
        ...(body.fonte ? { fonte: body.fonte } : {}),
        updated_at: agora,
      },
      create: {
        indice: body.indice, competencia, variacao_pct: body.variacao_pct,
        ...(body.fonte ? { fonte: body.fonte } : {}),
        created_at: agora, updated_at: agora,
      },
    })
    success(res, linha, 'Mes gravado na serie.', 201)
  } catch (e) {
    if (ehViolacaoDeUnicidade(e)) return next(errors.conflict('Esse mes ja esta na serie.'))
    next(e)
  }
})
