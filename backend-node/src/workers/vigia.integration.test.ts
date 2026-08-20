import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, type ApiDeTeste } from '../test-support/api.js'
import { vigiar, ultimoDiagnostico, _paraTeste, _zerarMemoriaDeAviso } from './vigia.js'
import { env } from '../config/env.js'

/**
 * O vigia existe para que defeito nao dependa de alguem reparar por acaso.
 *
 * Em 20/08/2026 foram oito defeitos num dia, ZERO denunciados por um sinal.
 * Antes disso a fila de WhatsApp passou tres meses parada. Estes testes fixam
 * as duas coisas que fazem o vigia servir para alguma coisa:
 *
 *  1. Ele roda inteiro mesmo quando uma verificacao quebra — deixar de rodar
 *     em silencio seria repetir o problema que ele veio resolver.
 *  2. A rota nao entrega numero de negocio para quem nao tem o segredo.
 */

let api: ApiDeTeste

beforeAll(async () => {
  api = await subirApi()
  await api.autenticar()
})

afterAll(async () => {
  await api.encerrar()
})

describe('vigia — o diagnostico', () => {
  it('roda todas as verificacoes e devolve uma resposta por verificacao', async () => {
    const d = await vigiar()

    expect(d.verificacoes).toHaveLength(_paraTeste.VERIFICACOES.length)
    expect(d.verificado_em).toBeTypeOf('string')

    for (const v of d.verificacoes) {
      expect(v.nome).toBeTruthy()
      expect(['critico', 'aviso']).toContain(v.gravidade)
      expect(v.detalhe).toBeTruthy()
    }
  })

  it('`ok` depende so dos CRITICOS — aviso nao derruba o sistema', async () => {
    const d = await vigiar()
    const criticosQuebrados = d.verificacoes.filter((v) => !v.ok && v.gravidade === 'critico')
    expect(d.ok).toBe(criticosQuebrados.length === 0)
    expect(d.criticos_quebrados).toBe(criticosQuebrados.length)
  })

  it('guarda o ultimo diagnostico para quem quiser o barato', async () => {
    await vigiar()
    expect(ultimoDiagnostico()).not.toBeNull()
    expect(ultimoDiagnostico()?.verificacoes.length).toBe(_paraTeste.VERIFICACOES.length)
  })

  it('verificacao que QUEBRA nao derruba as outras, e entra como nao-ok', async () => {
    // Deixar de rodar em silencio e tao ruim quanto acusar problema: o vigia
    // ficaria verde por nao ter olhado. Aqui uma verificacao e sabotada e o
    // resultado dela tem de aparecer como problema, com as demais intactas.
    // Referencia presa numa `const` ANTES do await: reler
    // `_paraTeste.VERIFICACOES[0]` depois dele e o que o `require-atomic-updates`
    // acusa, e com razao — nada garante que seja o mesmo objeto.
    const verificacao = _paraTeste.VERIFICACOES[0]
    const original = verificacao.contar
    verificacao.contar = async () => {
      throw new Error('consulta quebrada de proposito')
    }
    try {
      const d = await vigiar()
      const sabotada = d.verificacoes[0]
      expect(sabotada.ok).toBe(false)
      expect(sabotada.erro).toContain('de proposito')
      expect(sabotada.valor).toBe(-1)
      // As outras rodaram.
      expect(d.verificacoes.slice(1).every((v) => v.erro === undefined)).toBe(true)
    } finally {
      verificacao.contar = original
    }
  })
})

describe('vigia — quando avisar (a regra que faz o alerta sobreviver)', () => {
  // O vigia roda a cada 10 min. Avisar em toda rodada em que algo esta errado
  // daria seis mensagens por hora dizendo a mesma coisa, e em duas horas
  // ninguem mais le. Alerta repetido nao e mais seguranca: e menos, porque
  // ensina a ignorar.
  //
  // A suite roda com o Telegram DESLIGADO, que e o estado de producao hoje.
  // Aqui se fixa o contrato visivel: o campo `aviso` diz o que foi feito, e
  // com o canal desligado ele nao inventa que avisou.

  it('diz o que fez com o canal, em vez de agir em silencio', async () => {
    _zerarMemoriaDeAviso()
    const d = await vigiar()
    expect(d.aviso).toBeTypeOf('string')
    expect(d.aviso).toBe('nenhum canal configurado')
  })

  it('rodar de novo nao muda o que o canal reporta', async () => {
    const a = await vigiar()
    const b = await vigiar()
    expect(b.aviso).toBe(a.aviso)
  })
})

describe('vigia — a rota que o monitor externo le', () => {
  it('sem o segredo, responde 404 e nao conta nada', async () => {
    const r = await api.get('/api/health/vigia')
    expect(r.status).toBe(404)
    expect(r.json?.verificacoes).toBeUndefined()
    expect(r.json?.criticos_quebrados).toBeUndefined()
  })

  it('com segredo errado, tambem 404 — nao confirma que a rota existe', async () => {
    const r = await api.get('/api/health/vigia', { headers: { 'x-vigia-token': 'chute' } })
    expect(r.status).toBe(404)
  })

  it('a simulacao devolve 503 sem nada estar errado, e diz que e simulacao', async () => {
    // Montar o alerta e nunca ve-lo disparar deixa a duvida que este sistema
    // veio resolver. Sem isto, a unica forma de saber se o alarme toca e ter um
    // incidente de verdade — e ai o numero errado so aparece tarde demais.
    if (!env.VIGIA_TOKEN) return
    const r = await api.get('/api/health/vigia?simular=falha', {
      headers: { 'x-vigia-token': env.VIGIA_TOKEN },
    })
    expect(r.status).toBe(503)
    expect(r.json.simulacao).toBe(true)
    // Precisa ser obvio no corpo que nada esta errado, para quem receber o
    // alerta nao sair investigando um problema que nao existe.
    expect(r.json.verificacoes[0].detalhe).toContain('SIMULACAO')
  })

  it('a simulacao tambem exige o segredo — 404 sem ele', async () => {
    const r = await api.get('/api/health/vigia?simular=falha')
    expect(r.status).toBe(404)
  })

  it('com o segredo certo, devolve o diagnostico e o codigo que o monitor entende', async () => {
    if (!env.VIGIA_TOKEN) {
      // Sem VIGIA_TOKEN no ambiente a rota fica desligada de proposito. O
      // teste acima ja cobre esse estado; aqui nao ha o que exercitar.
      return
    }
    const r = await api.get('/api/health/vigia', { headers: { 'x-vigia-token': env.VIGIA_TOKEN } })

    // 200 quando saudavel, 503 quando invariante quebrada — e o que faz um
    // monitor de disponibilidade comum virar monitor de regra de negocio.
    expect([200, 503]).toContain(r.status)
    expect(r.json.verificacoes.length).toBe(_paraTeste.VERIFICACOES.length)
    expect(r.status === 200).toBe(r.json.ok)
  })
})
