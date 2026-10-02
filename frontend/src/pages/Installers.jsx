import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'cidade', label: 'Cidade', chip: 'blue', chipIcone: '📍' },
  { key: 'valor_instalacao', label: 'Valor', money: true, chip: 'green', chipIcone: '💰' },
  // QUEM ESTA "Sem login" NAO RECEBE ORDEM NENHUMA NO CELULAR.
  //
  // O cadastro e o acesso sao duas coisas, e ate 29/09/2026 a diferenca nao
  // aparecia em lugar algum: dava para atribuir uma OS a um tecnico que nunca
  // conseguiria abri-la, sem erro e sem aviso. A coluna vem do servidor
  // (`acesso_app`), e nao do `user_id` cru, porque a resposta e o que interessa.
  //
  // Para dar acesso, crie a conta em Usuarios com perfil instalador: ela adota
  // o cadastro de mesmo nome sozinha (ver `users/cadastro-de-campo.ts`). Nao ha
  // campo de vinculo aqui de proposito, desde 26/09/2026.
  { key: 'acesso_app', label: 'Acesso' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Dados', secaoIcone: '👤' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000', secao: 'Dados' },
  { key: 'cidade', label: 'Cidade', secao: 'Dados' },
  { key: 'valor_instalacao', label: 'Valor Instalação', type: 'number', secao: 'Trabalho', secaoIcone: '💳' },
  { key: 'codigo', label: 'Código', secao: 'Trabalho' },
  // Sem o campo "Usuario do app" desde 26/09/2026: a conta com perfil
  // instalador, criada em Usuarios, ja nasce ligada a este cadastro (ou adota o
  // de mesmo nome). Ver `backend-node/src/modules/users/cadastro-de-campo.ts`.
]

export default function Installers() {
  return (
    <CrudPage
      title="Instaladores"
      pageIcon="IN"
      pageColor="orange"
      endpoint="/installers"
      // GRADE de cartoes, e nao uma faixa de largura cheia por tecnico: nome,
      // telefone, cidade, valor, acesso e status cabem num cartao de 320px, e
      // numa faixa de 1.200 sobrava meia tela de branco entre o texto e os
      // botoes. Mesmo desenho de Clientes, Indicacoes e do Funil.
      grade
      larguraDoCartao={320}
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO}
      emptyIcon="🔧"
    />
  )
}
