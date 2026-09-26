import { describe, it, expect } from 'vitest'
import type { Request } from 'express'
import {
  telaDoCaminho, permissoesEfetivas, recusadoPelaPermissao, liberadoPelaPermissao, lerPermissoes,
} from './permissoes.js'
import { TELAS } from './permissoes.catalogo.js'

/**
 * AS PERMISSOES POR USUARIO — o que a API recusa e o que ela libera.
 *
 * Logica pura: nada aqui toca banco, entao roda mesmo onde a suite com banco
 * esta travada. Cada caso e uma das regras de `permissoes.ts`, e os mais
 * importantes sao os que NAO podem mudar: conta sem personalizacao decide
 * como antes, e caixinha nenhuma abre rota so de admin.
 */

function req(method: string, url: string): Request {
  return { method, originalUrl: `/api${url}`, url } as unknown as Request
}

describe('qual tela e dona do caminho', () => {
  it('casa por segmento inteiro, e nao por texto', () => {
    expect(telaDoCaminho('/clients')?.chave).toBe('clientes')
    expect(telaDoCaminho('/clients/12/notes')?.chave).toBe('clientes')
    expect(telaDoCaminho('/clientsx')).toBeNull()
  })

  it('o padrao mais longo ganha: comissoes e indicadores da empresa nao caem na tela vizinha', () => {
    expect(telaDoCaminho('/sellers/7/commissions')?.chave).toBe('comissoes')
    expect(telaDoCaminho('/sellers/ranking')?.chave).toBe('comissoes')
    expect(telaDoCaminho('/sellers/7')?.chave).toBe('vendedores')
    expect(telaDoCaminho('/reports/strategic')?.chave).toBe('estrategico')
    expect(telaDoCaminho('/reports/financial')?.chave).toBe('relatorios')
  })

  it('tela administrativa nao esta no catalogo', () => {
    for (const c of ['/users', '/settings', '/integrations', '/automations', '/auditoria', '/contracts', '/whatsapp', '/sync', '/auth/me']) {
      expect(telaDoCaminho(c), c).toBeNull()
    }
  })

  it('nenhum prefixo do catalogo aponta para area administrativa', () => {
    const proibidos = ['/users', '/settings', '/integrations', '/automations', '/auditoria', '/admin', '/empresa', '/privacidade']
    for (const t of TELAS) {
      for (const p of t.prefixos) {
        expect(proibidos.some((x) => p === x || p.startsWith(x + '/')), `${t.chave}: ${p}`).toBe(false)
      }
    }
  })
})

describe('conta SEM permissoes salvas decide como antes', () => {
  const vendedor = { perfil: 'vendedor', permissoes: null }
  it('nao restringe nada', () => {
    expect(recusadoPelaPermissao(req('GET', '/invoices'), vendedor)).toBe(false)
  })
  it('nao libera nada alem do perfil', () => {
    expect(liberadoPelaPermissao(req('GET', '/invoices'), vendedor, ['admin', 'financeiro'])).toBe(false)
  })
})

describe('conta COM permissoes salvas', () => {
  const vendedor = { perfil: 'vendedor', permissoes: lerPermissoes(JSON.stringify({ faturas: 'ver', clientes: 'nenhum', funil: 'alterar' })) }

  it('libera o que foi marcado alem do perfil, so no nivel marcado', () => {
    expect(liberadoPelaPermissao(req('GET', '/invoices'), vendedor, ['admin', 'financeiro'])).toBe(true)
    expect(liberadoPelaPermissao(req('POST', '/invoices'), vendedor, ['admin', 'financeiro'])).toBe(false)
  })

  it('recusa o que foi desmarcado, mesmo que o perfil tivesse', () => {
    expect(recusadoPelaPermissao(req('GET', '/clients'), vendedor)).toBe(true)
  })

  it('"ver" nao escreve', () => {
    expect(recusadoPelaPermissao(req('PUT', '/invoices/3'), vendedor)).toBe(true)
    expect(recusadoPelaPermissao(req('GET', '/invoices/3'), vendedor)).toBe(false)
  })

  it('rota so de admin NUNCA e liberada por caixinha', () => {
    const tudo = { perfil: 'vendedor', permissoes: lerPermissoes(JSON.stringify({ ordens: 'alterar' })) }
    expect(liberadoPelaPermissao(req('POST', '/service-orders/9/reabrir'), tudo, ['admin'])).toBe(false)
  })

  it('tela fora do catalogo nao e restringida nem liberada', () => {
    expect(recusadoPelaPermissao(req('GET', '/auth/me'), vendedor)).toBe(false)
    expect(liberadoPelaPermissao(req('GET', '/users'), vendedor, ['admin', 'financeiro'])).toBe(false)
  })
})

describe('admin', () => {
  it('ve e altera tudo, e permissao salva nao o restringe', () => {
    const admin = { perfil: 'admin', permissoes: lerPermissoes(JSON.stringify({ clientes: 'nenhum' })) }
    expect(recusadoPelaPermissao(req('DELETE', '/clients/1'), admin)).toBe(false)
    expect(Object.values(permissoesEfetivas('admin', null)).every((n) => n === 'alterar')).toBe(true)
  })
})

describe('leitura do JSON salvo', () => {
  it('ignora tela desconhecida e nivel invalido', () => {
    expect(lerPermissoes(JSON.stringify({ clientes: 'ver', users: 'alterar', faturas: 'tudo' }))).toEqual({ clientes: 'ver' })
  })
  it('JSON quebrado vira "sem personalizacao", e nao "nenhum acesso"', () => {
    expect(lerPermissoes('{quebrado')).toBeNull()
  })
  it('tela ausente do salvo cai no padrao do perfil', () => {
    const ef = permissoesEfetivas('instalador', lerPermissoes(JSON.stringify({ clientes: 'ver' })))
    expect(ef.ordens).toBe('alterar')
    expect(ef.clientes).toBe('ver')
  })
})
