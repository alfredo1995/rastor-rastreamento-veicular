import CrudPage from '../components/CrudPage'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'cnpj', label: 'CNPJ' },
  { key: 'contato', label: 'Contato' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'email', label: 'E-mail' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Dados', secaoIcone: '🏢' },
  { key: 'cnpj', label: 'CNPJ', mask: 'cnpj', placeholder: '00.000.000/0001-00', secao: 'Dados' },
  { key: 'contato', label: 'Contato', secao: 'Contato', secaoIcone: '📞' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000', secao: 'Contato' },
  { key: 'email', label: 'E-mail', lowercase: true, secao: 'Contato' },
  { key: 'site', label: 'Site', lowercase: true, secao: 'Contato' },
  { key: 'observacao', label: 'Observacao', type: 'textarea', secao: 'Observação', secaoIcone: '📝' },
]

export default function Fornecedores() {
  return <CrudPage title="Fornecedores" endpoint="/fornecedores" columns={columns} formFields={formFields} emptyIcon="🏢" />
}
