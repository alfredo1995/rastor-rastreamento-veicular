import { describe, it, expect } from 'vitest'
import { adaptadorInterCom } from './inter.adaptador.js'
import { InterCliente } from './inter-cliente.js'
import { precisaConsultar } from '../porta.js'

/**
 * O QUE ESTES TESTES PROVAM — E O QUE ELES NAO PROVAM.
 *
 * Provam a TRADUCAO: status, `seuNumero` cortado em 15, reais decimais,
 * endereco obrigatorio, baixa com motivo, e o webhook que as vezes traz o
 * evento e as vezes nao. **Nao provam** os nomes de campo — nao ha conta PJ no
 * Inter. `registro.ts` marca `exercitado: false`.
 */

function interFalso(respostas: Record<string, unknown>) {
  const chamadas: Array<{ metodo: string; caminho: string; corpo?: Record<string, unknown> }> = []
  const api = new InterCliente({
    clientId: 'id', clientSecret: 'seg', certificado: 'c', chavePrivada: 'k',
    baseUrl: '', sandbox: true, tenantId: BigInt(1),
  })

  // @ts-expect-error substituicao proposital para teste
  api.chamar = async (metodo, caminho, corpo) => {
    chamadas.push({ metodo, caminho, corpo })
    for (const [padrao, resposta] of Object.entries(respostas)) {
      const [m, c] = padrao.split(' ')
      if (m === metodo && caminho.startsWith(c)) return { success: true, http_code: 200, data: resposta }
    }
    return { success: false, http_code: 404, data: null, error: 'sem resposta falsa' }
  }
  return { api, chamadas }
}

const PAGADOR = {
  nome: 'MARIA SILVA', documento: '12345678901', email: 'maria@exemplo.com',
  telefone: '11988887777', cep: '01310100', endereco: 'AV PAULISTA', numero: '1000',
  bairro: 'BELA VISTA', cidade: 'SAO PAULO', uf: 'SP',
}

const PEDIDO = {
  valor: 150.5, vencimento: new Date('2026-09-10T00:00:00Z'), descricao: 'Mensalidade',
  referenciaExterna: 'fat-42', meio: 'boleto' as const, pagador: PAGADOR,
}

// ────────────────────────────────────────────────────────────

describe('Inter — status', () => {
  const casos: Array<[string, string]> = [
    ['EM_PROCESSAMENTO', 'pendente'], ['A_RECEBER', 'pendente'],
    ['RECEBIDO', 'pago'], ['MARCADO_RECEBIDO', 'pago'],
    ['ATRASADO', 'atrasado'],
    ['CANCELADO', 'cancelado'], ['EXPIRADO', 'cancelado'],
  ]

  for (const [doInter, doRastor] of casos) {
    it(`${doInter} vira ${doRastor}`, async () => {
      const { api } = interFalso({
        'GET /cobranca/v3/cobrancas': { cobranca: { codigoSolicitacao: 'x', situacao: doInter, valorNominal: 10 } },
      })
      const r = await adaptadorInterCom(api).consultarCobranca('x')
      expect(r.ok && r.dados.status).toBe(doRastor)
    })
  }
})

describe('Inter — emissão', () => {
  /**
   * `seuNumero` cabe 15 caracteres. Referencia maior e RECUSADA — e cortar no
   * fim preserva o prefixo, que e o que identifica a origem. Referencia
   * cortada ainda reconcilia; recusada nem chega a existir.
   */
  it('corta seuNumero em 15 caracteres', async () => {
    const { api, chamadas } = interFalso({
      'POST /cobranca/v3/cobrancas': { codigoSolicitacao: 'cs-1' },
      'GET /cobranca/v3/cobrancas': { cobranca: { codigoSolicitacao: 'cs-1', situacao: 'A_RECEBER', valorNominal: 150.5 } },
    })

    await adaptadorInterCom(api).criarCobranca(
      { ...PEDIDO, referenciaExterna: 'fatura-numero-muito-comprida-2026' }, 'x')

    const enviado = (chamadas[0].corpo as Record<string, unknown>).seuNumero as string
    expect(enviado.length).toBe(15)
    expect(enviado).toBe('fatura-numero-m')
  })

  /**
   * Reais decimais, como o Mercado Pago — e NAO centavos, como Cora e Efi.
   * Os quatro adaptadores sao vizinhos, o que torna a confusao facil.
   */
  it('manda valor em REAIS, não em centavos', async () => {
    const { api, chamadas } = interFalso({
      'POST /cobranca/v3/cobrancas': { codigoSolicitacao: 'cs-1' },
      'GET /cobranca/v3/cobrancas': { cobranca: { codigoSolicitacao: 'cs-1', situacao: 'A_RECEBER', valorNominal: 150.5 } },
    })
    await adaptadorInterCom(api).criarCobranca(PEDIDO, 'x')
    expect((chamadas[0].corpo as Record<string, unknown>).valorNominal).toBe(150.5)
  })

  /**
   * A emissao devolve SO o `codigoSolicitacao`: o registro do boleto e
   * assincrono, e linha digitavel e Pix vem na consulta. Sem a segunda
   * chamada, a cobranca voltaria sem nada que o cliente pudesse pagar.
   */
  it('consulta depois de emitir, para ter linha digitável e Pix', async () => {
    const { api, chamadas } = interFalso({
      'POST /cobranca/v3/cobrancas': { codigoSolicitacao: 'cs-9' },
      'GET /cobranca/v3/cobrancas': {
        cobranca: { codigoSolicitacao: 'cs-9', situacao: 'A_RECEBER', valorNominal: 150.5, dataVencimento: '2026-09-10' },
        boleto: { linhaDigitavel: '00190500954014481606906809350314337370000000100' },
        pix: { pixCopiaECola: '00020126...5204' },
      },
    })

    const r = await adaptadorInterCom(api).criarCobranca(PEDIDO, 'x')
    expect(chamadas.map((c) => c.metodo)).toEqual(['POST', 'GET'])
    expect(r.ok && r.dados.linhaDigitavel).toContain('00190500')
    expect(r.ok && r.dados.pix?.copiaECola).toBe('00020126...5204')
  })

  /**
   * Se a consulta falhar, a cobranca EXISTE mesmo assim — ela foi criada.
   * Devolver erro aqui faria o sistema achar que nao emitiu e emitir de novo,
   * criando dois boletos para a mesma fatura.
   */
  it('consulta que falha não desfaz a emissão', async () => {
    const { api } = interFalso({ 'POST /cobranca/v3/cobrancas': { codigoSolicitacao: 'cs-7' } })
    const r = await adaptadorInterCom(api).criarCobranca(PEDIDO, 'x')
    expect(r.ok, 'a cobranca foi criada; so faltou o detalhe').toBe(true)
    expect(r.ok && r.dados.id).toBe('cs-7')
    expect(r.ok && r.dados.linhaDigitavel).toBeNull()
  })

  it('recusa antes de chamar quando falta endereço', async () => {
    for (const [remocao, esperado] of [
      [{ endereco: null }, 'endereço'], [{ cidade: null }, 'cidade'],
      [{ uf: null }, 'UF'], [{ cep: '123' }, 'CEP'],
    ] as const) {
      const { api, chamadas } = interFalso({})
      const r = await adaptadorInterCom(api).criarCobranca(
        { ...PEDIDO, pagador: { ...PAGADOR, ...remocao } }, 'x')
      expect(r.ok, `deveria recusar sem ${esperado}`).toBe(false)
      expect(!r.ok && r.erro).toContain(esperado)
      expect(chamadas.length).toBe(0)
    }
  })

  it('carnê e cartão devolvem naoSuportado', async () => {
    const a = adaptadorInterCom(interFalso({}).api)
    const carne = await a.criarCobranca({ ...PEDIDO, parcelas: 3 }, 'x')
    const cartao = await a.criarCobranca({ ...PEDIDO, meio: 'cartao' }, 'x')
    expect(!carne.ok && carne.naoSuportado).toBe(true)
    expect(!cartao.ok && cartao.naoSuportado).toBe(true)
  })
})

