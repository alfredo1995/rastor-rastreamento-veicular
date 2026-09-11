/**
 * A URL por onde o CLIENTE FINAL alcanca este sistema.
 *
 * ─── Por que existe ───────────────────────────────────────────────────
 *
 * Tres lugares montavam link com `https://painel.rastor.com.br` escrito no
 * meio do codigo: a mensagem da regua de cobranca, o convite do NPS e o link
 * de indicacao. Os tres vao para o cliente final, por WhatsApp ou e-mail.
 *
 * Numa segunda instalacao — outro servidor, outro dominio, outra empresa — o
 * cliente receberia o link do painel da PRIMEIRA. E o defeito nao aparece em
 * teste nenhum: o texto e valido, o link abre, e a pagina que abre e de outra
 * empresa. So aparece quando um cliente liga perguntando por que a fatura dele
 * esta num sistema que ele nao conhece.
 *
 * ─── Como se configura ────────────────────────────────────────────────
 *
 * `APP_URL` no ambiente, sem barra no fim:
 *
 *   APP_URL=https://painel.suaempresa.com.br
 *
 * Nao ha padrao. Sem a variavel, `env.ts` recusa subir — e essa e a escolha
 * deliberada: um padrao plausivel aqui significaria mandar cliente para o
 * dominio errado em silencio, que e exatamente o que se esta corrigindo.
 */
import { env } from '../config/env.js'

/**
 * Monta uma URL publica a partir de um caminho.
 *
 * @example urlPublica('/portal/faturas/12')  ->  https://painel.x.com.br/portal/faturas/12
 */
export function urlPublica(caminho: string): string {
  const base = env.APP_URL.replace(/\/+$/, '')
  const rota = caminho.startsWith('/') ? caminho : `/${caminho}`
  return `${base}${rota}`
}

/**
 * Link da fatura no portal do cliente.
 *
 * Recebe o TOKEN, e nao o id. Ate 25/08/2026 era `/portal/faturas/{id}`, com
 * dois defeitos ao mesmo tempo: a pagina nao existia (quem clicava caia no
 * login do painel) e o endereco era o numero sequencial da fatura, entao
 * trocar um digito abriria a de outro cliente. Ver
 * `modules/invoices/token-publico.ts` — o token nasce sob demanda, na hora de
 * montar o link.
 */
export const linkDaFatura = (token: string) => urlPublica(`/portal/fatura/${token}`)

/** Link da pesquisa de satisfacao. */
export const linkDoNps = (token: string) => urlPublica(`/portal/nps/${token}`)

/** Link de indicacao que o cliente compartilha. */
export const linkDeIndicacao = (codigo: string) => urlPublica(`/portal/indique/${codigo}`)

/**
 * Link de assinatura do contrato — o QUARTO link que vai ao cliente final, e o
 * unico que ficou de fora da correcao de 21/08/2026.
 *
 * Ele era montado assim, ate 25/08:
 *
 *     const signUrl = (input.base_url ?? '') + '/api/contracts/sign/' + token
 *
 * Duas coisas erradas na mesma linha, e a segunda e pior que a primeira:
 *
 *   1. O dominio vinha do CORPO DA REQUISICAO, opcional. Como ninguem mandava
 *      `base_url` — conferido: nenhum lugar do painel manda —, o cliente
 *      recebia por WhatsApp o texto `/api/contracts/sign/abc123`. Um caminho
 *      relativo nao vira link clicavel em aplicativo de mensagem nenhum.
 *   2. Mesmo com dominio, apontava para a ROTA DA API, que responde JSON. O
 *      cliente que colasse aquilo no navegador veria `{"success":true,...}` e
 *      concluiria, com razao, que o sistema esta quebrado.
 *
 * Agora aponta para a pagina publica do painel, que consome essa mesma API.
 */
export const linkDeAssinatura = (token: string) => urlPublica(`/portal/contrato/${token}`)

/**
 * A pagina onde qualquer pessoa confere um contrato pela impressao do rodape.
 *
 * Vai IMPRESSA no proprio PDF: sem o endereco, o hexadecimal do rodape e um
 * numero que ninguem sabe onde checar — que foi exatamente o estado ate
 * 27/08/2026. Quem recebe o documento por e-mail ou em papel precisa
 * conseguir conferir sem ter acesso ao painel.
 */
export const linkDeConferencia = (impressao?: string) =>
  urlPublica(impressao ? `/portal/conferir/${impressao}` : '/portal/conferir')

/**
 * O endereco que a EMPRESA cadastra no painel do gateway dela.
 *
 * ─── Por que isto precisa aparecer na tela (11/09/2026) ───────────────
 *
 * A rota e `POST /api/webhooks/cobranca/:gateway/:tenantId`, e o id da empresa
 * vai no caminho porque o corpo nao diz de quem e a credencial. So que **o
 * painel nunca mostrou o id da empresa a ela** — nem o endereco montado. Quem
 * abrisse a conta na Efi nao tinha como saber o que colar no campo de webhook
 * do banco, e o caminho natural e adivinhar.
 *
 * Errar esse endereco nao produz erro visivel: o gateway entrega a notificacao
 * a um 404, desiste depois de algumas tentativas, e a partir dai **o cliente
 * paga e a fatura fica pendente para sempre**, com a regua perseguindo quem ja
 * pagou. Foi exatamente o que aconteceu em 28/08/2026, com o webhook do Asaas
 * desligado do lado deles — sem sintoma nenhum por dias.
 */
export const urlDeWebhookDeCobranca = (gateway: string, tenantId: number | bigint) =>
  urlPublica(`/api/webhooks/cobranca/${gateway}/${tenantId}`)
