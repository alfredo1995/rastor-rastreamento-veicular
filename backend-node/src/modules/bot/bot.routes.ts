import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { limitarRotaPublica, LIMITES } from '../../middleware/public-rate-limit.js'

// ============================================================
// PUBLIC ROUTER (sem auth) - webhook do WhatsApp
// ============================================================

export const botPublicRouter = Router()
botPublicRouter.use('/bot/webhook', limitarRotaPublica(LIMITES.webhookBot))

interface ClientRow {
  id: bigint
  nome: string
  telefone: string | null
  status: string
}

function fmtMoney(n: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
function fmtDate(d: Date): string {
  return d.toLocaleDateString('pt-BR')
}

async function processCommand(
  message: string,
  client: ClientRow,
  tenantId: bigint
): Promise<string | null> {
  const greetings = ['menu', 'oi', 'ola', 'olá', 'hi', 'bom dia', 'boa tarde', 'boa noite', 'inicio', 'ajuda']
  if (greetings.includes(message)) {
    return (
      `Ola ${client.nome}! Sou o assistente virtual.\n\n` +
      `Digite o numero da opcao desejada:\n` +
      `1 - Segunda via de fatura\n` +
      `2 - Status do meu servico\n` +
      `3 - Carta de apresentacao\n` +
      `4 - Falar com suporte\n` +
      `0 - Encerrar`
    )
  }

  if (message === '1' || /segunda via|fatura|boleto/.test(message)) {
    const faturas = await prisma.invoices.findMany({
      where: { client_id: client.id, tenant_id: tenantId, status: 'pendente' },
      orderBy: { vencimento: 'asc' },
      take: 3,
      select: { id: true, valor: true, vencimento: true },
    })
    if (!faturas.length) return 'Voce nao possui faturas pendentes no momento. Tudo em dia!'

    let texto = 'Suas faturas pendentes:\n\n'
    for (const f of faturas) {
      const venc = f.vencimento ? fmtDate(f.vencimento) : '?'
      texto += `Fatura #${Number(f.id)}\nValor: R$ ${fmtMoney(Number(f.valor))}\nVencimento: ${venc}\n\n`
    }
    const settings = await prisma.tenant_settings.findFirst({
      where: { tenant_id: tenantId },
      select: { chave_pix: true },
    })
    if (settings?.chave_pix) texto += `Chave PIX: ${settings.chave_pix}\n`
    texto += '\nPara mais opcoes, digite *menu*.'
    return texto
  }

  if (message === '2' || /status|servico/.test(message)) {
    const statusMap: Record<string, string> = {
      ativo: 'Ativo - Tudo funcionando normalmente',
      inadimplente: 'Inadimplente - Regularize suas faturas para manter o servico',
      suspenso: 'Suspenso - Entre em contato com o suporte',
      cancelado: 'Cancelado',
    }
    const statusText = statusMap[client.status] ?? client.status
    const veiculos = await prisma.vehicles.count({
      where: { client_id: client.id, tenant_id: tenantId, status: 'ativo' },
    })
    return `Status da sua conta: *${statusText}*\nVeiculos ativos: ${veiculos}\n\nPara mais opcoes, digite *menu*.`
  }

  if (message === '3' || /carta|apresenta/.test(message)) {
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { empresa_nome: true, cnpj: true, telefone: true, email: true },
    })
    const veiculos = await prisma.vehicles.findMany({
      where: { client_id: client.id, tenant_id: tenantId, status: 'ativo' },
      select: { placa: true, marca: true, modelo: true },
    })
    let texto =
      `CARTA DE APRESENTACAO\n\n` +
      `A empresa *${tenant?.empresa_nome ?? ''}* (CNPJ: ${tenant?.cnpj ?? ''}) ` +
      `declara que o(a) Sr(a) *${client.nome}* e nosso(a) cliente ` +
      `e possui servico de rastreamento veicular ativo.\n\n`
    if (veiculos.length) {
      texto += 'Veiculos monitorados:\n'
      for (const v of veiculos) texto += `- ${v.placa ?? '?'} (${v.marca ?? ''} ${v.modelo ?? ''})\n`
    }
    texto +=
      `\nContato: ${tenant?.telefone ?? ''}\n` +
      `Email: ${tenant?.email ?? ''}\n` +
      `Data: ${fmtDate(new Date())}\n\n` +
      `Para mais opcoes, digite *menu*.`
    return texto
  }

  if (message === '4' || /suporte|atendente|humano/.test(message)) {
    await prisma.support_tickets.create({
      data: {
        tenant_id: tenantId,
        client_id: client.id,
        assunto: 'Solicitacao via WhatsApp',
        descricao: 'Cliente solicitou atendimento via bot WhatsApp.',
        prioridade: 'media',
        status: 'aberto',
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    return (
      'Sua solicitacao de atendimento foi registrada! ' +
      'Em breve um de nossos atendentes entrara em contato.\n\n' +
      'Para mais opcoes, digite *menu*.'
    )
  }

  if (message === '0' || /encerrar|sair/.test(message)) {
    return `Atendimento encerrado. Obrigado, ${client.nome}! Qualquer duvida, digite *menu*.`
  }

  return 'Desculpe, nao entendi. Digite *menu* para ver as opcoes disponiveis.'
}

botPublicRouter.post('/bot/webhook', async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>
    const data = body.data as Record<string, unknown> | undefined

    let number =
      ((data?.key as Record<string, unknown> | undefined)?.remoteJid as string | undefined) ??
      (body.number as string | undefined) ??
      null
    let message =
      ((data?.message as Record<string, unknown> | undefined)?.conversation as string | undefined) ??
      (((data?.message as Record<string, unknown> | undefined)?.extendedTextMessage as Record<string, unknown> | undefined)?.text as string | undefined) ??
      (body.message as string | undefined) ??
      null

    if (!number || !message) {
      success(res, null, 'Ignorado.')
      return
    }

    number = number.replace(/@.*$/, '').replace(/\D/g, '')

    // Tenants com bot ativo
    const tenants = await prisma.$queryRaw<Array<{ tenant_id: bigint; bot_whatsapp_ativo: number | null }>>`
      SELECT ti.tenant_id, ts.bot_whatsapp_ativo
      FROM tenant_integrations ti
      LEFT JOIN tenant_settings ts ON ts.tenant_id = ti.tenant_id
      WHERE ti.tipo = 'whatsapp' AND ti.status = 'ativo'
    `

    for (const t of tenants) {
      if (!t.bot_whatsapp_ativo) continue

      const cleanNumber = number.startsWith('55') ? number.slice(2) : number
      const clients = await prisma.$queryRaw<Array<ClientRow>>`
        SELECT c.id, c.nome, c.telefone, c.status FROM clients c
        WHERE c.tenant_id = ${t.tenant_id} AND (
          REPLACE(REPLACE(REPLACE(REPLACE(c.telefone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ${'%' + cleanNumber + '%'}
          OR REPLACE(REPLACE(REPLACE(REPLACE(c.telefone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ${'%' + number + '%'}
        )
        LIMIT 1
      `
      const client = clients[0]
      if (!client) continue

      const msgLower = message.trim().toLowerCase()
      const resposta = await processCommand(msgLower, client, t.tenant_id)
      if (resposta) {
        await prisma.$transaction([
          prisma.whatsapp_queue.create({
            data: {
              tenant_id: t.tenant_id,
              numero: number,
              cliente_nome: client.nome,
              texto: resposta,
              status: 'pendente',
              created_at: new Date(),
            },
          }),
          prisma.whatsapp_history.create({
            data: {
              tenant_id: t.tenant_id,
              numero: number,
              direcao: 'recebida',
              mensagem: message,
              created_at: new Date(),
            },
          }),
        ])
      }
      success(res, null, 'Processado.')
      return
    }

    success(res, null, 'Cliente nao identificado.')
  } catch (e) { next(e) }
})

