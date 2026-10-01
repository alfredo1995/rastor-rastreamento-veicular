/**
 * O QUE CONTA COMO SENHA NESTE SISTEMA.
 *
 * ─── O estado ate 08/09/2026 ──────────────────────────────────────────
 *
 * `senha: z.string().min(6)`, e mais nada. Sem maximo, sem lista de recusa,
 * sem nada que impedisse `123456`. Uma conta de admin comprometida entrega a
 * empresa inteira: clientes, contratos, historico de posicao e as credenciais
 * de gateway — que sao cifradas no banco, mas a tela as edita.
 *
 * ─── O minimo de 12 nao foi inventado aqui ────────────────────────────
 *
 * Ele JA ERA a regra do projeto, em `prisma/seed-base.mjs`:
 *
 *     else if (senha.length < 12) problemas.push(`${variavel} tem menos de 12`)
 *
 * O seed exige 12 para criar o primeiro login de um servidor de producao — e
 * a API aceitava 6 para criar o segundo usuario, no minuto seguinte, pela
 * tela. A regra existia e nao alcancava o lugar por onde as contas realmente
 * nascem. Este arquivo aplica a decisao que ja tinha sido tomada.
 *
 * ─── Por que NAO ha exigencia de maiuscula, numero e simbolo ──────────
 *
 * Porque elas nao produzem senha forte: produzem `Senha@2026`. As seis contas
 * que este repositorio ja documentou sao a prova — `Super@2025`, `Admin@2025`,
 * `Teste@2026` cumprem as tres regras de composicao e sao adivinhaveis por
 * quem leu o `CLAUDE.md`. O que resiste a quebra offline e COMPRIMENTO, e o
 * que pega senha obvia e LISTA DE RECUSA. As duas coisas estao abaixo; a
 * terceira, que so atrapalha, nao esta.
 *
 * ─── O MAXIMO, que e um defeito de verdade e nao um capricho ──────────
 *
 * `bcrypt` TRUNCA a senha em 72 bytes, em silencio. Exercitado com o proprio
 * pacote do projeto em 08/09/2026:
 *
 *     bcrypt.compare('A'.repeat(72) + 'TOTALMENTE-OUTRA-COISA', hashDe72As)
 *     -> true
 *
 * Ou seja: hoje, sem maximo, quem escolhe uma frase-senha longa tem apenas os
 * 72 primeiros bytes valendo, e **duas senhas diferentes abrem a mesma conta**
 * desde que os 72 primeiros bytes coincidam. Quem confere so o comeco entra.
 *
 * Recusar acima de 72 e melhor que truncar: a pessoa descobre AGORA que o
 * final da senha dela nao conta, em vez de acreditar num segredo maior do que
 * o que o sistema guarda. E 72 e contado em BYTES, e nao em caracteres: `ç` e
 * `ã` ocupam dois, e um emoji ocupa quatro — uma senha de 40 caracteres em
 * portugues pode passar de 72 bytes sem ninguem imaginar.
 *
 * ─── Duas perguntas diferentes, como em `core/documento.ts` ───────────
 *
 * Aqui ha UMA pergunta ("esta senha pode ser gravada?") e ela vale igual em
 * toda porta que grava senha. O LOGIN nao usa este arquivo, de proposito: ele
 * confere o hash do que ja esta gravado, e aplicar a politica ali trancaria
 * para fora quem tem senha antiga — trocaria um problema de forca de senha
 * por um de acesso, sem melhorar nada. Senha velha continua entrando, e so
 * deixa de poder ser REGRAVADA como esta.
 */

import { z } from 'zod'

/** O que o bcrypt realmente considera. Ver o cabecalho. */
export const MAXIMO_DE_BYTES = 72

