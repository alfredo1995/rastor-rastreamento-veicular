import { describe, it, expect } from 'vitest'
import bcrypt from 'bcrypt'
import { normalizarHashBcrypt } from './auth.service.js'

/**
 * REGRESSAO: usuarios criados pelo backend PHP tem hash com prefixo `$2y$`.
 * O bcrypt do npm nao aceita essa variante e recusava a senha correta, o que
 * bloqueava o login de toda a base legada com a mensagem generica de
 * "credenciais invalidas" — indistinguivel de senha errada.
 */
describe('compatibilidade de hash bcrypt entre PHP e Node', () => {
  // Hash real de "Admin@2025" gerado pelo PHP (password_hash, cost 12)
  const HASH_PHP = '$2y$12$/czVKaIX/3wbbP1RDMk6WubgNYmBQa/IVWCnd9e.xyk.HutaxMIci'
  const SENHA = 'Admin@2025'

  it('converte o prefixo $2y$ para $2b$ preservando o resto do hash', () => {
    const convertido = normalizarHashBcrypt(HASH_PHP)
    expect(convertido.startsWith('$2b$')).toBe(true)
    expect(convertido.slice(4)).toBe(HASH_PHP.slice(4))
    expect(convertido).toHaveLength(HASH_PHP.length)
  })

  it('nao altera hashes que ja vem do proprio Node ($2b$)', () => {
    const hashNode = '$2b$12$abcdefghijklmnopqrstuv0123456789012345678901234567890'
    expect(normalizarHashBcrypt(hashNode)).toBe(hashNode)
  })

  it('nao altera a variante $2a$', () => {
    const hash2a = '$2a$12$abcdefghijklmnopqrstuv0123456789012345678901234567890'
    expect(normalizarHashBcrypt(hash2a)).toBe(hash2a)
  })

  it('o bcrypt do npm REJEITA o hash $2y$ cru — a razao de existir a conversao', async () => {
    expect(await bcrypt.compare(SENHA, HASH_PHP)).toBe(false)
  })

  it('o bcrypt do npm ACEITA a senha correta apos a normalizacao', async () => {
    expect(await bcrypt.compare(SENHA, normalizarHashBcrypt(HASH_PHP))).toBe(true)
  })

  it('senha errada continua sendo rejeitada apos a normalizacao', async () => {
    expect(await bcrypt.compare('SenhaErrada@2025', normalizarHashBcrypt(HASH_PHP))).toBe(false)
  })

  it('hash gerado pelo Node continua validando normalmente', async () => {
    const novo = await bcrypt.hash('Outra@Senha1', 12)
    expect(await bcrypt.compare('Outra@Senha1', normalizarHashBcrypt(novo))).toBe(true)
    expect(await bcrypt.compare('errada', normalizarHashBcrypt(novo))).toBe(false)
  })
})
