import './utils/bigint.js' // Patch JSON.stringify(BigInt)
import { createApp } from './app.js'
import { env } from './config/env.js'
import { logger } from './utils/logger.js'
import { disconnectPrisma } from './config/database.js'

const app = createApp()
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV, node: process.version }, 'rastor api online')
})

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'shutdown iniciado')
  server.close(async (err) => {
    if (err) logger.error({ err }, 'erro ao fechar servidor http')
    await disconnectPrisma()
    process.exit(err ? 1 : 0)
  })
  // Force-kill em 10s se nao fechar limpo
  setTimeout(() => {
    logger.warn('shutdown forcado apos 10s')
    process.exit(1)
  }, 10_000).unref()
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'unhandledRejection')
})
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaughtException - vai sair')
  process.exit(1)
})
