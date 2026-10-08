import { describe, it, expect } from 'vitest'
import { digitosDoTelefone, semCodigoDoPais, telefoneDoCadastro } from './telefone.js'

/**
 * REGRESSAO de 08/10/2026: "os leads, por exemplo o numero 11991785801, estao
 * ficando salvos como (55) 119917858, ai nao ta dando pra discar".
 *
 * 1.018 de 1.311 leads de uma empresa de producao, subidos por planilha no
 * formato internacional. Ver o cabecalho de `telefone.ts`.
 *
 * A regra desta guarda tem DOIS lados, e o segundo e o que costuma faltar:
 * ela cobra que o 55 saia quando e codigo de pais, e cobra que ele FIQUE
 * quando nao e. Guarda que so testa o primeiro lado fica verde com um
 * `replace('55','')` que estraga todo numero de DDD 55... que nao existe, mas
 * tambem estraga `5511` no meio e o numero curto que comeca em 55.
 */
describe('o 55 do codigo do pais', () => {
  it('sai do celular em formato internacional (13 digitos)', () => {
    expect(telefoneDoCadastro('5511991785801')).toBe('11991785801')
  })

  it('sai do fixo em formato internacional (12 digitos)', () => {
    expect(telefoneDoCadastro('553134567890')).toBe('3134567890')
  })

  it('sai tambem quando o numero vem mascarado', () => {
    expect(telefoneDoCadastro('+55 (11) 99178-5801')).toBe('11991785801')
  })

  it('NAO sai de um celular que ja esta certo e por acaso comeca em 55', () => {
    // DDD 55 nao existe no Brasil, mas este numero tem onze digitos: tirar
    // dois faria dele um numero de nove, que nao disca em lugar nenhum.
    expect(telefoneDoCadastro('55991785801')).toBe('55991785801')
  })

  it('NAO sai de numero curto que comeca em 55', () => {
    expect(telefoneDoCadastro('5533')).toBe('5533')
  })

  it('NAO sai do que nao comeca em 55', () => {
    expect(telefoneDoCadastro('11991785801')).toBe('11991785801')
  })

  it('e idempotente: passar duas vezes nao tira dois pares de digitos', () => {
    const uma = telefoneDoCadastro('5511991785801')
    expect(telefoneDoCadastro(uma)).toBe(uma)
  })

  it('numero com 14 digitos ou mais passa intacto', () => {
    // Nao e telefone brasileiro: o painel nao sabe o que e, e campo de
    // cadastro que "corrige" o que nao entende perde dado.
    expect(telefoneDoCadastro('551199178580112')).toBe('551199178580112')
  })
})

describe('digitos e entrada estranha', () => {
  it('tira mascara, espaco e sinal', () => {
    expect(digitosDoTelefone('(11) 9 9178-5801')).toBe('11991785801')
  })

  it('nulo, indefinido e texto sem numero viram vazio', () => {
    expect(digitosDoTelefone(null)).toBe('')
    expect(digitosDoTelefone(undefined)).toBe('')
    expect(digitosDoTelefone('nao tem')).toBe('')
  })

  it('semCodigoDoPais recebe SO digitos — mascara mudaria a contagem', () => {
    // "+55 (11) 99178-5801" tem 19 caracteres: nenhum dos dois tamanhos que a
    // regra reconhece. Por isso a funcao publica limpa antes de decidir.
    expect(semCodigoDoPais('+55 (11) 99178-5801')).toBe('+55 (11) 99178-5801')
    expect(semCodigoDoPais('5511991785801')).toBe('11991785801')
  })
})
