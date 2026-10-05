import { describe, it, expect } from 'vitest'
import { horariosDaRota } from './horarios-da-rota.js'

/**
 * REGRESSAO de 05/10/2026: reordenar a rota reescrevia o horario de TODAS as
 * ordens do dia com `08:00 + indice`. Ver o cabecalho de `horarios-da-rota.ts`.
 */
describe('horarios da rota reordenada', () => {
  it('PRESERVA os horarios combinados e so troca quem fica em cada um', () => {
    // O defeito: isto devolvia ['08:00','09:00','10:00'].
    expect(horariosDaRota(['14:00', '09:00', '16:30'], 3)).toEqual(['09:00', '14:00', '16:30'])
  })

  it('mover uma parada nao inventa horario novo: o conjunto e o mesmo', () => {
    const antes = ['09:00', '14:00', '16:30']
    const depois = horariosDaRota(antes, 3)
    expect([...depois].sort()).toEqual([...antes].sort())
  })

  it('dia inteiro em branco mantem o comportamento antigo (08:00, 09:00, ...)', () => {
    expect(horariosDaRota([null, null, null], 3)).toEqual(['08:00', '09:00', '10:00'])
  })

  it('ordem sem hora entra DEPOIS do ultimo combinado, nao as 08:00', () => {
    expect(horariosDaRota(['14:00', null], 2)).toEqual(['14:00', '15:00'])
  })

  it('nao duplica horario ja ocupado ao preencher branco', () => {
    const r = horariosDaRota(['09:00', '10:00', null], 3)
    expect(r).toEqual(['09:00', '10:00', '11:00'])
    expect(new Set(r).size).toBe(3)
  })

  it('horario com minuto quebrado sobrevive (nao e arredondado para a hora)', () => {
    expect(horariosDaRota(['08:40', '13:15'], 2)).toEqual(['08:40', '13:15'])
  })

  it('o que nao cabe no dia fica SEM hora, em vez de empilhar tudo as 19:00', () => {
    // Era o `Math.min(hour, 19)`: da 12a parada em diante, todas 19:00.
    const r = horariosDaRota(Array(20).fill(null), 20)
    expect(r.slice(0, 3)).toEqual(['08:00', '09:00', '10:00'])
    expect(r[15]).toBe('23:00')
    expect(r.slice(16)).toEqual([null, null, null, null])
    const comHora = r.filter(Boolean)
    expect(new Set(comHora).size).toBe(comHora.length) // nenhum repetido
  })

  it('horario repetido vindo da agenda antiga nao consome duas vagas', () => {
    // Agenda montada antes da correcao: tres ordens as 19:00.
    expect(horariosDaRota(['19:00', '19:00', '19:00'], 3)).toEqual(['19:00', '20:00', '21:00'])
  })

  it('mais paradas que horarios combinados: completa sem perder nenhum', () => {
    const r = horariosDaRota(['09:00', '14:00'], 4)
    expect(r).toEqual(['09:00', '14:00', '15:00', '16:00'])
  })

  it('menos paradas que horarios: usa os mais cedo', () => {
    expect(horariosDaRota(['09:00', '14:00', '16:00'], 2)).toEqual(['09:00', '14:00'])
  })

  it('texto que nao e hora e ignorado como se fosse branco', () => {
    expect(horariosDaRota(['', 'manha', '25:00', null], 2)).toEqual(['08:00', '09:00'])
  })

  it('rota vazia devolve lista vazia', () => {
    expect(horariosDaRota([], 0)).toEqual([])
  })
})