// ============================================================
// PROTECTED ROUTER (admin) - config do bot
// ============================================================

export const botRouter = Router()
botRouter.use('/bot', requireAuth, requireTenant, requireProfile('admin'))

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

botRouter.get('/bot/config', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const config = await prisma.tenant_settings.findFirst({
      where: { tenant_id: BigInt(tenantId) },
      select: {
        bot_whatsapp_ativo: true,
        texto_bot_whatsapp: true,
        hora_inicio_disparo: true,
        hora_fim_disparo: true,
      },
    })
    success(res, config ?? {
      bot_whatsapp_ativo: 0,
      texto_bot_whatsapp: null,
      hora_inicio_disparo: '08:00',
      hora_fim_disparo: '20:00',
    })
  } catch (e) { next(e) }
})

const updateConfigSchema = z.object({
  bot_whatsapp_ativo: z.union([z.boolean(), z.coerce.number().int().min(0).max(1)]).optional(),
  texto_bot_whatsapp: z.string().optional().nullable(),
  hora_inicio_disparo: z.string().max(5).optional().nullable(),
  hora_fim_disparo: z.string().max(5).optional().nullable(),
})
botRouter.put('/bot/config', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const tid_bn = BigInt(tenantId)

    const existing = await prisma.tenant_settings.findFirst({
      where: { tenant_id: tid_bn }, select: { id: true },
    })
    if (!existing) {
      await prisma.tenant_settings.create({
        data: { tenant_id: tid_bn, created_at: new Date(), updated_at: new Date() },
      })
    }

    const input = updateConfigSchema.parse(req.body ?? {})
    const data: Record<string, unknown> = { updated_at: new Date() }
    if (input.bot_whatsapp_ativo !== undefined) {
      data.bot_whatsapp_ativo = input.bot_whatsapp_ativo === true || input.bot_whatsapp_ativo === 1 ? 1 : 0
    }
    if ('texto_bot_whatsapp' in input) data.texto_bot_whatsapp = input.texto_bot_whatsapp ?? null
    if ('hora_inicio_disparo' in input) data.hora_inicio_disparo = input.hora_inicio_disparo ?? null
    if ('hora_fim_disparo' in input) data.hora_fim_disparo = input.hora_fim_disparo ?? null

    if (Object.keys(data).length === 1) throw errors.unprocessable('Nenhum campo para atualizar.')

    await prisma.tenant_settings.updateMany({
      where: { tenant_id: tid_bn }, data,
    })
    success(res, null, 'Configuracao do bot atualizada.')
  } catch (e) { next(e) }
})
