/**
 * VENDEDORES.
 *
 * `POST /sellers/:id/commissions/pay` existia sem tela: marcar as comissoes de
 * um vendedor como pagas so dava por `curl`. Achado em 25/08/2026.
 */

import CrudPage from '../components/CrudPage'
import api from '../services/api'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'cidade', label: 'Cidade', chip: 'blue', chipIcone: '📍' },
  { key: 'comissao', label: 'Comissão (%)', chip: 'green', chipIcone: '💰' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Dados', secaoIcone: '👤' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000', secao: 'Dados' },
  { key: 'cidade', label: 'Cidade', secao: 'Dados' },
  { key: 'comissao', label: 'Comissão (%)', type: 'number', secao: 'Comissão', secaoIcone: '💳' },
  { key: 'meta_mensal', label: 'Meta Mensal', type: 'number', secao: 'Comissão' },
  /*
    "VENDEDOR" SIGNIFICA DUAS COISAS NO SISTEMA, E NADA DIZIA ISSO.

    Achado em 08/09/2026 no percurso de usabilidade. Ha duas listas chamadas
    "Vendedor", em telas diferentes, alimentadas por TABELAS diferentes:

        Leads              lista `users` com perfil vendedor/admin/supervisor
        Ordem de Servico   lista `sellers`, o cadastro desta tela

    Quem esta numa NAO aparece na outra. Cadastrar alguem so aqui e depois
    procura-lo no Lead nao acha; criar o usuario com perfil vendedor e
    procura-lo na OS tambem nao. As duas telas dizem "Vendedor" e nenhuma diz
    de qual das duas coisas esta falando.

    A coluna que as liga (`sellers.user_id`) EXISTIA e a API sempre aceitou —
    e nenhuma tela a oferecia. Vinculo que so da para gravar por `curl` e o
    mesmo que vinculo que nao existe.

    Em 17/09 o vinculo virou campo desta tela; em 26/09 saiu dela e passou a
    ser feito sozinho ao criar a conta — ver o comentario abaixo.
  */
  // O campo "Usuario do painel" saiu em 26/09/2026: a conta com perfil
  // vendedor, criada em Usuarios, ja nasce ligada a este cadastro (ou adota o
  // de mesmo nome). Ver `backend-node/src/modules/users/cadastro-de-campo.ts`.
  // Vendedor SEM login (so recebe comissao) continua sendo cadastrado aqui.

  /*
    O ACESSO NASCE COM O CADASTRO — e nao numa segunda ida a tela de Usuarios.

    O campo "Usuario do painel" saiu daqui em 26/09/2026, e com razao: ele era
    um seletor que alguem precisava LEMBRAR de preencher. O que entrou no lugar
    foi o caminho de ida (criar a conta em Usuarios ja cria ou adota este
    cadastro). O caminho de VOLTA, que e o mais usado, continuou faltando: a
    empresa cadastra o vendedor quando ele entra e so depois pensa em acesso.

    Medido em producao em 09/10/2026: 8 dos 16 vendedores nao tem login. Sem
    ele, "Minhas Comissoes" so sabe dizer que a pessoa nao tem cadastro.

    Some quando ja HA conta ligada: trocar e-mail e senha de quem ja entra e
    assunto da tela de Usuarios, que registra historico e derruba as sessoes
    antigas. Ver `backend-node/src/modules/users/login-do-cadastro.ts`.
  */
  { key: 'login.email', label: 'E-mail de acesso', type: 'email', placeholder: 'vendedor@empresa.com.br',
    secao: 'Acesso ao painel', secaoIcone: '🔑',
    ajuda: 'Opcional. Preenchendo e-mail e senha, o login do vendedor já nasce ligado a este cadastro.',
    visivelSe: (_form, editando) => !editando || !editando.user_id },
  { key: 'login.senha', label: 'Senha', type: 'password',
    secao: 'Acesso ao painel',
    visivelSe: (_form, editando) => !editando || !editando.user_id },
]

const acoes = [
  {
    chave: 'pagar-comissoes',
    rotulo: 'Pagar comissões',
    titulo: 'Marcar as comissões pendentes deste vendedor como pagas',
    cor: 'var(--color-green)',
    aoClicar: async (item) => {
      const r = await api.post(`/sellers/${item.id}/commissions/pay`)
      // A resposta traz QUANTAS foram pagas. Sem mostrar o numero, pagar zero
      // comissoes fica indistinguivel de pagar dez — e o clique parece nao ter
      // funcionado quando na verdade nao havia nada pendente.
      const n = r.data.data?.comissoes_pagas ?? 0
      return n > 0
        ? `${n} comissao(oes) de ${item.nome} marcada(s) como paga(s).`
        : `${item.nome} nao tinha comissao pendente.`
    },
  },
]

export default function Sellers() {
  return (
    <CrudPage
      title="Vendedores"
      pageIcon="💼"
      emptyIcon="💼"
      pageColor="pink"
      endpoint="/sellers"
      // GRADE de cartoes, e nao uma faixa de largura cheia por vendedor. O que
      // um vendedor tem para mostrar aqui e curto — nome, telefone, cidade,
      // percentual e status —, entao numa faixa de 1.200px o texto ocupava o
      // terco da esquerda e sobrava meia tela de branco antes dos botoes. Em
      // cartao de 320px cabem tres ou quatro por faixa: o mesmo desenho de
      // Clientes, Indicacoes e do Funil.
      grade
      larguraDoCartao={320}
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO}
      rowActions={acoes}
    />
  )
}
