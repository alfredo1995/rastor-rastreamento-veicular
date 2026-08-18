import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_INVOICES } from '../utils/statusFilters'

const columns = [
  { key: 'client_nome', label: 'Cliente' },
  { key: 'valor', label: 'Valor', money: true },
  { key: 'vencimento', label: 'Vencimento', date: true },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'client_id', label: 'ID Cliente', type: 'number', required: true },
  { key: 'valor', label: 'Valor', type: 'number', required: true },
  { key: 'vencimento', label: 'Vencimento', type: 'date', required: true },
  { key: 'provider', label: 'Provider' },
]

export default function Invoices() {
  return <CrudPage title="Faturas" pageIcon="FA" pageColor="red" endpoint="/invoices" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_INVOICES} />
}
