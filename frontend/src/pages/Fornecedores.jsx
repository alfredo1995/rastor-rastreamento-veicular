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
  { key: 'nome', label: 'Nome', required: true },
  { key: 'cnpj', label: 'CNPJ', mask: 'cnpj', placeholder: '00.000.000/0001-00' },
  { key: 'contato', label: 'Contato' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000' },
  { key: 'email', label: 'E-mail', lowercase: true },
  { key: 'site', label: 'Site', lowercase: true },
  { key: 'observacao', label: 'Observacao', type: 'textarea' },
]

export default function Fornecedores() {
  return <CrudPage title="Fornecedores" endpoint="/fornecedores" columns={columns} formFields={formFields} />
}
