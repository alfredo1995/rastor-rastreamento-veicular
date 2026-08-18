import 'dotenv/config'
import { z } from 'zod'
import { maybeDecrypt } from '../core/crypto.js'

/**
 * Carrega .env, decifra valores ENC: com APP_KEY, valida shape via Zod.
 * Falha duro no boot se algo critico estiver ausente ou invalido.
 */

const rawAppKey = process.env.APP_KEY ?? ''
if (!rawAppKey.startsWith('base64:')) {
  throw new Error('APP_KEY ausente ou em formato invalido (esperado base64:...)')
}

function decryptIfNeeded(value: string | undefined): string | undefined {
  if (!value) return value
  return maybeDecrypt(value, rawAppKey)
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  APP_KEY: z.string().startsWith('base64:'),
  DATABASE_URL: z.string().min(1),

  // Transicao MariaDB -> PostgreSQL. Ver config/database.ts.
  // Trocar o valor alterna o banco sem alterar codigo — e permite voltar
  // atras sem deploy se o corte der problema.
  DB_PROVIDER: z.enum(['mysql', 'postgres']).default('mysql'),

  JWT_SECRET: z.string().min(16),
  JWT_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  JWT_REFRESH_TTL_MINUTES: z.coerce.number().int().positive().default(2880),

  CORS_ALLOWED_ORIGINS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),

  HTTP_TLS_VERIFY_DEFAULT: z
    .string()
    .default('true')
    .transform((v) => ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())),

  PLATE_API_TOKEN: z.string().default(''),
  DB_UPDATE_TOKEN: z.string().default(''),

  /**
   * Trava global de escrita na plataforma de rastreamento.
   *
   * Ligada, o cliente Traccar/TrackMax recusa qualquer metodo que nao seja GET
   * — nenhum PUT, POST ou DELETE sai, venha de tela, de automacao ou de bug.
   *
   * Existe porque a plataforma nao tem desfazer: `PUT` la e substituicao total
   * do objeto, e um payload incompleto zera o vinculo do dispositivo com o
   * cliente em silencio, com resposta 200. Ao apontar o sistema para uma base
   * REAL — homologacao contra a conta de um cliente, por exemplo — esta trava
   * e o que garante que so leitura acontece, sem depender de ninguem lembrar.
   *
   * O ideal continua sendo a conta de integracao ter `deviceReadonly: true` na
   * propria plataforma. Esta variavel e a trava do lado de ca, para quando nao
   * se controla a conta.
   */
  TRACKING_SOMENTE_LEITURA: z
    .string()
    .default('false')
    .transform((v) => ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())),
})

const decrypted = {
  NODE_ENV: process.env.NODE_ENV,
  PORT: process.env.PORT,
  LOG_LEVEL: process.env.LOG_LEVEL,
  APP_KEY: rawAppKey,
  DATABASE_URL: process.env.DATABASE_URL,
  DB_PROVIDER: process.env.DB_PROVIDER,
  JWT_SECRET: decryptIfNeeded(process.env.JWT_SECRET),
  JWT_TTL_MINUTES: process.env.JWT_TTL_MINUTES,
  JWT_REFRESH_TTL_MINUTES: process.env.JWT_REFRESH_TTL_MINUTES,
  CORS_ALLOWED_ORIGINS: process.env.CORS_ALLOWED_ORIGINS,
  HTTP_TLS_VERIFY_DEFAULT: process.env.HTTP_TLS_VERIFY_DEFAULT,
  PLATE_API_TOKEN: decryptIfNeeded(process.env.PLATE_API_TOKEN),
  DB_UPDATE_TOKEN: process.env.DB_UPDATE_TOKEN,
  TRACKING_SOMENTE_LEITURA: process.env.TRACKING_SOMENTE_LEITURA,
}

const parsed = schema.safeParse(decrypted)
if (!parsed.success) {
  console.error('Variaveis de ambiente invalidas:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
export type Env = typeof env
