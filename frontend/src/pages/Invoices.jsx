/**
 * FATURAS.
 *
 * Três rotas deste módulo existiam sem nenhuma tela que as chamasse, achadas
 * em 25/08/2026 pela guarda de contrato de rotas:
 *
 *   POST /invoices/:id/pay        dar baixa
 *   GET  /invoices/:id/calculate  multa, juros e desconto de pontualidade
 *   GET  /invoices/overdue        as vencidas, com dias de atraso
 *
 * A do meio é a que mais pesa: o cálculo lê `multa_atraso`, `juros_atraso`,
 * `tolerancia_atraso_dias` e `desconto_pontualidade` do cadastro da empresa —
 * parâmetros que o operador configura em Configurações. Sem tela, ele
 * configurava e **nunca via o efeito**, que é exatamente o defeito dos "26
 * parâmetros órfãos" de 24/08.
 */

import { useState } from 'react'
import CrudPage from '../components/CrudPage'
import api from '../services/api'
import { STATUS_FILTERS_INVOICES } from '../utils/statusFilters'

const columns = [
  { key: 'client_nome', label: 'Cliente' },
  // A DESCRICAO FICA SOB O VALOR, e nao em coluna propria.
  //
  // Ela e o que EXPLICA o numero: a primeira fatura de uma placa sai
  // proporcional aos dias desde a ativacao (clausula 12.2 do contrato), e a
  // descricao carrega a conta — "Mensalidade 09/2026 (proporcional, 23 de 30
  // dias)". Em 08/09/2026 esse texto era calculado, gravado, e nao aparecia em
  // lugar nenhum da tela: quem visse R$ 7,67 num plano de R$ 10,00 nao tinha
  // como responder ao cliente por que.
  //
  // Sob o valor, e nao ao lado, porque e ali que a pergunta e feita.
  { key: 'valor', label: 'Valor', money: true, sub: 'descricao' },
  // Vencimento como CHIP azul: numa fatura a data e o que se procura
  // primeiro, e em texto corrido ela se perdia ao lado do valor. Azul e
  // data em todo o financeiro (Cobrancas, Regua) — e o mesmo vocabulario.
  { key: 'vencimento', label: 'Vencimento', date: true, chip: 'blue', chipIcone: '📅' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  /**
   * O CLIENTE SE ESCOLHE PELO NOME, E NÃO PELO ID.
   *
   * Era `type: 'number'` com o rótulo "ID Cliente", e o painel **não mostra o
   * id do cliente em lugar nenhum** — nem na lista de Clientes, nem no
   * detalhe, nem na exportação. Quem quisesse emitir uma fatura tinha de
   * adivinhar o número.
   *
   * Achado em 10/09/2026, no percurso manual: o dono digitou `21` numa empresa
   * com ZERO clientes. A chave estrangeira barrou — corretamente, é para isso
   * que ela existe desde a v6.8.15 — e a resposta foi 500 com "Estamos
   * passando por uma instabilidade". Um erro de preenchimento mandando acionar
   * o suporte técnico. (A tradução do P2003 entrou junto, em `error.ts`.)
   *
   * O detalhe é o CPF/CNPJ porque nome de cliente repete: dois "JOÃO DA SILVA"
   * na lista são indistinguíveis, e escolher o errado cobra a pessoa errada.
   */
  {
    key: 'client_id', label: 'Cliente', type: 'busca', required: true,
    secao: 'Cliente', secaoIcone: '👤',
    endpoint: '/clients', optionLabel: 'nome', optionDetail: 'cpf_cnpj',
    placeholder: 'Digite o nome ou o CPF/CNPJ',
    vazio: 'Nenhum cliente cadastrado nesta empresa',
  },
  { key: 'valor', label: 'Valor', type: 'number', required: true, secao: 'Cobrança', secaoIcone: '💳' },
  { key: 'vencimento', label: 'Vencimento', type: 'date', required: true, secao: 'Cobrança' },
  { key: 'provider', label: 'Provider', secao: 'Cobrança' },
]

const moeda = (v) =>
  Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * O cálculo, em uma frase.
 *
 * Some o que é zero: mostrar "multa R$ 0,00 · juros R$ 0,00 · desconto R$ 0,00"
 * numa fatura em dia obriga a pessoa a ler quatro números para descobrir que
 * nenhum deles importa.
 */
function resumoDoCalculo(d) {
  const partes = [`Valor ${moeda(d.valor_original)}`]
  if (d.dias_atraso > 0) partes.push(`${d.dias_atraso} dia(s) de atraso`)
  if (d.multa > 0) partes.push(`multa ${moeda(d.multa)}`)
  if (d.juros > 0) partes.push(`juros ${moeda(d.juros)}`)
  if (d.desconto > 0) partes.push(`desconto ${moeda(d.desconto)}`)
  partes.push(`total ${moeda(d.valor_total)}`)
  return partes.join(' · ')
}

const acoes = [
  {
    chave: 'calcular',
    rotulo: '🧮',
    titulo: 'Calcular multa, juros e desconto',
    cor: 'var(--color-indigo)',
    // Só consulta: não recarrega a lista, porque nada mudou.
    soLeitura: true,
    aoClicar: async (item) => {
      const r = await api.get(`/invoices/${item.id}/calculate`)
      return resumoDoCalculo(r.data.data)
    },
  },
  {
    chave: 'pagar',
    rotulo: '✅',
    titulo: 'Dar baixa (marcar como paga)',
    cor: 'var(--color-green)',
    aparece: (item) => item.status !== 'pago' && item.status !== 'cancelado',
    aoClicar: (item) => api.post(`/invoices/${item.id}/pay`),
  },
]

export default function Invoices() {
  const [vencidas, setVencidas] = useState(null)
  const [carregando, setCarregando] = useState(false)

  /**
   * As vencidas vêm de rota PRÓPRIA, e não do filtro por status.
   *
   * `GET /invoices/overdue` faz o que a lista comum não faz: cruza com o
   * cliente e devolve os dias de atraso já calculados, com a mesma regra de
   * dia civil do resto do sistema. Reproduzir isso no filtro daria dois
   * lugares calculando atraso — e foi assim que o cartão "Atrasadas" mostrou
   * zero com 26 faturas vencidas em 24/08.
   */
  async function verVencidas() {
    setCarregando(true)
    try {
      const r = await api.get('/invoices/overdue')
      setVencidas(r.data.data || [])
    } catch {
      setVencidas([])
    } finally {
      setCarregando(false)
    }
  }

  const acoesDoCabecalho = (
    <button className="ios-btn ios-btn-secondary" onClick={verVencidas} disabled={carregando}>
      {carregando ? 'Buscando...' : 'Ver vencidas'}
    </button>
  )

  return (
    <>
      {vencidas && (
        <div className="ios-card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <strong>
              {vencidas.length === 0
                ? 'Nenhuma fatura vencida'
                : `${vencidas.length} fatura(s) vencida(s)`}
            </strong>
            <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={() => setVencidas(null)}>
              Fechar
            </button>
          </div>
          {vencidas.length > 0 && (
            // GRADE de cartoes, e nao a lista de duas colunas que estava aqui.
            //
            // Era `nome ......... R$ 120,00  3 dia(s)` — uma linha por fatura,
            // nome a esquerda e numero a direita, separados por meia tela de
            // branco: a forma mais pura de planilha. E este painel so e aberto
            // quando ha MUITA linha (o caso real do comentario acima e 26
            // faturas vencidas), entao era justamente quando havia volume que
            // ele ficava mais dificil de ler.
            //
            // O atraso vira CHIP vermelho porque e o que ordena a decisao:
            // quem esta ha 40 dias devendo nao se trata como quem venceu
            // ontem, e em texto cinza ao lado do valor os dois pareciam o
            // mesmo tipo de informacao.
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))', gap: 10 }}>
              {vencidas.map((f) => (
                <div key={f.id} className="ios-card" style={{
                  padding: 12, paddingLeft: 14,
                  height: '100%', boxSizing: 'border-box',
                  borderLeft: '4px solid var(--color-red)',
                }}>
                  <div style={{
                    fontWeight: 600, fontSize: 14, marginBottom: 6,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }} title={f.client_nome || `Cliente ${f.client_id}`}>
                    {f.client_nome || `Cliente ${f.client_id}`}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600,
                      color: 'var(--color-green)', background: 'rgba(52,199,89,0.14)',
                      fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
                    }}>💰 {moeda(f.valor)}</span>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600,
                      color: 'var(--color-red)', background: 'rgba(255,59,48,0.12)',
                      whiteSpace: 'nowrap',
                    }}>⏰ {f.dias_atraso} dia(s)</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <CrudPage
        title="Faturas"
        pageIcon="FA"
        emptyIcon="🧾"
        pageColor="red"
        endpoint="/invoices"
        columns={columns}
        formFields={formFields}
        statusFilters={STATUS_FILTERS_INVOICES}
        rowActions={acoes}
        headerActions={acoesDoCabecalho}
        /* GRADE de cartoes, e nao uma faixa por fatura. O cartao daqui tem
           quatro informacoes — cliente, status, vencimento e valor — e numa
           faixa de 1.200px elas ocupavam o terco da esquerda: o resto era
           branco, e cem faturas viravam cem linhas de planilha. Em grade cabem
           tres por faixa. 320px e o minimo porque o pior caso e um nome de
           razao social inteiro em cima de quatro botoes de acao. */
        grade
        larguraDoCartao={320}
      />
    </>
  )
}
