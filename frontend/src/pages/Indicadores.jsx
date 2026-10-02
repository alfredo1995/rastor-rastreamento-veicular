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
  // CHIPS, e nao "rotulo: valor" em texto. Os dois dados que se procuram num
  // parceiro sao ONDE ele atua e QUANTO foi combinado pagar — a mesma dupla
  // que Vendedores e Instaladores ja destacam (📍 azul, 💰 verde). Em texto
  // corrido eles tinham o mesmo peso do telefone.
  { key: 'cidade', label: 'Cidade', chip: 'blue', chipIcone: '📍' },
  { key: 'recompensa_padrao', label: 'Recompensa', money: true, chip: 'green', chipIcone: '💰' },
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
      // GRADE de cartoes, e nao uma faixa de largura cheia por parceiro: nome,
      // telefone, cidade, recompensa e status cabem num cartao de 320px, e numa
      // faixa de 1.200 sobrava meia tela de branco entre o texto e os botoes.
      // Mesmo desenho de Clientes, Indicacoes e do Funil.
      grade
      larguraDoCartao={320}
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO}
    />
  )
}
