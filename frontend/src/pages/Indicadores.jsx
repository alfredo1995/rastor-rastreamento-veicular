/**
 * INDICADORES — quem traz cliente para a empresa sem ser cliente dela.
 *
 * O mecânico, o despachante, o corretor de seguro. Até 26/09/2026 indicador só
 * existia como CLIENTE (tela Indicações, no CRM), e esse parceiro — que costuma
 * ser quem mais traz placa — não tinha onde ser cadastrado. Pedido do dono,
 * dentro de Equipe, no mesmo formato de Instaladores e Vendedores.
 *
 * O nome do menu é "Indicadores (parceiros)" porque "Indicadores" sozinho já
 * existe DUAS vezes: os números da empresa, em Gestão, e o fechamento, em
 * Fechamentos. Três itens iguais no menu e ninguém sabe em qual clicar.
 */
import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'recompensa_padrao', label: 'Recompensa', money: true },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Dados', secaoIcone: '👤' },
  { key: 'cpf_cnpj', label: 'CPF/CNPJ', placeholder: '000.000.000-00', secao: 'Dados' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000', secao: 'Contato', secaoIcone: '📞' },
  { key: 'email', label: 'E-mail', type: 'email', placeholder: 'email@exemplo.com', secao: 'Contato' },
  { key: 'cidade', label: 'Cidade', secao: 'Contato' },
  // Minúsculas, e não o MAIÚSCULAS padrão da tela: chave PIX de e-mail
  // gravada como "FULANO@GMAIL.COM" é recusada pelo banco na hora de pagar.
  { key: 'chave_pix', label: 'Chave PIX', placeholder: 'Para pagar a recompensa', lowercase: true, secao: 'Recompensa', secaoIcone: '💳' },
  {
    key: 'recompensa_padrao', label: 'Recompensa por indicação (R$)', type: 'number',
    secao: 'Recompensa',
    ajuda: 'Quanto foi combinado pagar por cliente indicado que fechou. Deixe vazio se não houver valor combinado.',
  },
  { key: 'observacao', label: 'Observação', type: 'textarea', secao: 'Observação', secaoIcone: '📝' },
]

export default function Indicadores() {
  return (
    <CrudPage
      title="Indicadores (parceiros)"
      pageIcon="ID"
      pageColor="green"
      endpoint="/indicadores"
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO}
    />
  )
}
