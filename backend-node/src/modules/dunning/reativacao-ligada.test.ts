/**
 * Todo caminho que marca fatura como PAGA tem de chamar a reativacao.
 *
 * ─── Por que uma guarda de texto, e nao so os testes de unidade ───────
 *
 * `dunning.reativacao.test.ts` prova que a FUNCAO faz a coisa certa. Ele
 * continuaria verde com a funcao nao sendo chamada por ninguem — que e
 * exatamente o estado em que o sistema estava ate hoje: `blockClientDevices`
 * aceitava `suspender: false` desde sempre, e nenhum webhook o usava.
 *
 * O que fazia parecer que usava eram DUAS LINHAS DE COMENTARIO em
 * `webhooks.routes.ts` dizendo que o pagamento "pode desbloquear rastreador".
 * Quem lesse o arquivo concluiria que sim. Por isso esta guarda **remove os
 * comentarios antes de procurar**: comentario nao desbloqueia ninguem, e foi
 * um comentario que escondeu a falha por meses.
 *
 * ─── Por que ela afirma sobre a COLHEITA ──────────────────────────────
 *
 * Tres vezes neste projeto uma guarda de texto nasceu cega e passou verde sem
 * enxergar nada. O padrao que resolve e sempre o mesmo: nao basta o casador
 * dizer "nao achei problema" — o teste tem de provar que o EXTRATOR trouxe
 * alguma coisa. Por isso ha um teste que conta os arquivos lidos e o tamanho
 * do que sobrou depois de tirar os comentarios.
 */

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Arquivos que transicionam uma fatura para `pago`. */
const CAMINHOS_DE_PAGAMENTO = [
  'src/modules/webhooks/webhooks.routes.ts',
  'src/modules/webhooks/webhook-de-gateway.ts',
  'src/modules/cobrancas/cobrancas.service.ts',
]

const CHAMADA = 'reativarAposPagamento'

/** Le o arquivo SEM comentarios de bloco nem de linha. */
function codigoSemComentarios(rel: string): string {
  const bruto = readFileSync(join(process.cwd(), rel), 'utf8')
  return bruto
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .map((l) => l.replace(/\/\/.*$/, ''))
    .join('\n')
}

describe('a reativacao por pagamento esta ligada', () => {
  it('o extrator enxerga — os arquivos existem e sobrou codigo apos limpar comentarios', () => {
    // Sem esta afirmacao, um caminho errado ou um regex que apagasse o arquivo
    // inteiro fariam todos os testes abaixo passarem sobre uma string vazia.
    for (const rel of CAMINHOS_DE_PAGAMENTO) {
      const codigo = codigoSemComentarios(rel)
      expect(codigo.length, `${rel} ficou vazio apos remover comentarios`).toBeGreaterThan(500)
      expect(codigo, `${rel} deveria conter 'pago'`).toContain('pago')
    }
    expect(CAMINHOS_DE_PAGAMENTO.length).toBe(3)
  })

  it.each(CAMINHOS_DE_PAGAMENTO)('%s chama a reativacao em CODIGO, nao em comentario', (rel) => {
    const codigo = codigoSemComentarios(rel)
    expect(
      codigo,
      `${rel} marca fatura como paga e nao chama ${CHAMADA}(). ` +
        'Cliente que pagou continuaria sem ver o proprio veiculo.'
    ).toContain(`${CHAMADA}(`)
  })

  it('a guarda REPROVA quando a chamada existe so em comentario', () => {
    // Exercita o detector contra o defeito original, em vez de confiar que
    // ele enxergaria. Este era, literalmente, o estado de webhooks.routes.ts.
    const soComentario = `
      const x = 1
      // aqui o pagamento pode chamar reativarAposPagamento(tenantId, id)
      /* e ${CHAMADA}(a, b) tambem apareceria aqui */
      await prisma.invoices.update({ data: { status: 'pago' } })
    `
    const limpo = soComentario
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .split('\n')
      .map((l) => l.replace(/\/\/.*$/, ''))
      .join('\n')
    expect(limpo).not.toContain(`${CHAMADA}(`)
  })

  it('todos os caminhos importam a funcao do modulo de dunning', () => {
    for (const rel of CAMINHOS_DE_PAGAMENTO) {
      const codigo = codigoSemComentarios(rel)
      expect(codigo, `${rel} nao importa ${CHAMADA}`).toMatch(
        /import\s*\{[^}]*reativarAposPagamento[^}]*\}\s*from\s*['"][^'"]*dunning\.reativacao\.js['"]/
      )
    }
  })
})
