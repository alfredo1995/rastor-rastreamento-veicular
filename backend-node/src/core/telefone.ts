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
 * pais na frente, 12 ou 13. Tirar os dois primeiros digitos SO nesses dois
 * tamanhos e o que separa "codigo do pais" de "DDD 55".
 *
 * **O DDD 55 EXISTE** — e Santa Maria, Uruguaiana e a regiao oeste do Rio
 * Grande do Sul. A primeira versao deste comentario afirmava o contrario
 * ("nao ha DDD 55 no Brasil") e a conclusao continuava certa pelo motivo
 * errado: o que torna o corte seguro nao e o DDD inexistir, e **nenhum numero
 * nacional ter 12 ou 13 digitos**. Justificativa errada sustentando regra
 * certa e o que autoriza a proxima pessoa a "corrigir" o tamanho e levar a
 * regra junto.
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

/**
 * O TELEFONE QUE NAO PODE EXISTIR — a assinatura do numero truncado.
 *
 * ─── O prejuizo real, medido em 08/10/2026 ────────────────────────────
 *
 * O relato de 08/10 ("esta ficando salvo como (55) 119917858, ai nao ta dando
 * pra discar") foi tratado como um problema de LEITURA: a mascara lia o 55
 * como DDD. Era, e o conserto cobriu as 1.018 linhas de treze digitos.
 *
 * Mas duas linhas ja tinham passado pelo caminho inteiro: alguem abriu a
 * ficha, a mascara antiga desenhou "(55) 11986-9573" cortando os dois ultimos
 * digitos, e o Salvar gravou **a mascara** de volta. O que ficou no banco tem
 * ONZE digitos — nao doze, nao treze. E onze digitos nao sao alcancados por
 * `semCodigoDoPais`, que exige 12 ou 13: o numero estragado passa intacto,
 * mascara de novo como "(55) 11986-9573" e **se grava de novo a cada Salvar**.
 * O defeito deixou de depender da planilha e passou a se auto-sustentar.
 *
 * Medido no banco em 08/10/2026, depois do delta: 2 de 1.379 leads nesse
 * estado, os dois na empresa 65. Nos dois, os dois ultimos digitos do celular
 * foram perdidos — um foi recuperado do backup de 07/10 (`5511986957338`), o
 * outro nasceu assim e nao existe em backup nenhum.
 *
 * ─── Por que ESTE formato pode ser recusado ───────────────────────────
 *
 * Numero de onze digitos no Brasil e obrigatoriamente CELULAR — DDD mais nove
 * digitos —, e o primeiro digito do celular e sempre 9. Entao o terceiro
 * digito de um numero de onze tem que ser 9.
 *
 * Com 55 na frente nao ha terceira leitura: ou o 55 e o DDD de Santa Maria (e
 * ai o terceiro digito tem que ser 9), ou e o codigo do pais do Brasil (e ai o
 * numero obedece as regras daqui de qualquer forma). `55` + terceiro digito
 * diferente de 9 em onze digitos e **impossivel nas duas leituras** — e e
 * exatamente o que o truncamento produz, porque ele empurra o primeiro digito
 * do DDD para a terceira casa.
 *
 * Por isso esta e a UNICA forma que o painel recusa. O resto da regra deste
 * arquivo segue deixando passar o que nao entende, pelo motivo escrito acima:
 * telefone estranho quem atende confere, telefone apagado nao. A recusa aqui
 * nao cobre lacuna de validacao — ela existe porque o campo estava gravando
 * um numero que NENHUM telefone no Brasil pode ter, em silencio e com 200.
 */
export function telefoneImpossivel(valor: unknown): boolean {
  const d = digitosDoTelefone(valor)
  if (d.length !== 11) return false
  if (!d.startsWith('55')) return false
  return d[2] !== '9'
}
