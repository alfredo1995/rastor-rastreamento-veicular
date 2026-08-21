/**
 * Quais gateways de cobranca existem, e qual esta ativo em cada empresa.
 *
 * ─── O que fica aqui ──────────────────────────────────────────────────
 *
 * A LISTA. Nome, capacidades declaradas e como montar o adaptador com a
 * credencial da empresa. Acrescentar gateway e acrescentar uma entrada aqui e
 * um arquivo de adaptador — nada mais no sistema precisa saber que ele nasceu.
 *
 * ─── Gateway declarado e nao implementado ─────────────────────────────
 *
 * Cora, Banco Inter, Efi e Mercado Pago aparecem na lista com
 * `implementado: false`. Poderiam simplesmente nao estar aqui, e a diferenca
 * importa: assim a tela mostra o que EXISTE no roteiro e diz que ainda nao
 * saiu, em vez de deixar o operador procurar uma opcao que nunca aparece e
 * abrir chamado perguntando.
 *
 * Escrever os quatro sem credencial de homologacao produziria codigo que nunca
 * rodou uma vez — erro de campo, de formato de data ou de autenticacao so
 * apareceria no dia em que um cliente real fosse cobrado. Ficam declarados ate
 * haver conta de teste.
 */

import { criarAdaptadorAsaas } from './asaas/asaas.adaptador.js'
import { type Capacidades, type GatewayDeCobranca, SEM_CAPACIDADES } from './porta.js'

export interface GatewayDoRegistro {
  chave: string
  nome: string
  /** Ha adaptador escrito e exercitado? */
  implementado: boolean
  capacidades: Capacidades
  /** O que a empresa precisa preencher para ligar. Alimenta a tela. */
  credenciais: Array<{ campo: string; rotulo: string; segredo: boolean; ajuda?: string }>
  /**
   * Monta o adaptador com a credencial DA EMPRESA. `null` quando ela nao
   * configurou — e a diferenca entre "nao contratou" e "esta fora do ar".
   */
  montar?: (tenantId: bigint) => Promise<GatewayDeCobranca | null>
  /** Por que ainda nao saiu, quando `implementado` e falso. */
  observacao?: string
}

/** Capacidades planejadas para os que ainda nao sairam. Nao sao promessa de data. */
const PLANEJADO: Capacidades = {
  boleto: true, pix: true, cartao: false, assinatura: false,
  carne: false, cancelamento: true, consulta: true, webhook: true,
}

export const GATEWAYS: GatewayDoRegistro[] = [
  {
    chave: 'asaas',
    nome: 'Asaas',
    implementado: true,
    capacidades: {
      boleto: true, pix: true, cartao: true, assinatura: true,
      carne: true, cancelamento: true, consulta: true, webhook: true,
    },
    credenciais: [
      { campo: 'api_key', rotulo: 'Chave de API', segredo: true, ajuda: 'access_token da conta Asaas.' },
      { campo: 'url', rotulo: 'URL da API', segredo: false, ajuda: 'Em branco usa produção. Contendo "sandbox", usa homologação.' },
      { campo: 'api_secret', rotulo: 'Token do webhook', segredo: true, ajuda: 'O mesmo valor cadastrado no Asaas em Integrações › Webhooks.' },
    ],
    montar: criarAdaptadorAsaas,
  },
  {
    chave: 'mercadopago',
    nome: 'Mercado Pago',
    implementado: false,
    capacidades: { ...PLANEJADO, cartao: true },
    credenciais: [
      { campo: 'api_key', rotulo: 'Access Token', segredo: true },
      { campo: 'api_secret', rotulo: 'Segredo do webhook', segredo: true },
    ],
    // O webhook JA e recebido e autenticado (modules/webhooks), o que faltava
    // era emitir. Sem conta de homologacao, o adaptador nao sai.
    observacao: 'Recebe webhook; emissão aguarda conta de homologação.',
  },
  {
    chave: 'cora',
    nome: 'Cora',
    implementado: false,
    capacidades: PLANEJADO,
    credenciais: [
      { campo: 'api_key', rotulo: 'Client ID', segredo: false },
      { campo: 'api_secret', rotulo: 'Certificado / chave privada', segredo: true },
    ],
    observacao: 'Aguarda credencial de homologação. A Cora autentica por certificado mTLS.',
  },
  {
    chave: 'inter',
    nome: 'Banco Inter',
    implementado: false,
    capacidades: PLANEJADO,
    credenciais: [
      { campo: 'api_key', rotulo: 'Client ID', segredo: false },
      { campo: 'api_secret', rotulo: 'Client Secret', segredo: true },
      { campo: 'token', rotulo: 'Certificado (.crt/.key)', segredo: true },
    ],
    observacao: 'Aguarda credencial de homologação. O Inter exige certificado mTLS.',
  },
  {
    chave: 'efi',
    nome: 'Efí Bank',
    implementado: false,
    capacidades: PLANEJADO,
    credenciais: [
      { campo: 'api_key', rotulo: 'Client ID', segredo: false },
      { campo: 'api_secret', rotulo: 'Client Secret', segredo: true },
      { campo: 'token', rotulo: 'Certificado P12', segredo: true },
    ],
    observacao: 'Aguarda credencial de homologação. A Efí exige certificado P12 para PIX.',
  },
]

