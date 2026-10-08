/**
 * O TELEFONE COMO O PAINEL GUARDA — e por que o 55 na frente e um defeito.
 *
 * ─── O prejuizo real, medido em 08/10/2026 ────────────────────────────
 *
 * Relato do dono: "os leads, por exemplo o numero 11991785801, estao ficando
 * salvos como (55) 119917858, ai nao ta dando pra discar".
 *
 * Medido no banco de producao no mesmo dia: a DRIVE RASTREAMENTO (empresa 65)
 * tinha **1.018 leads** com treze digitos no telefone, todos comecando em 55 —
 * a carteira dela inteira, subida por planilha exportada de sistema que grava
 * no formato internacional (`5511991785801`).
 *
 * O painel nao recusou nada e nao avisou nada: `varchar(20)` cabe, e a tela
 * mascara com a regra brasileira — que le os dois primeiros digitos como DDD.
 * Entao `5511991785801` virava "(55) 11991-7858": o 55 ocupando o lugar do
 * DDD, o 11 engolido pelo prefixo, e o ultimo digito do numero cortado pelo
 * teto de onze. Tres defeitos num campo so, e nenhum deles visivel como erro —
 * so como "o telefone esta errado" na hora de ligar para o cliente.
 *
 * ─── A regra, e so ela ────────────────────────────────────────────────
 *
 * Telefone brasileiro tem 10 digitos (fixo) ou 11 (celular). Com o codigo do
 * pais na frente, 12 ou 13. Tirar os dois primeiros digitos SO quando o que
 * sobra tem o tamanho de um numero daqui e o que separa "codigo do pais" de
 * "DDD 55" — que nao existe: nao ha DDD 55 no Brasil, mas ha DDD 11, 13, 16,
 * 19, 31, 81 e 99, e todos eles aparecem nessas 1.018 linhas DEPOIS do 55.
 *
 * Nao valida nem recusa: devolve o numero na forma em que o painel discar, e
 * deixa passar intacto o que nao reconhece. Campo de cadastro que recusa o que
 * nao entende e campo que perde dado — e um telefone estranho gravado como
 * esta pode ser conferido por quem atende; um telefone apagado, nao.
 */

/** So os digitos, sem mascara nem espaco. */
export function digitosDoTelefone(valor: unknown): string {
  return String(valor ?? '').replace(/[^0-9]/g, '')
}

/**
 * O 55 do pais fora da frente — quando o que sobra e um telefone daqui.
 *
 * Recebe e devolve SO DIGITOS de proposito: a decisao depende do tamanho, e
 * mascara ("+55 (11) 99178-5801" tem 21 caracteres) mudaria a contagem.
 */
export function semCodigoDoPais(digitos: string): string {
  if (!digitos.startsWith('55')) return digitos
  if (digitos.length !== 12 && digitos.length !== 13) return digitos
  return digitos.slice(2)
}

/**
 * O telefone na forma que o cadastro guarda: digitos, sem o codigo do pais.
 *
 * E a forma que a BUSCA compara e que o `tel:` do cartao disca. Usada na
 * importacao de planilha (a porta por onde as 1.018 linhas entraram) e na
 * comparacao de identidade do funil — sem ela, `5511991785801` e
 * `11991785801` sao dois contatos diferentes para o mesmo cliente, e o
 * "pulado por telefone repetido" deixa de pegar a segunda subida da mesma
 * planilha.
 */
export function telefoneDoCadastro(valor: unknown): string {
  return semCodigoDoPais(digitosDoTelefone(valor))
}
