/**
 * SUPORTE / TICKETS.
 *
 * `POST /support-tickets/:id/reply` e `.../close` existiam desde a v4.1 e
 * nenhuma tela os chamava: responder um chamado so era possivel por `curl`.
 * Um modulo de suporte em que nao se responde e um modulo de suporte que nao
 * existe. Achado em 25/08/2026 pela guarda de contrato de rotas.
 */

import CrudPage from '../components/CrudPage'
import api from '../services/api'
import { STATUS_FILTERS_TICKETS } from '../utils/statusFilters'

const columns = [
  { key: 'protocolo', label: 'Protocolo' },
  { key: 'client_nome', label: 'Cliente' },
  { key: 'assunto', label: 'Assunto' },
  { key: 'prioridade', label: 'Prioridade' },
  { key: 'status', label: 'Status' },
  { key: 'created_at', label: 'Aberto em', instante: true },
]

const formFields = [
  // Mesmo defeito de Faturas, achado pela guarda no mesmo dia: pedia o id do
  // cliente, que o painel não mostra em lugar nenhum. Ver Invoices.jsx.
  {
    key: 'client_id', label: 'Cliente', type: 'busca', required: true,
    endpoint: '/clients', optionLabel: 'nome', optionDetail: 'cpf_cnpj',
    placeholder: 'Digite o nome ou o CPF/CNPJ',
    vazio: 'Nenhum cliente cadastrado nesta empresa',
  },
  { key: 'assunto', label: 'Assunto', required: true },
  { key: 'mensagem', label: 'Mensagem', required: true },
  { key: 'prioridade', label: 'Prioridade', type: 'select', options: [
    { value: 'baixa', label: 'Baixa' },
    { value: 'media', label: 'Media' },
    { value: 'alta', label: 'Alta' },
    { value: 'urgente', label: 'Urgente' },
  ]},
]

const acoes = [
  {
    chave: 'responder',
    rotulo: 'R',
    titulo: 'Responder o chamado',
    cor: 'var(--color-blue)',
    // Chamado fechado nao recebe resposta: a resposta iria para um lugar que
    // ninguem acompanha mais, e do lado de fora parece que foi respondido.
    aparece: (item) => item.status !== 'fechado',
    pergunta: {
      titulo: 'Responder chamado',
      rotulo: 'Mensagem para o cliente',
      exemplo: 'Ex.: o tecnico passa amanha entre 9h e 12h para trocar o rastreador.',
      minimo: 3,
      confirmar: 'Enviar resposta',
    },
    // O backend move `aberto` para `em_andamento` sozinho ao receber a
    // primeira resposta — por isso a lista recarrega e o status muda na tela.
    aoClicar: (item, mensagem) => api.post(`/support-tickets/${item.id}/reply`, { mensagem }),
  },
  {
    chave: 'fechar',
    rotulo: 'F',
    titulo: 'Fechar o chamado',
    cor: 'var(--color-orange)',
    aparece: (item) => item.status !== 'fechado',
    aoClicar: (item) => api.post(`/support-tickets/${item.id}/close`),
  },
]

export default function SupportTickets() {
  return (
    <CrudPage
      title="Suporte / Tickets"
      pageIcon="SU"
      pageColor="purple"
      endpoint="/support-tickets"
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_TICKETS}
      rowActions={acoes}
    />
  )
}