export const GATEWAY_POR_CHAVE: Map<string, GatewayDoRegistro> = new Map(
  GATEWAYS.map((g) => [g.chave, g])
)

export const CHAVES_DE_GATEWAY: string[] = GATEWAYS.map((g) => g.chave)

export function ehGatewayConhecido(v: unknown): v is string {
  return typeof v === 'string' && GATEWAY_POR_CHAVE.has(v)
}

/**
 * O gateway ATIVO da empresa, ja montado com a credencial dela.
 *
 * Devolve o motivo junto, e nao so `null`, porque as tres razoes de nao haver
 * gateway pedem mensagens diferentes na tela: nao escolheu, escolheu um que
 * ainda nao saiu, ou escolheu e nao preencheu a credencial.
 */
export type MotivoSemGateway = 'nao_escolhido' | 'nao_implementado' | 'sem_credencial'

export interface GatewayDaEmpresa {
  gateway: GatewayDeCobranca | null
  registro: GatewayDoRegistro | null
  motivo: MotivoSemGateway | null
  mensagem: string | null
}

export async function gatewayDaEmpresa(
  tenantId: bigint,
  escolhido: string | null | undefined
): Promise<GatewayDaEmpresa> {
  if (!escolhido) {
    return {
      gateway: null, registro: null, motivo: 'nao_escolhido',
      mensagem: 'Nenhum gateway de pagamento escolhido para esta empresa.',
    }
  }

  const registro = GATEWAY_POR_CHAVE.get(escolhido)
  if (!registro) {
    return {
      gateway: null, registro: null, motivo: 'nao_implementado',
      mensagem: `Gateway "${escolhido}" nao existe no RASTOR.`,
    }
  }

  if (!registro.implementado || !registro.montar) {
    return {
      gateway: null, registro, motivo: 'nao_implementado',
      mensagem: `${registro.nome} ainda nao esta disponivel. ${registro.observacao ?? ''}`.trim(),
    }
  }

  const gateway = await registro.montar(tenantId)
  if (!gateway) {
    return {
      gateway: null, registro, motivo: 'sem_credencial',
      mensagem: `${registro.nome} escolhido, mas sem credencial configurada.`,
    }
  }

  return { gateway, registro, motivo: null, mensagem: null }
}

/** O registro como a tela precisa dele — sem os construtores. */
export function registroParaTela() {
  return GATEWAYS.map((g) => ({
    chave: g.chave,
    nome: g.nome,
    implementado: g.implementado,
    capacidades: g.capacidades,
    credenciais: g.credenciais,
    observacao: g.observacao ?? null,
  }))
}

export { SEM_CAPACIDADES }
