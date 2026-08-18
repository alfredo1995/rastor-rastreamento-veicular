import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_EXPENSES } from '../utils/statusFilters'

const columns = [
  { key: 'descricao', label: 'Descricao' },
  { key: 'categoria', label: 'Categoria' },
  { key: 'valor', label: 'Valor', money: true },
  { key: 'vencimento', label: 'Vencimento', date: true },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'descricao', label: 'Descricao', required: true },
  { key: 'categoria', label: 'Categoria', type: 'select', required: true, options: [
    { value: 'instalacao', label: 'Instalacao' },
    { value: 'comissao', label: 'Comissao' },
    { value: 'marketing', label: 'Marketing' },
    { value: 'plataforma', label: 'Plataforma' },
    { value: 'operacional', label: 'Operacional' },
    { value: 'equipamento', label: 'Equipamento' },
    { value: 'outro', label: 'Outro' },
  ]},
  { key: 'valor', label: 'Valor', type: 'number', required: true },
  { key: 'vencimento', label: 'Vencimento', type: 'date', required: true },
  { key: 'fornecedor', label: 'Fornecedor' },
  { key: 'observacao', label: 'Observacao' },
]

export default function Expenses() {
  return <CrudPage title="Despesas" pageIcon="DE" pageColor="orange" endpoint="/expenses" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_EXPENSES} />
}
