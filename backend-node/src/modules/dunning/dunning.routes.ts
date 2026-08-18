// Regua de Cobranca (Dunning) - configuracao + execucao + log.
//
// Modelo:
//   dunning_rules      = N reguas por tenant; uma marcada is_default=1
//   dunning_steps      = passos da regua (ordem, dias_offset, canal, acao,
//                        mensagem com variaveis)
//   dunning_executions = log de cada acao executada por invoice
//
// Worker: GET/POST /dunning/run percorre invoices pendentes do tenant,
// calcula dias_offset relativo ao vencimento, e para cada passo cuja
// "janela" foi atingida e ainda nao foi executado pra essa invoice,
// registra em dunning_executions com status=simulado (sem disparo real
// pra evitar custo). Plug-in real (WhatsApp, email) e proxima iteracao.

import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma, sql } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { TraccarClientFactory } from '../../services/tracking/traccar-client-factory.js'
import { runWorker } from './dunning.worker.js'
import { inicioDoMes, hojeComoDia } from '../../core/dates.js'

export const dunningRouter = Router()
dunningRouter.use('/dunning', requireAuth, requireTenant, requireProfile('admin', 'financeiro'))

const CANAL = z.enum(['whatsapp', 'email', 'sms', 'sistema'])
const ACAO = z.enum(['notificar', 'bloquear', 'desbloquear', 'cancelar'])

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

// ============================================================
// RULES
// ============================================================

dunningRouter.get('/dunning/rules', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const rules = await prisma.dunning_rules.findMany({
      where: { tenant_id: tenantId },
      orderBy: [{ is_default: 'desc' }, { id: 'asc' }],
    })
    success(res, rules)
  } catch (e) { next(e) }
})

const ruleSchema = z.object({
  nome: z.string().min(1).max(100),
  descricao: z.string().max(255).optional().nullable(),
  ativo: z.union([z.number(), z.boolean()]).optional(),
  is_default: z.union([z.number(), z.boolean()]).optional(),
})

dunningRouter.post('/dunning/rules', async (req, res, next) => {
  try {
    const input = ruleSchema.parse(req.body)
    const tenantId = BigInt(tid(req))
    const rule = await prisma.dunning_rules.create({
      data: {
        tenant_id: tenantId,
        nome: input.nome,
        descricao: input.descricao ?? null,
        ativo: Number(input.ativo ?? 1) ? 1 : 0,
        is_default: Number(input.is_default ?? 0) ? 1 : 0,
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    success(res, rule, 'Regua criada.', 201)
  } catch (e) { next(e) }
})

dunningRouter.put('/dunning/rules/:id', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const exists = await prisma.dunning_rules.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } })
    if (!exists) throw errors.notFound('Regua nao encontrada.')
    const input = ruleSchema.partial().parse(req.body ?? {})
    const data: Record<string, unknown> = { updated_at: new Date() }
    if ('nome' in input) data.nome = input.nome
    if ('descricao' in input) data.descricao = input.descricao
    if ('ativo' in input) data.ativo = Number(input.ativo ?? 1) ? 1 : 0
    if ('is_default' in input) data.is_default = Number(input.is_default ?? 0) ? 1 : 0
    const rule = await prisma.dunning_rules.update({ where: { id }, data })
    success(res, rule, 'Regua atualizada.')
  } catch (e) { next(e) }
})

dunningRouter.delete('/dunning/rules/:id', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    await prisma.dunning_rules.deleteMany({ where: { id, tenant_id: tenantId } })
    success(res, null, 'Regua removida.')
  } catch (e) { next(e) }
})

// ============================================================
// STEPS
// ============================================================

dunningRouter.get('/dunning/rules/:id/steps', async (req, res, next) => {
  try {
    const ruleId = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const steps = await prisma.dunning_steps.findMany({
      where: { tenant_id: tenantId, dunning_rule_id: ruleId },
      orderBy: { ordem: 'asc' },
    })
    success(res, steps)
  } catch (e) { next(e) }
})

