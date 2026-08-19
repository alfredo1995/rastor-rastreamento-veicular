import { Router } from 'express'
import { prisma } from '../../config/database.js'
import { env } from '../../config/env.js'
import { logger } from '../../utils/logger.js'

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

healthRouter.get('/', (_req, res) => {
  res.json({
    success: true,
    app: 'RASTOR API',
    version: '6.0.0-node',
    status: 'online',
    runtime: `node ${process.version}`,
  })
})
