/**
 * SUPORTE / TICKETS.
 *
 * `POST /support-tickets/:id/reply` e `.../close` existiam desde a v4.1 e
 * nenhuma tela os chamava: responder um chamado so era possivel por `curl`.
 * Um modulo de suporte em que nao se responde e um modulo de suporte que nao
 * existe. Achado em 25/08/2026 pela guarda de contrato de rotas.
 */

import { useState } from 'react'
import CrudPage from '../components/CrudPage'
import ConversaDoChamado from '../components/ConversaDoChamado'
import api from '../services/api'
import { STATUS_FILTERS_TICKETS } from '../utils/statusFilters'

/**
 * A ORDEM aqui e o desenho do cartao: a PRIMEIRA coluna vira o titulo.
 *
 * Ela comecava pelo `id` — e num cartao isso punha "12" em negrito no topo e o
 * ASSUNTO do chamado perdido no meio dos pares "rotulo: valor". O numero do
 * chamado serve para citar o caso ("sobre o 12"), nao para reconhecer qual e:
 * quem olha a lista procura "rastreador sem transmitir". Entao o assunto subiu
 * para o titulo e o numero virou chip.
 */
const columns = [
  { key: 'assunto', label: 'Assunto' },
  // `protocolo` nao existe na tabela: a coluna vinha sempre vazia. O numero do
  // chamado e o id.
  { key: 'id', label: 'Nº', chip: 'gray', chipIcone: '🎫' },
  // Cliente como CHIP, e nao "Cliente: ...": e de quem e o chamado, a segunda
  // pergunta depois do assunto.
  { key: 'client_nome', label: 'Cliente', chip: 'blue', chipIcone: '👤' },
  { key: 'prioridade', label: 'Prioridade', chip: 'orange', chipIcone: '🚩' },
  { key: 'user_nome', label: 'Responsável' },
  { key: 'status', label: 'Status' },
  { key: 'created_at', label: 'Aberto em', instante: true },
]

const formFields = [
  // Mesmo defeito de Faturas, achado pela guarda no mesmo dia: pedia o id do
  // cliente, que o painel não mostra em lugar nenhum. Ver Invoices.jsx.
  {
    key: 'client_id', label: 'Cliente', type: 'busca', required: true,
    secao: 'Cliente', secaoIcone: '👤',
    // Lista propria do modulo, e nao `/clients`: o perfil suporte nao le
    // `/clients`, e o seletor vinha VAZIO justamente para quem abre chamado.
    endpoint: '/support-tickets/opcoes/clientes', optionLabel: 'nome', optionDetail: 'cpf_cnpj',
    placeholder: 'Digite o nome ou o CPF/CNPJ',
    vazio: 'Nenhum cliente cadastrado nesta empresa',
  },
  { key: 'assunto', label: 'Assunto', required: true, secao: 'Chamado', secaoIcone: '📝' },
  // A API pede `descricao`. O campo se chamava `mensagem` e o chamado nao
  // era criado: a validacao recusava com "dados invalidos" (26/09/2026).
  { key: 'descricao', label: 'Mensagem', required: true, type: 'textarea', secao: 'Chamado' },
  {
    key: 'user_id', label: 'Responsável', type: 'select',
    secao: 'Atendimento', secaoIcone: '🏷️',
    endpoint: '/support-tickets/opcoes/responsaveis', optionLabel: 'nome', optionValue: 'id',
    ajuda: 'Quem vai cuidar deste chamado. Deixe vazio para ficar com você.',
  },
  { key: 'prioridade', label: 'Prioridade', type: 'select', secao: 'Atendimento', options: [
    { value: 'baixa', label: 'Baixa' },
    { value: 'media', label: 'Media' },
    { value: 'alta', label: 'Alta' },
    { value: 'urgente', label: 'Urgente' },
  ]},
]

function acoesDoChamado(abrirConversa) {
  return [
  {
    // V — ver a conversa inteira: abertura, respostas e tratativas, com autor
    // e perfil. Ver ConversaDoChamado.jsx.
    chave: 'ver',
    rotulo: '👁️',
    titulo: 'Ver as mensagens e as tratativas do chamado',
    cor: 'var(--color-indigo, #5856D6)',
    soLeitura: true,
    aoClicar: async (item) => { abrirConversa(item.id) },
  },
  {
    chave: 'responder',
    rotulo: '💬',
    titulo: 'Responder o chamado',
    cor: 'var(--color-blue)',
    // Chamado fechado nao recebe resposta: a resposta iria para um lugar que
    // ninguem acompanha mais, e do lado de fora parece que foi respondido.
    aparece: (item) => item.status !== 'fechado',
    pergunta: {
      titulo: 'Responder chamado',
      rotulo: 'Mensagem para o cliente',
      exemplo: 'Ex.: o tecnico passa amanha entre 9h e 12h para trocar o rastreador.',
      minimo: 3,
      confirmar: 'Enviar resposta',
    },
    // O backend move `aberto` para `em_andamento` sozinho ao receber a
    // primeira resposta — por isso a lista recarrega e o status muda na tela.
    aoClicar: (item, mensagem) => api.post(`/support-tickets/${item.id}/reply`, { mensagem }),
  },
  {
    chave: 'fechar',
    rotulo: '🔒',
    titulo: 'Fechar o chamado',
    cor: 'var(--color-orange)',
    aparece: (item) => item.status !== 'fechado',
    aoClicar: (item) => api.post(`/support-tickets/${item.id}/close`),
  },
  ]
}

export default function SupportTickets() {
  const [conversa, setConversa] = useState(null)
  // A lista recarrega ao fechar a conversa: responder por ela muda o status
  // (aberto -> em andamento), e a linha tem de mostrar isso.
  const [versao, setVersao] = useState(0)
  return (
    <>
    <CrudPage
      key={versao}
      title="Suporte / Tickets"
      pageIcon="SU"
      emptyIcon="🎫"
      pageColor="purple"
      endpoint="/support-tickets"
      // GRADE de cartoes, nao uma faixa por chamado: um chamado tem assunto,
      // cliente, responsavel e data — cabe num cartao de 360px, e numa faixa de
      // 1.200 sobrava meia tela de branco entre o texto e os tres botoes.
      grade
      larguraDoCartao={360}
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_TICKETS}
      rowActions={acoesDoChamado(setConversa)}
    />
    {conversa && (
      <ConversaDoChamado
        chamadoId={conversa}
        onFechar={(mudou) => { setConversa(null); if (mudou) setVersao((v) => v + 1) }}
      />
    )}
    </>
  )
}
