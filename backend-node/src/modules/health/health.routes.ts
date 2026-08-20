import { Router } from 'express'
import { prisma } from '../../config/database.js'
import { env } from '../../config/env.js'
import { logger } from '../../utils/logger.js'
import { vigiar } from '../../workers/vigia.js'

export const healthRouter = Router()

healthRouter.get('/health', async (_req, res) => {
  let dbOk = false
  let dbError: string | undefined
  try {
    await prisma.$queryRaw`SELECT 1`
    dbOk = true
  } catch (err) {
    // A mensagem do Prisma traz host, porta, banco e usuario. Esta rota e
    // publica: o detalhe vai para o log, e para fora vai so o fato.
    logger.error({ err }, 'health: banco inacessivel')
    dbError = 'banco inacessivel'
  }

  res.status(dbOk ? 200 : 503).json({
    success: dbOk,
    app: 'RASTOR API',
    version: '6.0.0-node',
    runtime: 'node',
    env: env.NODE_ENV,
    db: { ok: dbOk, ...(dbError ? { error: dbError } : {}) },
    now: new Date().toISOString(),
  })
})

/**
 * Saude do NEGOCIO, e nao so do processo.
 *
 * `/health` responde 200 enquanto a API estiver de pe e o banco responder —
 * e foi exatamente esse o problema: em 19 e 20/08 ele respondia 200 com a fila
 * de WhatsApp parada ha tres meses e 402 rastreadores sem vinculo. Servidor
 * vivo, sistema errado.
 *
 * Esta rota devolve 503 quando uma invariante esta quebrada. O ganho pratico e
 * que QUALQUER monitor de disponibilidade gratuito — dos que so sabem olhar
 * codigo HTTP — vira monitor de regra de negocio, sem servico novo nem
 * integracao.
 *
 * Protegida por segredo no header, e sem ele responde 404 em vez de 403: o
 * corpo conta quantos veiculos e quantas mensagens a empresa tem, e quem nao
 * tem o segredo nem precisa saber que a rota existe.
 */
healthRouter.get('/health/vigia', async (req, res) => {
  const segredo = env.VIGIA_TOKEN
  const enviado = req.header('x-vigia-token')
  if (!segredo || enviado !== segredo) {
    res.status(404).json({ success: false, message: 'Nao encontrado' })
    return
  }

  // Roda na hora em vez de devolver o ultimo do agendador: um monitor externo
  // pergunta a cada poucos minutos e precisa da resposta de AGORA. O cache
  // existe para quem quiser o barato, e nao para enganar quem vigia.
  let diag
  try {
    diag = await vigiar()
  } catch (err) {
    logger.error({ err }, 'vigia: diagnostico falhou por inteiro')
    res.status(503).json({ success: false, message: 'diagnostico indisponivel' })
    return
  }

  res.status(diag.ok ? 200 : 503).json({ success: diag.ok, ...diag })
})

healthRouter.get('/', (_req, res) => {
  res.json({
    success: true,
    app: 'RASTOR API',
    version: '6.0.0-node',
    status: 'online',
    runtime: `node ${process.version}`,
  })
})
