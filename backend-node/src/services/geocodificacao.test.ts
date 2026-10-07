import { describe, it, expect } from 'vitest'
import { enderecoParaBusca, semComplemento, semTipoDeLogradouro } from './geocodificacao.js'

/**
 * O RECORTE DO ENDERECO — onde o mapa se ganha ou se perde.
 *
 * Nenhum teste aqui fala com o Nominatim: o que se mede e a STRING que vai na
 * consulta. Isso nao e timidez — e o que torna a guarda util. Medido contra o
 * servico real em 07/10/2026, com enderecos da empresa 66:
 *
 *   "AV. DUQUE DE CAXIAS, 455 - EM FRENTE AO POSTO"  ->  sem resultado
 *   "AV. DUQUE DE CAXIAS, 455"                       ->  achou
 *   "TRAV. SAO JOAO, 15"                             ->  sem resultado
 *   "SAO JOAO, 15"                                   ->  achou
 *
 * Ou seja: a diferenca entre ter mapa e nao ter esta nestas duas funcoes de
 * texto. Se alguem "simplificar" o recorte, o sintoma em producao e o pior
 * possivel — nao da erro, nao reprova build, so para de aparecer mapa.
 */

describe('semComplemento', () => {
  it('corta a instrucao de campo depois do travessao', () => {
    expect(semComplemento('AV. DUQUE DE CAXIAS, 455 - EM FRENTE AO POSTO'))
      .toBe('AV. DUQUE DE CAXIAS, 455')
    expect(semComplemento('RUA PROFESSOR SAMUEL MOURA, 2210 — ZONA 7'))
      .toBe('RUA PROFESSOR SAMUEL MOURA, 2210')
  })

  it('guarda so logradouro e numero quando o resto vem por virgula', () => {
    expect(semComplemento('AV. COLOMBO, 9727 - PARQUE INDUSTRIAL, GALPAO 4, PROCURAR O ENCARREGADO'))
      .toBe('AV. COLOMBO, 9727')
    expect(semComplemento('RUA DAS FLORES, 12, FUNDOS, PORTAO AZUL'))
      .toBe('RUA DAS FLORES, 12')
  })

  it('devolve o endereco inteiro quando nao ha complemento', () => {
    expect(semComplemento('TRAV. SAO JOAO, 15')).toBe('TRAV. SAO JOAO, 15')
  })

  it('nao confunde o hifen DENTRO do nome com o separador do complemento', () => {
    // "PRESIDENTE CASTELO-BRANCO" e um nome so; o separador tem espaco dos
    // dois lados, e e isso que a expressao exige.
    expect(semComplemento('AV. PRESIDENTE CASTELO-BRANCO, 300'))
      .toBe('AV. PRESIDENTE CASTELO-BRANCO, 300')
  })
})

describe('semTipoDeLogradouro', () => {
  it('tira a abreviacao que a base do OpenStreetMap nao usa', () => {
    expect(semTipoDeLogradouro('TRAV. SAO JOAO, 15')).toBe('SAO JOAO, 15')
    expect(semTipoDeLogradouro('R. XV DE NOVEMBRO, 88')).toBe('XV DE NOVEMBRO, 88')
    expect(semTipoDeLogradouro('AVENIDA BRASIL, 3455')).toBe('BRASIL, 3455')
  })

  it('nao come o comeco de um nome que PARECE tipo de logradouro', () => {
    // Sem o ponto e sem o espaco, "RUARTE" nao e "RUA ARTE".
    expect(semTipoDeLogradouro('RUARTE DOS SANTOS, 10')).toBe('RUARTE DOS SANTOS, 10')
  })
})

describe('enderecoParaBusca', () => {
  it('exige dois pedacos — rua sem cidade existe em meia duzia de municipios', () => {
    expect(enderecoParaBusca('AV. COLOMBO, 9727', null, null)).toBeNull()
    expect(enderecoParaBusca('AV. COLOMBO, 9727', 'MARINGA', 'PR'))
      .toBe('AV. COLOMBO, 9727, MARINGA, PR, Brasil')
  })
})
