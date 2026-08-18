import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import http from 'node:http'
import { request } from 'undici'
import { createApp } from '../../app.js'
import { prisma } from '../../config/database.js'

/**
 * REGRESSAO: o backend PHP limitava tentativas de login (5/IP em 5min,
 * 10/email em 15min) e a migracao para Node nao portou a protecao — o `ip`
 * era extraido e repassado, mas nenhum rateLimit era chamado. Resultado:
 * forca bruta sem freio na rota de login em producao.
 *
 * Estes testes fixam o comportamento nos dois sentidos: bloquear abuso E
 * nao atrapalhar quem usa o sistema normalmente.
 */

let servidor: http.Server
let base: string

const EMAIL = 'admin@rastor.com.br'
const SENHA = 'Admin@2025'

async function tentar(senha: string, ip: string) {
  const res = await request(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ email: EMAIL, senha }),
  })
  await res.body.dump()
  return res.statusCode
}

/** IP unico por teste para os contadores nao vazarem entre casos. */
let seq = 0
const novoIp = () => `203.0.113.${(++seq % 250) + 1}`

async function limpar() {
  await prisma.$executeRaw`DELETE FROM rate_limits WHERE action IN ('login_ip','login_email')`
}

beforeAll(async () => {
  servidor = http.createServer(createApp() as unknown as http.RequestListener)
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r))
  const addr = servidor.address()
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`
})

beforeEach(limpar)

afterAll(async () => {
  await limpar()
  await new Promise<void>((r) => servidor.close(() => r()))
  await prisma.$disconnect()
})

describe('rate limit no login', () => {
  it('bloqueia com 429 apos 5 tentativas do mesmo IP', async () => {
    const ip = novoIp()
    const codigos: number[] = []
    for (let i = 0; i < 7; i++) codigos.push(await tentar('senha-errada', ip))

    // As 5 primeiras chegam a validar a senha (401); daí em diante, 429.
    expect(codigos.slice(0, 5)).toEqual([401, 401, 401, 401, 401])
    expect(codigos[5]).toBe(429)
    expect(codigos[6]).toBe(429)
  })

  it('nao vaza o bloqueio de um IP para outro', async () => {
    const atacante = novoIp()
    for (let i = 0; i < 6; i++) await tentar('senha-errada', atacante)
    expect(await tentar('senha-errada', atacante)).toBe(429)

    // Usuario legitimo em outro IP segue conseguindo entrar.
    expect(await tentar(SENHA, novoIp())).toBe(200)
  })

  it('login bem-sucedido zera o contador do IP', async () => {
    const ip = novoIp()
    for (let i = 0; i < 4; i++) await tentar('senha-errada', ip) // 4 de 5
    expect(await tentar(SENHA, ip)).toBe(200)                     // acerta e limpa

    // Sem a limpeza, a proxima errada seria a 6a e devolveria 429.
    expect(await tentar('senha-errada', ip)).toBe(401)
  })

  it('uso legitimo repetido nao e bloqueado', async () => {
    const ip = novoIp()
    for (let i = 0; i < 8; i++) {
      expect(await tentar(SENHA, ip)).toBe(200)
    }
  })

  it('devolve mensagem de espera, sem revelar se o email existe', async () => {
    const ip = novoIp()
    for (let i = 0; i < 6; i++) await tentar('senha-errada', ip)
    const res = await request(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify({ email: EMAIL, senha: 'x' }),
    })
    const json = await res.body.json() as { success: boolean; message: string }
    expect(res.statusCode).toBe(429)
    expect(json.success).toBe(false)
    expect(json.message).toMatch(/tentativas/i)
    expect(json.message).not.toMatch(/senha|usuario|email/i)
  })
})