/**
 * O comprimento minimo exigido — `0` significa SEM MINIMO.
 *
 * ─── Era 12; o dono mandou tirar em 01/10/2026 ────────────────────────
 *
 * O minimo de 12 veio do `seed-base.mjs` e alcancou a API em 08/09/2026 (o
 * cabecalho acima conta a historia inteira, e ela continua valendo como
 * raciocinio). Na pratica ele barrou o dono cadastrando a senha combinada com
 * o cliente na tela de Empresas, e a decisao de 01/10/2026 foi retirar a
 * limitacao de comprimento.
 *
 * **O que isso custa, dito na cara:** comprimento e a unica coisa que protege
 * contra quebra offline de um hash vazado. Sem minimo, uma senha de seis
 * caracteres cai em segundos num GPU moderno, e nenhuma das outras regras
 * daqui compensa isso — elas pegam senha OBVIA, nao senha CURTA.
 *
 * **O que continua de pe:** a lista de recusa, a conferencia de repeticao e
 * sequencia (que, sem minimo, ficou mais severa em senha curta: `abc` e
 * sequencia), a conferencia contra o proprio nome e e-mail, e o teto de 72
 * bytes do bcrypt — este ultimo nao e politica, e defeito de truncamento.
 *
 * Voltar a exigir comprimento e trocar este zero: nada mais precisa mudar
 * aqui, e as guardas em `config/minimo-da-senha.test.ts` cobram a tela
 * sozinhas.
 */
export const MINIMO_DE_CARACTERES = 0

/**
 * Senha que nao pode existir, por mais longa que seja.
 *
 * A lista e curta de proposito. Ela nao tenta ser um dicionario — isso e
 * trabalho de biblioteca, e uma lista de 10 mil linhas dentro do repositorio
 * envelhece e ninguem revisa. Ela cobre os dois casos que ACONTECEM aqui:
 *
 *  - a senha que alguem digita para vencer um campo obrigatorio sem pensar;
 *  - **as senhas que estao escritas neste repositorio**, que e o caso concreto
 *    e o mais perigoso, porque quem le o `CLAUDE.md` as conhece. O
 *    `seed-base.mjs` ja recusava as duas dele em producao; aqui elas passam a
 *    ser recusadas em toda porta, inclusive na tela de Usuarios.
 *
 * Comparada sem diferenciar maiuscula: `admin@2025` e `Admin@2025` sao a mesma
 * senha para quem esta adivinhando.
 */
const RECUSADAS = new Set(
  [
    // As que este repositorio documenta.
    'Super@2025',
    'Admin@2025',
    'Teste@2026',
    // As que aparecem em toda lista de senha vazada.
    'senha',
    'senha123',
    '123456',
    '1234567890',
    '123456789012',
    'password',
    'password123',
    'qwerty',
    'qwerty123',
    'admin',
    'admin123',
    'administrador',
    'rastor',
    'rastor123',
    'mudar123',
    'trocar123',
    'abc123',
  ].map((s) => s.toLowerCase()),
)

/** Quem esta cadastrando — para a senha nao poder ser o proprio dado da conta. */
export interface ContextoDaConta {
  email?: string | null
  nome?: string | null
}

/**
 * Um unico caractere repetido, ou uma sequencia do teclado/alfabeto.
 *
 * `aaaaaaaaaaaa` e `123456789012` tem doze caracteres e resistem a nada. Sem
 * isto, o minimo de 12 seria contornado com a mesma tecla apertada doze vezes
 * — que e exatamente o que uma pessoa apressada faz quando o formulario
 * recusa a senha dela.
 */
function ehRepeticaoOuSequencia(senha: string): boolean {
  const s = senha.toLowerCase()

  if (/^(.)\1+$/.test(s)) return true

  const ALFABETO = 'abcdefghijklmnopqrstuvwxyz'
  const DIGITOS = '01234567890123456789'
  const TECLADO = 'qwertyuiopasdfghjklzxcvbnm'

  for (const fonte of [ALFABETO, DIGITOS, TECLADO]) {
    const invertida = [...fonte].reverse().join('')
    if (fonte.includes(s) || invertida.includes(s)) return true
  }

  return false
}

