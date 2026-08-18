import { Router } from 'express'
import { prisma } from '../../config/database.js'
import { env } from '../../config/env.js'

export const healthRouter = Router()

healthRouter.get('/health', async (_req, res) => {
  let dbOk = false
  let dbError: string | undefined
  try {
    await prisma.$queryRaw`SELECT 1`
    dbOk = true
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err)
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
