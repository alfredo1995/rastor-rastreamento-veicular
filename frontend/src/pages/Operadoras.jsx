import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'tipo', label: 'Tipo', chip: 'blue' },
  { key: 'fornecedor_nome', label: 'Fornecedor' },
  { key: 'tecnologias', label: 'Tecnologias', pills: true },
  { key: 'site', label: 'Site' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Dados', secaoIcone: '📡' },
  { key: 'tipo', label: 'Tipo', type: 'select', secao: 'Dados', options: [
    { value: 'movel', label: 'Movel' },
    { value: 'fixa', label: 'Fixa' },
    { value: 'mvno', label: 'MVNO' },
  ]},
  { key: 'fornecedor_id', label: 'Fornecedor', type: 'select', endpoint: '/fornecedores', optionLabel: 'nome', optionValue: 'id', secao: 'Vínculos', secaoIcone: '🔗' },
  { key: 'tecnologias', label: 'Tecnologias', type: 'multi-select', endpoint: '/tecnologias', optionLabel: 'nome', optionValue: 'id', secao: 'Vínculos' },
  { key: 'contato', label: 'Contato', secao: 'Contato', secaoIcone: '📞' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000', secao: 'Contato' },
  { key: 'site', label: 'Site', lowercase: true, secao: 'Contato' },
  { key: 'observacao', label: 'Observacao', type: 'textarea', secao: 'Observação', secaoIcone: '📝' },
]

export default function Operadoras() {
  return <CrudPage title="Operadoras" pageIcon="OP" pageColor="pink" endpoint="/operadoras" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} emptyIcon="📶" />
}
