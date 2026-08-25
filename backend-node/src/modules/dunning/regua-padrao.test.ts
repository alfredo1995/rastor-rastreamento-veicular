import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderMessage } from './dunning.worker.js'

/**
 * A REGUA PADRAO (`prisma/seed-regua.mjs`) — o que ela promete tem de existir.
 *
 * ─── O defeito que este arquivo existe para pegar ─────────────────────
 * `renderMessage` troca `{cliente_nome}` pelo nome e **devolve o proprio
 * `{fulano}`** quando a chave nao existe. Nao lanca, nao avisa, nao registra:
 * a mensagem sai com a chave crua e quem le e o CLIENTE.
 *
 * Ja aconteceu neste sistema — `{telefone}` numa mensagem, `{numero}` no
 * codigo, e nada acusou. Uma letra trocada num seed que nao roda em teste
 * nenhum vira "Ola, {cliete_nome}!" no WhatsApp de 110 pessoas.
 *
 * ─── Por que o teste le o SEED, e nao uma copia ───────────────────────
 * Copiar os textos para ca criaria duas verdades: alguem corrige o seed, o
 * teste continua verde sobre o texto velho, e a guarda passa a proteger algo
 * que nao esta mais em producao. Aqui o arquivo de verdade e lido como texto.
 */

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const SEED = path.resolve(AQUI, '../../../prisma/seed-regua.mjs')

/**
 * As chaves que `montarVariaveis` (dunning.worker.ts) entrega.
 *
 * Escritas a mao de proposito: se alguem REMOVER uma variavel de la, o teste
 * abaixo continua passando — mas o outro, que compara com a fonte, reprova.
 */
const VARIAVEIS = ['cliente_nome', 'valor', 'vencimento', 'numero', 'link']

const fonteDoSeed = () => fs.readFileSync(SEED, 'utf8')

/** Toda `{chave}` que aparece dentro das mensagens e assuntos do seed. */
function chavesUsadas(): string[] {
  const src = fonteDoSeed()
  // So o bloco dos passos: o cabecalho do arquivo cita `{telefone}` e
  // `{numero}` ao CONTAR a historia do defeito, e contar nao e usar.
  const ini = src.indexOf('const PASSOS = [')
  const fim = src.indexOf('\nfunction resumo(')
  expect(ini, 'nao achei o bloco PASSOS no seed').toBeGreaterThan(-1)
  const bloco = src.slice(ini, fim > ini ? fim : undefined)

  return [...new Set([...bloco.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? ''))]
}

describe('regua de cobranca padrao', () => {
  it('toda variavel usada nas mensagens existe de verdade', () => {
    const desconhecidas = chavesUsadas().filter((k) => !VARIAVEIS.includes(k))

    expect(
      desconhecidas,
      'Variavel que `montarVariaveis` nao entrega. `renderMessage` devolve a ' +
        'chave crua, e quem le a mensagem e o cliente:\n  ' + desconhecidas.join('\n  ')
    ).toEqual([])
  })

  /**
   * O espelho: a lista acima tem de continuar batendo com a funcao.
   *
   * Sem isto, remover `{link}` de `montarVariaveis` deixaria o primeiro teste
   * verde — ele so olha o seed contra uma lista que tambem ficaria velha.
   */
  it('a lista de variaveis bate com montarVariaveis', () => {
    const worker = fs.readFileSync(path.join(AQUI, 'dunning.worker.ts'), 'utf8')
    const ini = worker.indexOf('export async function montarVariaveis(')
    expect(ini, 'nao achei montarVariaveis').toBeGreaterThan(-1)
    const corpo = worker.slice(ini, worker.indexOf('\n}', ini))

    for (const v of VARIAVEIS) {
      expect(corpo, `montarVariaveis nao entrega mais \`${v}\``).toContain(`${v}:`)
    }
  })

  /** Prova que o substituidor faz o que o teste acima assume. */
  it('chave desconhecida sai CRUA na mensagem — e por isso a guarda existe', () => {
    const vars = {
      cliente_nome: 'JOAO', valor: 'R$ 10,00', vencimento: '01/01/2026',
      numero: '7', link: 'https://x/y',
    }
    expect(renderMessage('Ola, {cliente_nome}!', vars)).toBe('Ola, JOAO!')
    expect(renderMessage('Ola, {cliete_nome}!', vars)).toBe('Ola, {cliete_nome}!')
  })

  /**
   * A regua nao pode nascer ligada.
   *
   * O agendador roda `runWorker(..., dryRun = false, ...)` para toda empresa
   * com `ativo = 1`: regua ligada MANDA MENSAGEM DE VERDADE para cliente real.
   * A decisao de 25/08/2026 foi nascer desligada, e quem liga e uma pessoa na
   * tela. Um `ativo: 1` no seed transformaria uma decisao em acidente.
   */
  it('o seed cria a regua DESLIGADA', () => {
    const src = fonteDoSeed()
    const criacao = src.slice(src.indexOf('dunning_rules.create('), src.indexOf('regraId = criada.id'))
    expect(criacao, 'a regua do seed nao pode nascer ativa').toContain('ativo: 0')
    expect(criacao).not.toContain('ativo: 1')
  })

  /**
   * E o passo de SUSPENSAO tambem nao.
   *
   * Ele poe `disabled: true` no dispositivo — o cliente para de ver o veiculo
   * no mapa. Alem disso, `TRACKING_SOMENTE_LEITURA=true` em producao faz a
   * acao falhar sempre, e passo que so sabe falhar ensina a ignorar o
   * historico.
   */
  it('o passo de bloqueio nasce desligado', () => {
    const src = fonteDoSeed()
    const i = src.indexOf("acao: 'bloquear'")
    expect(i, 'nao achei o passo de bloqueio').toBeGreaterThan(-1)

    // O `ativo` do passo fica ANTES da acao no objeto; pego a vizinhanca.
    const vizinhanca = src.slice(Math.max(0, i - 400), i + 200)
    expect(vizinhanca, 'o passo de bloqueio nao pode nascer ativo').toContain('ativo: 0')
  })

  /**
   * Canal sem integracao falha toda vez.
   *
   * A APOLLOSAT nao tem SMS configurado, e o seed vale para todas as empresas.
   * Se um dia SMS entrar aqui, que seja com alguem sabendo — e nao por copia
   * de um passo de WhatsApp.
   */
  it('nao usa canal que a empresa nao tem', () => {
    const usados = [...new Set(
      [...fonteDoSeed().matchAll(/canal: '(\w+)'/g)].map((m) => m[1] ?? '')
    )]
    expect(usados.sort()).toEqual(['email', 'sistema', 'whatsapp'])
  })
})
