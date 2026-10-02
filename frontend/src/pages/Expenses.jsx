/**
 * DESPESAS (contas a pagar).
 *
 * `POST /expenses/:id/pay` existia desde a v4.0 e **nenhuma tela o chamava**:
 * dar baixa numa conta a pagar só era possível por `curl`. Achado em
 * 25/08/2026 pela guarda de contrato de rotas, junto de outras 35.
 */

import CrudPage from '../components/CrudPage'
import api from '../services/api'
import { STATUS_FILTERS_EXPENSES } from '../utils/statusFilters'

const columns = [
  { key: 'descricao', label: 'Descricao' },
  // Categoria, valor e vencimento como chips coloridos, no vocabulario que o
  // financeiro inteiro usa (Cobrancas, Regua, Faturas): roxo e classificacao,
  // verde e dinheiro, azul e data. O status vira borda + badge do cartao.
  //
  // O vencimento era TEXTO e a categoria era azul. Numa faixa larga dava para
  // ler tudo na mesma linha; no cartao em grade a data sumia no meio do texto
  // corrido, e e por ela que se decide o que pagar primeiro.
  { key: 'categoria', label: 'Categoria', chip: 'purple', chipIcone: '🏷️' },
  { key: 'valor', label: 'Valor', money: true, chip: 'green', chipIcone: '💳' },
  { key: 'vencimento', label: 'Vencimento', date: true, chip: 'blue', chipIcone: '📅' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'descricao', label: 'Descricao', required: true, secao: 'Despesa', secaoIcone: '📝' },
  { key: 'categoria', label: 'Categoria', type: 'select', required: true, secao: 'Despesa', options: [
    { value: 'instalacao', label: 'Instalacao' },
    { value: 'comissao', label: 'Comissao' },
    { value: 'marketing', label: 'Marketing' },
    { value: 'plataforma', label: 'Plataforma' },
    { value: 'operacional', label: 'Operacional' },
    { value: 'equipamento', label: 'Equipamento' },
    { value: 'outro', label: 'Outro' },
  ]},
  { key: 'valor', label: 'Valor', type: 'number', required: true, secao: 'Valores', secaoIcone: '💳' },
  { key: 'vencimento', label: 'Vencimento', type: 'date', required: true, secao: 'Valores' },
  { key: 'fornecedor', label: 'Fornecedor', secao: 'Complemento', secaoIcone: '📦' },
  { key: 'observacao', label: 'Observacao', type: 'textarea', secao: 'Complemento' },
]

const acoes = [
  {
    chave: 'pagar',
    rotulo: '✅',
    titulo: 'Dar baixa (marcar como paga)',
    cor: 'var(--color-green)',
    // Só para o que ainda não foi pago. Oferecer baixa em conta já paga é
    // convite a pagar duas vezes — o mesmo critério da fatura pública.
    aparece: (item) => item.status !== 'pago' && item.status !== 'cancelado',
    aoClicar: (item) => api.post(`/expenses/${item.id}/pay`),
  },
]

export default function Expenses() {
  return (
    <CrudPage
      title="Despesas"
      pageIcon="DE"
      emptyIcon="📝"
      pageColor="orange"
      endpoint="/expenses"
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_EXPENSES}
      rowActions={acoes}
      /* GRADE de cartoes: uma despesa e descricao, categoria, valor e
         vencimento — pouco texto para uma faixa de largura cheia. Em grade
         cabem tres por faixa e o mes inteiro de contas a pagar cabe na tela
         sem rolar. 320px e o minimo: abaixo disso "Equipamento" e o valor
         deixam de caber lado a lado na linha de chips. */
      grade
      larguraDoCartao={320}
    />
  )
}
