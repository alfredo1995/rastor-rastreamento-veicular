import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_TICKETS } from '../utils/statusFilters'

const columns = [
  { key: 'protocolo', label: 'Protocolo' },
  { key: 'client_nome', label: 'Cliente' },
  { key: 'assunto', label: 'Assunto' },
  { key: 'prioridade', label: 'Prioridade' },
  { key: 'status', label: 'Status' },
  { key: 'created_at', label: 'Aberto em', date: true },
]

const formFields = [
  { key: 'client_id', label: 'ID Cliente', type: 'number', required: true },
  { key: 'assunto', label: 'Assunto', required: true },
  { key: 'mensagem', label: 'Mensagem', required: true },
  { key: 'prioridade', label: 'Prioridade', type: 'select', options: [
    { value: 'baixa', label: 'Baixa' },
    { value: 'media', label: 'Media' },
    { value: 'alta', label: 'Alta' },
    { value: 'urgente', label: 'Urgente' },
  ]},
]

export default function SupportTickets() {
  return <CrudPage title="Suporte / Tickets" pageIcon="SU" pageColor="purple" endpoint="/support-tickets" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_TICKETS} />
}