/**
 * O trecho identificavel de um e-mail ou nome, para comparar com a senha.
 *
 * De `alfredo.gomes@empresa.com.br` sai `alfredo` e `gomes`: e a parte que
 * alguem usaria como senha. Pedacos de tres letras ou menos ficam de fora —
 * senao um nome como "Ana" recusaria toda senha que contenha "ana", inclusive
 * dentro de outra palavra.
 */
function pedacosIdentificaveis(contexto: ContextoDaConta): string[] {
  const bruto = [contexto.email?.split('@')[0] ?? '', contexto.nome ?? ''].join(' ')
  return bruto
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 3)
}

/**
 * Por que esta senha NAO pode ser gravada — ou `null` se ela pode.
 *
 * Devolve o MOTIVO, e nao um booleano, porque a pessoa precisa saber o que
 * corrigir. "Senha invalida" faz tentar de novo no escuro.
 */
export function motivoDeSenhaFraca(senha: unknown, contexto: ContextoDaConta = {}): string | null {
  if (typeof senha !== 'string' || senha.length === 0) {
    return 'Informe uma senha.'
  }

  // `MINIMO_DE_CARACTERES === 0` desliga a conferencia inteira — ver a
  // constante. Sem o `> 0`, o `<` compararia contra zero e nunca seria
  // verdadeiro, o que daria no mesmo por acidente e nao por decisao escrita.
  if (MINIMO_DE_CARACTERES > 0 && senha.length < MINIMO_DE_CARACTERES) {
    return `A senha precisa de pelo menos ${MINIMO_DE_CARACTERES} caracteres. Comprimento e o que protege de verdade — uma frase que voce lembre vale mais que uma palavra com simbolos.`
  }

  // BYTES, e nao caracteres. Ver o cabecalho: acento ocupa dois.
  const bytes = Buffer.byteLength(senha, 'utf8')
  if (bytes > MAXIMO_DE_BYTES) {
    return `A senha passa de ${MAXIMO_DE_BYTES} bytes (esta com ${bytes}; acento e emoji ocupam mais de um). O bcrypt ignora o que passa disso, entao o final da sua senha nao valeria nada — encurte para o que voce escrever ser o que protege a conta.`
  }

  if (RECUSADAS.has(senha.toLowerCase())) {
    return 'Esta senha e conhecida publicamente — algumas estao escritas na documentacao deste proprio sistema. Escolha outra.'
  }

  if (ehRepeticaoOuSequencia(senha)) {
    return 'A senha e uma repeticao ou uma sequencia do teclado. Ela tem o comprimento exigido e nao resiste a nada.'
  }

  const minuscula = senha.toLowerCase()
  for (const pedaco of pedacosIdentificaveis(contexto)) {
    if (minuscula.includes(pedaco)) {
      return 'A senha contem o proprio nome ou e-mail da conta. E o primeiro palpite de quem sabe quem voce e.'
    }
  }

  return null
}

/**
 * O campo de senha para os schemas de rota.
 *
 * Existe para a regra viver num lugar so. Antes deste arquivo havia
 * `z.string().min(6)` copiado em `users.controller.ts` (duas vezes) e em
 * `tenants.schema.ts`, e tres copias divergem no primeiro ajuste — foi
 * exatamente assim que o minimo de 12 do seed nunca chegou a API.
 *
 * O `contexto` (nome e e-mail) nao entra aqui: no Zod o campo nao enxerga os
 * irmaos dele. A conferencia contra o proprio nome acontece no serviço, onde
 * o corpo inteiro esta disponivel.
 */
export const campoDeSenha = () =>
  z.string().superRefine((valor, ctx) => {
    const motivo = motivoDeSenhaFraca(valor)
    if (motivo) ctx.addIssue({ code: z.ZodIssueCode.custom, message: motivo })
  })
