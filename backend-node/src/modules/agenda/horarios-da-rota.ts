/**
 * Quais horarios gravar quando a ROTA de um dia e reordenada.
 *
 * ─── O defeito que esta funcao existe para impedir ────────────────────
 *
 * Reclamacao do cliente, 05/10/2026: "meus colaboradores agendam e a agenda
 * se altera sozinho, o RASTOR esta mudando os horarios".
 *
 * Estava mudando mesmo. `POST /agenda/reorder` e `POST /agenda/optimize`
 * gravavam `08:00 + indice` em TODAS as ordens do dia daquele tecnico,
 * jogando fora o horario que havia ali. E a tela manda a lista inteira para
 * mover UMA parada (e assim tem de ser, porque a ordem da rota e a lista
 * toda) — entao mexer numa visita reescrevia o horario de todas as outras.
 * Quem combinou 14h com o cliente via 09:00 na tela e nenhum erro na cara.
 *
 * ─── A regra ──────────────────────────────────────────────────────────
 *
 * Os horarios de um dia sao os COMBINADOS com os clientes: eles pertencem ao
 * dia, nao a ordem de servico. Reordenar a rota decide QUEM fica em CADA
 * horario — e uma permutacao, nao uma reescrita. Mover a terceira visita para
 * primeira troca as duas de lugar; os relogios do dia continuam os mesmos.
 *
 * Ordem sem horario (o caso de hoje: em producao, 05/10/2026, 100 ordens e
 * apenas 7 com hora, todas semeadas na empresa de teste) recebe o proximo
 * horario livre depois do ultimo combinado — ou a sequencia das 08:00 quando
 * o dia esta inteiro em branco, que e exatamente o comportamento antigo. Por
 * isso a mudanca nao altera nada em agenda nenhuma que exista hoje: ela so
 * para de destruir o horario que passou a ser possivel digitar.
 */

/** Primeira hora do dia de trabalho, quando nao ha nenhum horario combinado. */
const PRIMEIRA_HORA = 8

/**
 * Ultima hora que a sequencia automatica aceita.
 *
 * Antes o codigo fazia `Math.min(hour, 19)`: da 12a ordem em diante TODAS
 * recebiam 19:00. Dez paradas no mesmo relogio nao e agenda, e a tela ainda
 * as desempatava por id — ou seja, a ordem que o operador acabou de definir
 * nao se refletia em nada. Agora o que nao cabe no dia fica SEM hora, que e
 * a verdade, e aparece como `--:--` para alguem resolver.
 */
const ULTIMA_HORA = 23

const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/

/** `"14:30"` -> 870. Devolve `null` para o que nao e hora. */
function emMinutos(hora: string | null | undefined): number | null {
  if (!hora || !HORA_VALIDA.test(hora)) return null
  const [h, m] = hora.split(':')
  return Number(h) * 60 + Number(m)
}

/** 870 -> `"14:30"`. */
function emTexto(minutos: number): string {
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * Horarios a aplicar, na ordem da rota.
 *
 * Recebe o horario ATUAL de cada ordem (em qualquer ordem — o que importa e o
 * conjunto) e a quantidade de paradas, e devolve um horario por posicao, do
 * inicio do dia para o fim.
 *
 * - `['14:00', '09:00']` com 2 paradas -> `['09:00', '14:00']`
 *   (a primeira parada da rota fica no horario mais cedo COMBINADO)
 * - `[null, null, null]` -> `['08:00', '09:00', '10:00']` (comportamento antigo)
 * - `['14:00', null]` -> `['14:00', '15:00']` (o branco entra depois do combinado)
 *
 * Devolve `null` na posicao que nao cabe mais no dia, em vez de empilhar
 * todo mundo no mesmo relogio.
 */
export function horariosDaRota(horariosAtuais: Array<string | null | undefined>, paradas: number): Array<string | null> {
  if (paradas <= 0) return []

  // So os horarios de fato combinados, sem repetido, do mais cedo ao mais
  // tarde. Repetido vem de agenda montada antes desta correcao (o `Math.min`
  // acima) e nao deve consumir duas posicoes.
  const combinados = [...new Set(
    horariosAtuais.map(emMinutos).filter((m): m is number => m !== null)
  )].sort((a, b) => a - b)

  const vagas: Array<number | null> = combinados.slice(0, paradas)
  const usados = new Set(vagas.filter((m): m is number => m !== null))

  // Faltou horario para alguma parada: continua DEPOIS do ultimo combinado,
  // de hora em hora, pulando o que ja esta ocupado. Dia em branco comeca as
  // 08:00 — e so por isso a agenda de hoje continua igual.
  let proximo = vagas.length > 0
    ? (vagas[vagas.length - 1] as number) + 60
    : PRIMEIRA_HORA * 60

  while (vagas.length < paradas) {
    while (usados.has(proximo) && proximo <= ULTIMA_HORA * 60) proximo += 60
    if (proximo > ULTIMA_HORA * 60) {
      vagas.push(null)
      continue
    }
    vagas.push(proximo)
    usados.add(proximo)
    proximo += 60
  }

  return vagas.map((m) => (m === null ? null : emTexto(m)))
}
