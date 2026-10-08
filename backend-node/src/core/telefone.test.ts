import { describe, it, expect } from 'vitest'
import { digitosDoTelefone, semCodigoDoPais, telefoneDoCadastro, motivoDeTelefoneInvalido } from './telefone.js'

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

/**
 * O NONO DIGITO.
 *
 * A guarda tem DOIS lados, e o segundo e o que costuma faltar: ela cobra que o
 * celular incompleto seja recusado, e cobra que o FIXO de dez digitos e o
 * celular inteiro PASSEM. Guarda que so testa o primeiro lado fica verde com um
 * "recusa tudo que tem dez digitos", que bloquearia o telefone de empresa — e o
 * campo de cadastro passaria a perder dado, que e o erro oposto e pior.
 */
describe('o nono digito do celular', () => {
  it('recusa o celular de dez digitos (o 9 nao foi digitado)', () => {
    const motivo = motivoDeTelefoneInvalido('(44) 9998-0053')
    expect(motivo, 'passou um celular que nao completa chamada').toBeTruthy()
    expect(motivo).toContain('NOVE')
  })

  it('o FIXO de dez digitos passa — ele tem oito digitos de proposito', () => {
    expect(motivoDeTelefoneInvalido('(41) 3555-0100')).toBeNull()
    expect(motivoDeTelefoneInvalido('(11) 2345-6789')).toBeNull()
  })

  it('o celular inteiro passa, mascarado ou so em digitos', () => {
    expect(motivoDeTelefoneInvalido('(44) 99998-0053')).toBeNull()
    expect(motivoDeTelefoneInvalido('44999980053')).toBeNull()
  })

  it('o formato internacional de treze digitos passa', () => {
    // `5511991785801` e um celular inteiro: o 55 sai antes da contagem.
    expect(motivoDeTelefoneInvalido('5511991785801')).toBeNull()
    expect(motivoDeTelefoneInvalido('+55 (11) 99178-5801')).toBeNull()
  })

  it('recusa os onze digitos que o truncamento produz', () => {
    // A forma antiga de `telefoneImpossivel`: so que agora a regra vale para
    // QUALQUER DDD, e nao so para o 55 da frente — onze digitos no Brasil sao
    // sempre celular, e celular sempre comeca com 9.
    expect(motivoDeTelefoneInvalido('(55) 11986-9573')).toBeTruthy()
  })

  /*
   * ESTA AFIRMACAO ESTAVA INVERTIDA, e o teste segurava o defeito no lugar.
   *
   * A linha dizia `expect(motivoDeTelefoneInvalido('01839081457')).toBeTruthy()`
   * — ou seja, afirmava como CORRETO recusar `(018) 3908-1457`, um fixo
   * escrito com o zero de prefixo. Esse numero e dado real da empresa 2, e a
   * recusa deixou o cadastro dela sem poder ser gravado no mesmo dia em que a
   * faixa entrou.
   *
   * E o mesmo acidente de `mover a ultima parada para a frente TROCA as duas
   * de horario`: a guarda escrita junto com a regra herda a premissa da regra,
   * e passa a afirmar o defeito. Ver
   * [[parar-de-destruir-nao-e-parar-de-mover]].
   */
  it('numero que comeca em zero nao e julgado pela contagem de digitos', () => {
    // 0 + DDD + fixo de oito: onze digitos, terceira casa nao-9.
    expect(motivoDeTelefoneInvalido('01839081457')).toBeNull()
    expect(motivoDeTelefoneInvalido('(018) 3908-1457')).toBeNull()
    // Nao-geografico, que e o telefone que uma EMPRESA cadastra.
    expect(motivoDeTelefoneInvalido('08007771234')).toBeNull()
    expect(motivoDeTelefoneInvalido('0300 313 1234')).toBeNull()
  })

  it('o celular de Santa Maria (DDD 55 de verdade) passa', () => {
    expect(motivoDeTelefoneInvalido('55998765432')).toBeNull()
  })

  it('vazio, nulo e texto sem numero passam', () => {
    // Campo de cadastro que recusa o que nao entende perde dado: "nao tem"
    // continua "nao tem".
    expect(motivoDeTelefoneInvalido('')).toBeNull()
    expect(motivoDeTelefoneInvalido(null)).toBeNull()
    expect(motivoDeTelefoneInvalido('nao tem')).toBeNull()
  })

  it('o rotulo entra na mensagem — WhatsApp nao manda olhar o Telefone', () => {
    expect(motivoDeTelefoneInvalido('4499980053', 'WhatsApp')).toContain('WhatsApp')
  })
})
