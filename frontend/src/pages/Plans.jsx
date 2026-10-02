import { useState, useEffect } from 'react'
import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'
import api from '../services/api'
import { useAuth } from '../contexts/AuthContext'

/**
 * As quatro informações que definem um plano viram CHIPS coloridos — pílulas
 * de leitura, não botões: nada aqui é clicável além de copiar.
 *
 * Cada uma ganha a cor do seu TIPO, que é o vocabulário do painel: dinheiro em
 * verde, ciclo de cobrança em azul, prazo de contrato em roxo, promoção em
 * laranja. Em texto corrido os quatro tinham o mesmo peso, e o preço — a única
 * coisa que se procura numa tabela de preços — não se destacava de "mensal".
 *
 * "Promocional: Não" NÃO vira chip (`ocultarValores`): é a regra, e repetir a
 * regra em toda linha faz o laranja parar de significar exceção.
 */
const CHIPS_DO_PLANO = [
  { key: 'valor', label: 'Valor', money: true, chip: 'green', chipIcone: '💰' },
  { key: 'periodicidade', label: 'Periodicidade', chip: 'blue', chipIcone: '🔁' },
  { key: 'tempo_contrato', label: 'Contrato', sufixo: 'meses', chip: 'purple', chipIcone: '📄' },
  { key: 'promocional_label', label: 'Promocional', chip: 'orange', chipIcone: '🏷️',
    ocultarValores: ['Nao', 'Não', '0', 'nao', 'não'] },
]

const columns = [
  { key: 'nome', label: 'Nome' },
  ...CHIPS_DO_PLANO,
  { key: 'status', label: 'Status' },
]

// Para quem VENDE, o que o plano inclui importa mais que se e promocional:
// e o que ele explica ao cliente. A descricao so aparecia dentro do formulario,
// que o vendedor nao abre.
const colunasDeVenda = [
  { key: 'nome', label: 'Plano' },
  ...CHIPS_DO_PLANO,
  // Fora dos chips de propósito: é texto corrido, e é o que o vendedor LÊ
  // para o cliente. Numa pílula ele ficaria truncado ou quebraria a linha.
  { key: 'descricao', label: 'O que inclui' },
]

export default function Plans() {
  const { user } = useAuth()
  // Vendedor e supervisor LEEM a tabela para vender; so o admin muda preco
  // (a API recusa a escrita aos outros). Sem `readOnly` a tela oferecia
  // "Novo" e "Editar" que terminavam em "Perfil sem permissao".
  const soLeitura = user?.perfil !== 'admin'
  const [contractOptions, setContractOptions] = useState([])

  useEffect(() => {
    // `/contracts` e so do admin: para os demais, o seletor do formulario
    // (que eles nem abrem) daria um 403 a cada visita.
    if (soLeitura) return
    api.get('/contracts').then(r => {
      const templates = r.data.data || []
      setContractOptions(templates.map(t => ({ value: String(t.id), label: t.nome })))
    }).catch(() => {})
  }, [soLeitura])

  // Campos agrupados em seções (padrão de todo formulário): Dados do plano,
  // Cobrança e Contrato. A ordem mantém cada seção consecutiva — carência e
  // promocional sobem para perto de valor/periodicidade (Cobrança).
  const formFields = [
    { key: 'nome', label: 'Nome', required: true, secao: 'Dados do plano', secaoIcone: '📋' },
    { key: 'descricao', label: 'Descrição', type: 'textarea', secao: 'Dados do plano' },
    { key: 'valor', label: 'Valor', type: 'number', required: true, secao: 'Cobrança', secaoIcone: '💳' },
    { key: 'periodicidade', label: 'Periodicidade', type: 'select', secao: 'Cobrança', options: [
      { value: 'mensal', label: 'Mensal' },
      { value: 'bimestral', label: 'Bimestral' },
      { value: 'trimestral', label: 'Trimestral' },
      { value: 'semestral', label: 'Semestral' },
      { value: 'anual', label: 'Anual' },
    ]},
    { key: 'carencia_dias', label: 'Carência para Cobrança (dias)', type: 'number', placeholder: 'Ex: 30', secao: 'Cobrança' },
    { key: 'promocional', label: 'Promocional', type: 'select', secao: 'Cobrança', options: [
      { value: '0', label: 'Não' },
      { value: '1', label: 'Sim' },
    ]},
    { key: 'tempo_contrato', label: 'Tempo de Contrato (meses)', type: 'number', placeholder: 'Ex: 12', secao: 'Contrato', secaoIcone: '📄' },
    { key: 'modelo_contrato_id', label: 'Modelo de Contrato', type: 'select', options: contractOptions, secao: 'Contrato' },
  ]

  return (
    <CrudPage
      title={soLeitura ? 'Tabela de Preços' : 'Planos'}
      subtitle={soLeitura ? 'Planos vigentes e o valor de cada um. Preço quem define é o administrador.' : undefined}
      pageIcon="PL" pageColor="teal" endpoint="/plans" columns={soLeitura ? colunasDeVenda : columns} formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO} readOnly={soLeitura}
      // Cartoes LADO A LADO, e nao uma faixa de 1.200px por plano: um plano tem
      // nome e quatro chips curtos, entao a faixa cheia deixava dois tercos de
      // branco a direita e empilhava a tabela de precos em rolagem. A grade
      // mostra tres (ou quatro) planos por faixa, que e como se COMPARA preco —
      // a pergunta desta tela e "qual vale mais", nunca "quanto custa um".
      //
      // Mais largo na visao do VENDEDOR: ali entra "O que inclui" em texto
      // corrido, e num cartao de 320px cada plano virava sete linhas.
      grade larguraDoCartao={soLeitura ? 380 : 320}
    />
  )
}
