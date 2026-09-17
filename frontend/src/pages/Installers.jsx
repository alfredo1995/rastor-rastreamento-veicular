import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'valor_instalacao', label: 'Valor', money: true },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'valor_instalacao', label: 'Valor Instalação', type: 'number' },
  { key: 'codigo', label: 'Código' },
  // O VINCULO QUE FALTAVA (17/09/2026): sem `user_id`, `/agenda/me` devolve
  // `installer: null` e o aplicativo do tecnico abre VAZIO — o campo existia no
  // backend desde sempre e nao tinha onde ser preenchido. E e por ele que a
  // lista de ordens passa a mostrar ao tecnico so as ordens dele.
  {
    key: 'user_id', label: 'Usuário do app', type: 'select',
    endpoint: '/users', optionLabel: 'nome', optionValue: 'id',
    ajuda: 'Conta com que este técnico entra no aplicativo. Sem ela, a agenda dele fica vazia.',
  },
]

export default function Installers() {
  return <CrudPage title="Instaladores" pageIcon="IN" pageColor="orange" endpoint="/installers" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} />
}