describe('Inter — cancelamento', () => {
  /**
   * "Cancelar" no Inter chama-se BAIXAR e exige um MOTIVO. Sem o campo o Inter
   * recusa, e o erro fala de campo obrigatorio — nao de cancelamento.
   */
  it('baixa com motivo, porque sem motivo o Inter recusa', async () => {
    const { api, chamadas } = interFalso({ 'POST /cobranca/v3/cobrancas': {} })
    const r = await adaptadorInterCom(api).cancelarCobranca('cs-1')
    expect(r.ok).toBe(true)
    expect(chamadas[0].caminho).toContain('/cancelar')
    expect((chamadas[0].corpo as Record<string, unknown>).motivoCancelamento).toBeTruthy()
  })
})

describe('Inter — webhook', () => {
  /**
   * Diferente de Cora e Efi, o Inter costuma mandar o evento COMPLETO. Quando
   * manda, nao ha segunda chamada — e o caminho mais barato.
   */
  it('evento com situação conhecida vira evento pronto, sem consulta', () => {
    const leitura = adaptadorInterCom(interFalso({}).api).interpretarWebhook({
      cobranca: { codigoSolicitacao: 'cs-5', situacao: 'RECEBIDO', valorTotalRecebido: 150.5, dataHoraSituacao: '2026-09-05T14:20:00Z' },
    }, {})

    expect(precisaConsultar(leitura)).toBe(false)
    expect(leitura && 'status' in leitura && leitura.status).toBe('pago')
    expect(leitura && 'valorPago' in leitura && leitura.valorPago).toBe(150.5)
  })

  /**
   * Ha eventos de aviso sem situacao. Adivinhar "pago" por omissao marcaria
   * como paga uma cobranca que so mudou de mensagem — entao pede consulta.
   */
  it('evento sem situação reconhecível pede consulta, não adivinha', () => {
    const leitura = adaptadorInterCom(interFalso({}).api).interpretarWebhook({
      cobranca: { codigoSolicitacao: 'cs-6' },
    }, {})
    expect(precisaConsultar(leitura)).toBe(true)
  })

  it('payload sem identificador não é lido', () => {
    expect(adaptadorInterCom(interFalso({}).api).interpretarWebhook({}, {})).toBeNull()
  })

  it('a consulta resolve o que o evento não contou', async () => {
    const { api } = interFalso({
      'GET /cobranca/v3/cobrancas': { cobranca: { codigoSolicitacao: 'cs-6', situacao: 'RECEBIDO', valorNominal: 99 } },
    })
    const evento = await adaptadorInterCom(api).resolverWebhook!({ referencia: 'cs-6', eventoOriginal: 'inter.x' })
    expect(evento?.status).toBe('pago')
    expect(evento?.valorPago).toBe(99)
  })
})

describe('Inter — capacidades', () => {
  it('boleto com Pix e nada além', () => {
    const cap = adaptadorInterCom(interFalso({}).api).capacidades
    expect(cap.boleto).toBe(true)
    expect(cap.pix).toBe(true)
    expect(cap.carne).toBe(false)
    expect(cap.assinatura).toBe(false)
    expect(cap.cartao, 'cartao e produto separado no Inter').toBe(false)
  })
})
