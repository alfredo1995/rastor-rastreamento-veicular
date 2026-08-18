import { useState, useEffect } from 'react'
import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_DEVICES } from '../utils/statusFilters'
import api from '../services/api'

/**
 * Onze colunas nao cabiam em tela nenhuma — a tabela so existia atras da barra
 * de rolagem lateral. Viraram seis, juntando o que se le junto (`sub` empilha
 * o segundo campo sob o primeiro), sem esconder um dado sequer.
 *
 * `p` e a prioridade: quanto maior, mais cedo a coluna sai quando falta
 * largura. As tres primeiras nao tem `p` porque nunca saem — IMEI identifica o
 * aparelho, o modelo diz o que ele e, e "comunicando agora?" e a pergunta que
 * leva alguem a abrir esta tela.
 */
const columns = [
  // O identificador na plataforma quase sempre repete o IMEI; quando difere, e
  // exatamente o caso que confunde, e por isso ele fica logo abaixo.
  { key: 'imei', label: 'IMEI', sub: 'identificador' },
  // `fabricante` e quem FEZ o rastreador (vem de `vendor`, 381 dos 401
  // preenchidos). `fornecedor`, quem vendeu, e digitacao manual e continua so
  // no formulario.
  { key: 'modelo', label: 'Modelo', sub: 'tecnologia' },
  { key: 'fabricante', label: 'Fabricante' },
  { key: 'tecnico', label: 'Técnico', sub: 'local_instalacao' },
  // Espelho da plataforma: diz se o rastreador comunicou agora, com o horario
  // embaixo. Diferente de `status`, que e o ponto do processo interno.
  {
    key: 'status_plataforma', label: 'Comunicação',
    sub: (d) => (d.ultima_comunicacao ? new Date(d.ultima_comunicacao).toLocaleString('pt-BR') : null),
  },
  { key: 'status', label: 'Status' },
]

/** Seletores acima da tabela. `optionsKey` e o nome da lista em /devices/facets. */
const FILTROS_DE_VALOR = [
  { key: 'fabricante', label: 'Fabricante', optionsKey: 'fabricantes' },
  { key: 'modelo', label: 'Modelo', optionsKey: 'modelos' },
  // Mesmo parametro dos cartoes contadores: escolher aqui marca o cartao,
  // e escolher o cartao marca aqui.
  { key: 'status', label: 'Status', optionsKey: 'status', sempreVisivel: true },
]

export default function Devices() {
  const [modelOptions, setModelOptions] = useState([])

  useEffect(() => {
    api.get('/device-models').then(r => {
      const models = r.data.data || []
      setModelOptions(models.map(m => ({ value: m.nome || m.modelo, label: `${m.nome || m.modelo}${m.fabricante ? ` (${m.fabricante})` : ''}` })))
    }).catch(() => {})
  }, [])

  const formFields = [
    { key: 'identificador', label: 'Identificador (ID)', placeholder: 'ID ou IMEI do rastreador' },
    { key: 'imei', label: 'IMEI', required: true },
    { key: 'modelo', label: 'Modelo', type: 'select', options: modelOptions },
    { key: 'tecnologia', label: 'Tecnologia', placeholder: 'Ex: 4G, 3G, GPS, OBD' },
    { key: 'comodato', label: 'Comodato', type: 'select', options: [
      { value: '0', label: 'Não' },
      { value: '1', label: 'Sim' },
    ]},
    { key: 'fornecedor', label: 'Fornecedor' },
    { key: 'data_compra', label: 'Data Compra', type: 'date' },
    { key: 'status', label: 'Status', type: 'select', options: [
      { value: 'livre', label: 'Livre' },
      { value: 'vinculado', label: 'Vinculado' },
      { value: 'estoque', label: 'Estoque' },
      { value: 'bancada', label: 'Bancada' },
      { value: 'com_tecnico', label: 'Com Técnico' },
      { value: 'enviado_instalacao', label: 'Enviado Instalação' },
    ]},
    { key: 'com_chip', label: 'Com Chip', type: 'select', options: [
      { value: '0', label: 'Não' },
      { value: '1', label: 'Sim' },
    ]},
    { key: 'contingencia', label: 'Contingência', placeholder: 'Informação de contingência' },
    { key: 'valor', label: 'Valor', type: 'number' },
    { key: 'lote', label: 'Lote' },
    { key: 'observacoes', label: 'Observações' },
  ]

  return (
    <CrudPage
      title="Rastreadores"
      pageIcon="R"
      pageColor="purple"
      endpoint="/devices"
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_DEVICES}
      // As opcoes saem do que existe cadastrado, nao de uma lista fixa: o
      // parque tem 22 grafias de modelo e 9 de fabricante, e uma lista escrita
      // a mao aqui envelheceria no primeiro lote novo. `/devices/facets`
      // devolve os valores agrupados e ja contados.
      facetsEndpoint="/devices/facets"
      facetFilters={FILTROS_DE_VALOR}
    />
  )
}
