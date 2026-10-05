import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

/**
 * Pontos de instalacao, em GRADE de cartoes (02/10/2026).
 *
 * A faixa de largura cheia desenhava uma LINHA DE PLANILHA sem cabecalho:
 * "Responsavel: X   Cidade: Y   UF: PR   Valor/Instalacao: R$ 80,00" numa
 * linha so, e meia tela de branco ate a borda direita. Um ponto de instalacao
 * tem pouco dado — cabe num cartao de ~320px, e tres ou quatro cabem na faixa
 * que antes mostrava um.
 *
 * Cidade e valor viram CHIPS coloridos porque sao o que se procura aqui: para
 * onde mando o tecnico, e quanto a empresa paga por instalacao naquele ponto.
 * O telefone entrou na lista (ja existia no formulario e nao aparecia em lugar
 * nenhum): e o cartao que diz para quem ligar antes de mandar o carro.
 */
const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'cidade', label: 'Cidade', chip: 'gray', chipIcone: '📍' },
  { key: 'valor_por_instalacao', label: 'Valor/Instalacao', money: true, chip: 'green', chipIcone: '💰' },
  { key: 'estado', label: 'UF' },
  { key: 'responsavel', label: 'Responsavel' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome do Ponto', required: true, secao: 'Ponto', secaoIcone: '📍' },
  { key: 'responsavel', label: 'Responsavel', secao: 'Ponto' },
  { key: 'endereco', label: 'Endereco', secao: 'Endereço', secaoIcone: '🗺️' },
  { key: 'cidade', label: 'Cidade', secao: 'Endereço' },
  { key: 'estado', label: 'UF', secao: 'Endereço' },
  { key: 'telefone', label: 'Telefone', secao: 'Contato e valor', secaoIcone: '📞' },
  { key: 'valor_por_instalacao', label: 'Valor por Instalação', type: 'number', secao: 'Contato e valor' },
]

export default function InstallationPoints() {
  // 🏪 e nao as letras "PI": o padrao do painel e icone POR TIPO de coisa, e
  // sigla no lugar do icone ja sobreviveu a tres correcoes por viver fora de
  // onde a vistoria olhava. O ponto de instalacao e a oficina onde o carro
  // entra.
  return <CrudPage title="Pontos de Instalação" pageIcon="🏪" pageColor="teal" endpoint="/installation-points" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} grade larguraDoCartao={320} />
}
