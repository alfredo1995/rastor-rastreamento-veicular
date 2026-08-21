import { pino } from 'pino'
import { env } from '../config/env.js'

export const logger = pino({
  level: env.LOG_LEVEL,
  // O log e lido por quem opera o servidor e vai para arquivo. Tudo que
  // identifica pessoa ou autentica alguem sai daqui.
  //
  // O que faltava e saia em TEXTO PURO a cada requisicao: `x-tenant-token`
  // (segredo do portal, embarcado no app do cliente), `x-client-doc` (CPF —
  // vira questao de LGPD), `x-db-token` (rota administrativa),
  // `asaas-access-token`, e os cookies. Quem tivesse acesso ao log tinha os
  // segredos e os CPFs sem precisar de mais nada.
  //
  // `x-vigia-token` entrou em 21/08/2026: o `telegram.ts` teve o cuidado de
  // nunca logar o token do bot, e o log de requisicao desfazia isso a cada
  // chamada do monitor externo — que bate de 5 em 5 minutos, para sempre.
  // Segredo protegido num lugar e derramado no outro nao esta protegido.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-tenant-token"]',
      'req.headers["x-client-doc"]',
      'req.headers["x-db-token"]',
      'req.headers["x-vigia-token"]',
      'req.headers["asaas-access-token"]',
      'res.headers["set-cookie"]',
      '*.senha', '*.password', '*.api_senha', '*.api_key', '*.api_secret',
      '*.secret', '*.token', '*.access_token', '*.cpf_cnpj', '*.portal_api_token',
    ],
    censor: '[REDACTED]',
  },
  ...(env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } } }
    : {}),
})