const stepSchema = z.object({
  dunning_rule_id: z.union([z.number(), z.string()]),
  ordem: z.union([z.number(), z.string()]).optional(),
  dias_offset: z.union([z.number(), z.string()]),
  canal: CANAL.optional(),
  acao: ACAO.optional(),
  assunto: z.string().max(255).optional().nullable(),
  mensagem: z.string().optional().nullable(),
  ativo: z.union([z.number(), z.boolean()]).optional(),
})

dunningRouter.post('/dunning/steps', async (req, res, next) => {
  try {
    const input = stepSchema.parse(req.body)
    const tenantId = BigInt(tid(req))
    const ruleId = BigInt(Number(input.dunning_rule_id))
    const step = await prisma.dunning_steps.create({
      data: {
        tenant_id: tenantId,
        dunning_rule_id: ruleId,
        ordem: Number(input.ordem ?? 0),
        dias_offset: Number(input.dias_offset),
        canal: input.canal ?? 'whatsapp',
        acao: input.acao ?? 'notificar',
        assunto: input.assunto ?? null,
        mensagem: input.mensagem ?? null,
        ativo: Number(input.ativo ?? 1) ? 1 : 0,
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    success(res, step, 'Passo criado.', 201)
  } catch (e) { next(e) }
})

dunningRouter.put('/dunning/steps/:id', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const exists = await prisma.dunning_steps.findFirst({ where: { id, tenant_id: tenantId }, select: { id: true } })
    if (!exists) throw errors.notFound('Passo nao encontrado.')
    const input = stepSchema.partial().parse(req.body ?? {})
    const data: Record<string, unknown> = { updated_at: new Date() }
    if ('ordem' in input && input.ordem !== undefined) data.ordem = Number(input.ordem)
    if ('dias_offset' in input && input.dias_offset !== undefined) data.dias_offset = Number(input.dias_offset)
    if ('canal' in input) data.canal = input.canal
    if ('acao' in input) data.acao = input.acao
    if ('assunto' in input) data.assunto = input.assunto
    if ('mensagem' in input) data.mensagem = input.mensagem
    if ('ativo' in input) data.ativo = Number(input.ativo ?? 1) ? 1 : 0
    const step = await prisma.dunning_steps.update({ where: { id }, data })
    success(res, step, 'Passo atualizado.')
  } catch (e) { next(e) }
})

dunningRouter.delete('/dunning/steps/:id', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    await prisma.dunning_steps.deleteMany({ where: { id, tenant_id: tenantId } })
    success(res, null, 'Passo removido.')
  } catch (e) { next(e) }
})

// ============================================================
// WORKER: POST /dunning/run
// ============================================================
//
// Estrategia: para cada invoice pendente do tenant, calcula dias_offset
// (positivo se atrasou, negativo se ainda nao venceu), busca steps ativos
// das reguas ativas cujo dias_offset corresponde, e ainda nao foi
// executado pra essa invoice. Registra cada execucao em dunning_executions.
//
// Sem disparo real pra evitar custos em ambiente de demo. Para producao
// real, plugar aqui o WhatsAppService, EmailService, ou marcar o
// rastreador como bloqueado via TraccarService quando acao=bloquear.

