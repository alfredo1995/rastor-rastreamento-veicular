import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'tipo', label: 'Tipo' },
  { key: 'fornecedor_nome', label: 'Fornecedor' },
  { key: 'tecnologias', label: 'Tecnologias', pills: true },
  { key: 'site', label: 'Site' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true },
  { key: 'tipo', label: 'Tipo', type: 'select', options: [
    { value: 'movel', label: 'Movel' },
    { value: 'fixa', label: 'Fixa' },
    { value: 'mvno', label: 'MVNO' },
  ]},
  { key: 'fornecedor_id', label: 'Fornecedor', type: 'select', endpoint: '/fornecedores', optionLabel: 'nome', optionValue: 'id' },
  { key: 'tecnologias', label: 'Tecnologias', type: 'multi-select', endpoint: '/tecnologias', optionLabel: 'nome', optionValue: 'id' },
  { key: 'contato', label: 'Contato' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000' },
  { key: 'site', label: 'Site', lowercase: true },
  { key: 'observacao', label: 'Observacao', type: 'textarea' },
]

export default function Operadoras() {
  return <CrudPage title="Operadoras" pageIcon="OP" pageColor="pink" endpoint="/operadoras" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} />
}
