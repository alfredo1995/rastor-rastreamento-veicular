import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'comissao', label: 'Comissão (%)' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'comissao', label: 'Comissão (%)', type: 'number' },
  { key: 'meta_mensal', label: 'Meta Mensal', type: 'number' },
]

export default function Sellers() {
  return <CrudPage title="Vendedores" pageIcon="VE" pageColor="pink" endpoint="/sellers" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} />
}
