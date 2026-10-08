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
 * O TELEFONE QUE NAO PODE EXISTIR — e por que o cadastro recusa SO ele.
 *
 * ─── A regra, em duas linhas ──────────────────────────────────────────
 *
 * Desde a migracao da Anatel, TODO celular no Brasil tem NOVE digitos depois
 * do DDD, e o primeiro deles e sempre 9; fixo tem oito, e comeca em 2, 3, 4 ou
 * 5. Com DDD, entao:
 *
 * - **onze digitos** -> e celular, e a terceira casa tem que ser 9;
 * - **dez digitos com 9 na terceira casa** -> e celular SEM O NONO DIGITO:
 *   numero de antes da migracao, que nao completa mais chamada nenhuma.
 *
 * Fixo de dez digitos passa, e passa de proposito: o campo "Telefone" de um
 * cadastro recebe fixo de empresa todo dia, e exigir celular ali trocaria um
 * problema por outro.
 *
 * ─── O prejuizo real, medido em 08/10/2026 ────────────────────────────
 *
 * **Onze digitos comecando em 55.** O relato do dono ("esta ficando salvo como
 * (55) 119917858, ai nao ta dando pra discar") foi tratado como problema de
 * LEITURA: a mascara lia o 55 como DDD. Era, e o conserto cobriu as 1.018
 * linhas de treze digitos. Mas duas ja tinham passado pelo caminho inteiro:
 * alguem abriu a ficha, a mascara antiga desenhou "(55) 11986-9573" cortando
 * os dois ultimos digitos, e o Salvar gravou **a mascara** de volta. O que
 * ficou no banco tem ONZE digitos — e onze digitos nao sao alcancados por
 * `semCodigoDoPais`, que exige 12 ou 13: o numero estragado passava intacto,
 * mascarava igual e **se regravava a cada Salvar**. O defeito deixou de
 * depender da planilha e passou a se auto-sustentar.
 *
 * **Dez digitos com 9 na terceira casa.** Medido no mesmo dia, depois que a
 * regra de cima ja existia: 6 leads e 12 clientes de producao com celular de
 * dez digitos — numero antigo, copiado de cadastro velho. Ninguem reclamou,
 * porque esse erro nao volta como erro: volta como ligacao que nao completa,
 * `wa.me` dizendo que o numero nao existe e cobranca mandada para o vazio.
 * Volta como cliente que "sumiu".
 *
 * ─── Por que ESTAS formas podem ser recusadas ─────────────────────────
 *
 * O resto deste arquivo deixa passar o que nao entende — anotacao estranha
 * quem atende confere, telefone apagado nao. Estas duas sao diferentes porque
 * nao sao estranhas, sao **impossiveis**: nenhum telefone do Brasil tem essa
 * forma. Com 55 na frente nao ha terceira leitura — ou o 55 e o DDD de Santa
 * Maria (que existe), e ai a terceira casa tem que ser 9, ou e o codigo do
 * pais, e ai o numero obedece as regras daqui de qualquer forma.
 *
 * A recusa tambem e o que FECHA o ciclo do numero truncado: sem ela, reabrir a
 * ficha e salvar regravava o estrago, e o lead nunca saia desse estado por
 * conta propria. Mascara consertada arruma quem ENTRA; a recusa arruma quem ja
 * esta dentro, porque obriga a correcao a passar por quem tem o numero.
 *
 * **Nao se completa o numero sozinho.** Pre-fixar o 9 acertaria o celular
 * antigo e estragaria em silencio o truncado, que ja perdeu digito em outro
 * lugar. Quem tem o numero e quem cadastra: a recusa devolve a pergunta para
 * essa pessoa, com o numero digitado no texto.
 */
export function motivoDeTelefoneInvalido(valor: unknown, rotulo = 'Telefone'): string | null {
  const d = semCodigoDoPais(digitosDoTelefone(valor))
  if (d.length === 11 && d[2] !== '9') {
    return (
      `${rotulo} "${String(valor)}" nao pode existir: numero de onze digitos e celular, e ` +
      'celular comeca com 9 depois do DDD. Quase sempre e numero cortado — confira o numero ' +
      'completo com o cliente (com DDD, sem o 55 do pais).'
    )
  }
  if (d.length === 10 && d[2] === '9') {
    return (
      `${rotulo} "${String(valor)}" esta incompleto: celular no Brasil tem NOVE digitos ` +
      'depois do DDD. Falta o 9 na frente — confirme o numero com o cliente.'
    )
  }
  return null
}