// Bloqueia rastreadores via TraccarService.safeUpdateDeviceAttrs.
// Retorna o status para gravar em dunning_executions.
async function blockClientDevices(
  tenantId: bigint,
  clientId: bigint | null,
  log: (msg: string) => void
): Promise<string> {
  if (!clientId) return 'simulado_bloquear'
  // Pega vehicles do cliente que tem id_traccar
  const vehicles = await prisma.vehicles.findMany({
    where: { tenant_id: tenantId, client_id: clientId, id_traccar: { not: null } },
    select: { id: true, placa: true, id_traccar: true },
  })
  if (vehicles.length === 0) {
    log('cliente sem veiculo com id_traccar')
    return 'simulado_bloquear'
  }
  const svc = await TraccarClientFactory.forTenant(Number(tenantId))
  if (!svc) {
    log('Traccar nao configurado')
    return 'sem_integracao_traccar'
  }
  let ok = 0
  let fail = 0
  for (const v of vehicles) {
    if (!v.id_traccar) continue
    try {
      const r = await svc.safeUpdateDeviceAttrs(String(v.id_traccar), { disabled: true })
      if (r.success) { ok++; log(`device ${v.id_traccar} placa ${v.placa ?? '-'} disabled=true`) }
      else { fail++; log(`device ${v.id_traccar} falha: ${r.error ?? r.http_code}`) }
    } catch (e: unknown) {
      fail++
      const err = e as { message?: string }
      log(`device ${v.id_traccar} excecao: ${err.message ?? '-'}`)
    }
  }
  if (ok > 0 && fail === 0) return 'rastreador_bloqueado'
  if (ok > 0 && fail > 0) return 'rastreador_parcial'
  return 'rastreador_falha'
}

dunningRouter.post('/dunning/run', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const dryRun = req.body?.dry_run === true || req.query.dry_run === 'true'
    // O bloqueio de rastreador continua neste arquivo porque fala com o
    // Traccar; e injetado no worker para que ele nao dependa da plataforma
    // de rastreamento — o que tambem o torna testavel sem rede.
    const r = await runWorker(tenantId, dryRun, blockClientDevices)
    success(res, { ...r, dry_run: dryRun })
  } catch (e) { next(e) }
})

// ============================================================
// EXECUTIONS LOG
// ============================================================

dunningRouter.get('/dunning/executions', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 200)
    const rows = await prisma.$queryRaw<Array<{
      id: bigint; invoice_id: bigint; dunning_step_id: bigint;
      executado_em: Date; status: string; detalhes: string | null;
      step_canal: string; step_acao: string; step_dias_offset: number;
    }>>(sql`
      SELECT e.id, e.invoice_id, e.dunning_step_id, e.executado_em, e.status, e.detalhes,
             s.canal AS step_canal, s.acao AS step_acao, s.dias_offset AS step_dias_offset
      FROM dunning_executions e
      LEFT JOIN dunning_steps s ON s.id = e.dunning_step_id
      WHERE e.tenant_id = ${tenantId}
      ORDER BY e.executado_em DESC
      LIMIT ${limit}
    `)
    success(res, rows)
  } catch (e) { next(e) }
})

// ============================================================
// KPIs do dunning
// ============================================================

dunningRouter.get('/dunning/stats', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const [pendentes, atrasados, execMes] = await Promise.all([
      prisma.$queryRaw<Array<{ qtd: bigint; total: unknown }>>`
        SELECT COUNT(*) AS qtd, COALESCE(SUM(valor), 0) AS total
        FROM invoices WHERE tenant_id = ${tenantId} AND status = 'pendente' AND vencimento >= ${hojeComoDia()}
      `,
      prisma.$queryRaw<Array<{ qtd: bigint; total: unknown }>>`
        SELECT COUNT(*) AS qtd, COALESCE(SUM(valor), 0) AS total
        FROM invoices WHERE tenant_id = ${tenantId}
          AND status IN ('pendente','atrasado') AND vencimento < ${hojeComoDia()}
      `,
      prisma.$queryRaw<Array<{ qtd: bigint }>>`
        SELECT COUNT(*) AS qtd
        FROM dunning_executions
        WHERE tenant_id = ${tenantId}
          AND executado_em >= ${inicioDoMes()}
      `,
    ])
    success(res, {
      pendentes: { qtd: Number(pendentes[0]?.qtd ?? 0), total: Number(pendentes[0]?.total ?? 0) },
      atrasados: { qtd: Number(atrasados[0]?.qtd ?? 0), total: Number(atrasados[0]?.total ?? 0) },
      execucoes_mes: Number(execMes[0]?.qtd ?? 0),
    })
  } catch (e) { next(e) }
})
