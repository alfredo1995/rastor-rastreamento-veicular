/**
 * O removedor de comentarios PRECISA funcionar em CRLF.
 *
 * Este arquivo existe porque a versao ingenua nao funcionava, e o sintoma era
 * verde: `/\/\/.*$/` nunca casa numa linha terminada em `\r`, porque em
 * JavaScript o `.` nao aceita terminador de linha e o `$`, sem a flag `m`, so
 * casa no fim da string. As guardas que dependiam disso passaram a aceitar
 * comentario como prova de codigo — exatamente o que existiam para impedir.
 */

import { describe, it, expect } from 'vitest'
import { semComentarios } from './sem-comentarios.js'

describe('semComentarios', () => {
  it('remove comentario de linha em arquivo CRLF — o defeito real', () => {
    const crlf = '// chama minhaFuncao(a)\r\nconst x = 1\r\n'
    expect(semComentarios(crlf)).not.toContain('minhaFuncao')
  })

  it('remove comentario de linha em arquivo LF', () => {
    expect(semComentarios('// chama minhaFuncao(a)\nconst x = 1\n')).not.toContain('minhaFuncao')
  })

  it('remove comentario de bloco, inclusive multilinha e CRLF', () => {
    const bloco = '/**\r\n * aqui minhaFuncao(a) aparece\r\n */\r\nconst x = 1\r\n'
    expect(semComentarios(bloco)).not.toContain('minhaFuncao')
  })

  it('PRESERVA o codigo de verdade', () => {
    const codigo = '// so um comentario\r\nawait minhaFuncao(a, b)\r\n'
    expect(semComentarios(codigo)).toContain('minhaFuncao(')
  })

  it('a versao ingenua REPROVA em CRLF — prova de que o teste enxerga', () => {
    // Guardado aqui para que ninguem "simplifique" o modulo de volta.
    const crlf = '// chama minhaFuncao(a)\r\nconst x = 1\r\n'
    const ingenua = crlf.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n')
    expect(ingenua).toContain('minhaFuncao')
  })
})
