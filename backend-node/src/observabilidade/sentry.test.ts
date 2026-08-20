import { describe, it, expect } from 'vitest'
import { sentryLigado, reportarErro } from './sentry.js'
import { env } from '../config/env.js'

/**
 * A promessa deste modulo e ser INERTE sem DSN.
 *
 * Vale testar porque a falha seria silenciosa nos dois sentidos: ligado sem
 * querer, manda dado de cliente para fora sem ninguem pedir; desligado sem
 * querer, o painel fica vazio e todo mundo conclui que nao ha erro nenhum.
 *
 * A suite roda sem `SENTRY_DSN`, entao o caminho exercitado aqui e o desligado
 * — que e exatamente o estado em que o sistema esta hoje em producao.
 */

describe('sentry — inerte sem DSN', () => {
  it('nao liga quando SENTRY_DSN nao esta definido', () => {
    // Se este teste falhar com DSN presente no ambiente, nao e defeito: e o
    // ambiente que mudou. A afirmacao e sobre a relacao entre os dois.
    expect(sentryLigado()).toBe(Boolean(env.SENTRY_DSN))
  })

  it('reportarErro nao lanca com o modulo desligado', () => {
    if (env.SENTRY_DSN) return
    expect(() => reportarErro(new Error('erro de teste'))).not.toThrow()
    expect(() => reportarErro(new Error('com contexto'), { rota: '/api/x' })).not.toThrow()
  })

  // NAO COBERTO, e de proposito: o `try/catch` dentro de `reportarErro` so
  // corre com o modulo LIGADO, e a suite roda sem DSN. Espionar o export do
  // SDK nao e possivel em ESM — o namespace do modulo nao e configuravel.
  //
  // Ficaria a opcao de injetar a funcao de captura so para o teste ver, o que
  // e desenhar o codigo para o teste em vez de para o problema. Preferi deixar
  // descoberto e escrito aqui, em vez de uma cobertura que finge.

  it('nao aceita valor nao-Error sem quebrar', () => {
    // `catch` pega qualquer coisa: string, objeto, undefined.
    expect(() => reportarErro('texto solto')).not.toThrow()
    expect(() => reportarErro(undefined)).not.toThrow()
    expect(() => reportarErro({ algo: 'estranho' })).not.toThrow()
  })
})
