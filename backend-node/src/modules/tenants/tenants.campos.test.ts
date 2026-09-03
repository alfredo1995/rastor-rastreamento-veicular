/**
 * O CAMPO QUE A EDICAO GRAVA E A CRIACAO JOGA FORA.
 *
 * `z.object` REMOVE chave que nao esta no schema — nao recusa, remove. Entao um
 * campo que a tela pede, o banco guarda e a edicao aceita, mas que falta no
 * schema de CRIACAO, e preenchido pela pessoa e descartado em silencio: a API
 * responde 200, a empresa nasce com o campo vazio, e so se descobre abrindo o
 * cadastro depois.
 *
 * Ja aconteceu DUAS vezes no mesmo arquivo:
 *
 *   bairro, cep          corrigidos antes, com o comentario no proprio schema
 *   site, dns_rastor     03/09/2026 — achados pelo dono cadastrando a primeira
 *                        empresa pela tela, e o comentario de bairro/cep estava
 *                        tres linhas acima
 *
 * Comentario nao impede a terceira vez. Este teste impede.
 */
import { describe, expect, it } from 'vitest'
import { createSchema } from './tenants.schema.js'
import { UPDATABLE_FIELDS } from './tenants.service.js'

/**
 * O que a edicao aceita DE PROPOSITO e a criacao nao.
 *
 * Cada entrada carrega o motivo. Sem a lista, a guarda mandaria acrescentar ao
 * cadastro inicial coisas que nao existem no primeiro dia da empresa — e uma
 * guarda que pede o errado e desligada na primeira vez que incomoda.
 */
const SO_NA_EDICAO: Record<string, string> = {
  status: 'empresa nasce ativa; inativar e uma decisao posterior, com motivo',
  logo: 'upload de arquivo, que nao existe no formulario de criacao',
  integ_whatsapp_url: 'integracao se configura depois que a empresa existe',
  integ_whatsapp_token: 'idem',
  integ_whatsapp_session: 'idem',
  integ_billing_tipo: 'idem',
  integ_billing_url: 'idem',
  integ_billing_token: 'idem',
  integ_smtp_host: 'idem',
  integ_smtp_porta: 'idem',
  integ_smtp_usuario: 'idem',
  integ_smtp_senha: 'idem',
  integ_smtp_criptografia: 'idem',
  integ_smtp_remetente: 'idem',
  integ_sms_provedor: 'idem',
  integ_sms_url: 'idem',
  integ_sms_token: 'idem',
  integ_sms_remetente: 'idem',
}

const chavesDeCriacao = () => new Set(Object.keys(createSchema.shape))

describe('cadastro de empresa: nenhum campo se perde entre criar e editar', () => {
  /**
   * AFIRMA SOBRE A COLHEITA ANTES DO RESULTADO.
   *
   * Schema vazio, ou lista vazia, dariam o mesmo verde de guarda satisfeita.
   */
  it('a guarda enxerga os dois lados', () => {
    expect(UPDATABLE_FIELDS.length).toBeGreaterThan(30)
    expect(chavesDeCriacao().size).toBeGreaterThan(15)
    // os campos do defeito de 03/09/2026 tem de estar nos DOIS lados
    for (const campo of ['site', 'dns_rastor', 'bairro', 'cep']) {
      expect(UPDATABLE_FIELDS as readonly string[], `edicao perdeu ${campo}`).toContain(campo)
      expect(chavesDeCriacao(), `criacao perdeu ${campo}`).toContain(campo)
    }
  })

  it('todo campo que a edicao grava, a criacao aceita — ou esta declarado', () => {
    const criacao = chavesDeCriacao()
    const perdidos = (UPDATABLE_FIELDS as readonly string[])
      .filter((campo) => !criacao.has(campo))
      .filter((campo) => !(campo in SO_NA_EDICAO))
      .sort()

    expect(
      perdidos,
      'Campo aceito na EDICAO e ausente do schema de CRIACAO. Quem preencher ' +
      'esse campo no cadastro de Nova Empresa vai perde-lo em silencio, com ' +
      'resposta 200 — `z.object` remove chave desconhecida em vez de recusar. ' +
      'Acrescente ao createSchema (e ao `create` do service, senao ele passa a ' +
      'validacao e mesmo assim nao e gravado), ou declare em SO_NA_EDICAO com ' +
      'o motivo. ' + perdidos.join(', ')
    ).toEqual([])
  })

  it('nenhuma excecao de SO_NA_EDICAO esta vencida', () => {
    const edicao = new Set(UPDATABLE_FIELDS as readonly string[])
    const criacao = chavesDeCriacao()

    const vencidas = Object.keys(SO_NA_EDICAO)
      .filter((campo) => !edicao.has(campo) || criacao.has(campo))
      .sort()

    expect(
      vencidas,
      'Excecao que deixou de ser verdade: o campo saiu da edicao, ou passou a ' +
      'ser aceito na criacao. Tire da lista — excecao que sobra depois de o ' +
      'codigo mudar e o comentario velho que manda procurar o que nao ha. ' +
      vencidas.join(', ')
    ).toEqual([])
  })

  /**
   * O CAMPO PRECISA TER NOME NA MENSAGEM DE ERRO.
   *
   * A tela traduz `errors` para "Razao Social: obrigatorio | CNPJ: obrigatorio".
   * Campo sem rotulo em `ROTULO_DO_CAMPO` volta a aparecer pela chave crua
   * (`admin_senha`), que e melhor que "Required" mas ainda e o nome da coluna,
   * e nao o que esta escrito na tela.
   */
  it('todo campo do createSchema tem nome na mensagem de erro da tela', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const { fileURLToPath } = await import('node:url')
    const aqui = path.dirname(fileURLToPath(import.meta.url))
    const tela = path.resolve(aqui, '../../../../frontend/src/pages/Tenants.jsx')

    const codigo = fs.readFileSync(tela, 'utf8')
    const bloco = codigo.split('const ROTULO_DO_CAMPO = {')[1]?.split('}')[0] ?? ''
    expect(bloco.length, 'nao achei ROTULO_DO_CAMPO em Tenants.jsx').toBeGreaterThan(200)

    const semRotulo = [...chavesDeCriacao()]
      .filter((campo) => !bloco.includes(campo + ':'))
      .sort()

    expect(
      semRotulo,
      'Campo do createSchema sem rotulo em ROTULO_DO_CAMPO (frontend/src/pages/' +
      'Tenants.jsx). A faixa de erro mostraria o nome da COLUNA em vez do nome ' +
      'que esta na tela. ' + semRotulo.join(', ')
    ).toEqual([])
  })

  /**
   * Aceitar no schema e METADE do trabalho: `create` monta `tenantData` campo a
   * campo, e o que nao estiver la nao chega ao banco mesmo tendo passado pela
   * validacao. Foi assim que `site` ficou de fora nos DOIS lugares.
   */
  it('o que a criacao aceita, o service grava', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const { fileURLToPath } = await import('node:url')
    const aqui = path.dirname(fileURLToPath(import.meta.url))
    const codigo = fs.readFileSync(path.join(aqui, 'tenants.service.ts'), 'utf8')

    const corpo = codigo.split('export async function create(')[1] ?? ''
    const tenantData = corpo.split('return prisma.$transaction')[0] ?? ''
    expect(tenantData.length, 'nao achei o bloco tenantData de create()').toBeGreaterThan(200)

    // Campos que `create` resolve de outro jeito, e nao por `input.<campo>`.
    const naoVemDoInput = new Set(['admin_nome', 'admin_email', 'admin_senha', 'status', 'logo'])

    const semGravar = [...chavesDeCriacao()]
      .filter((campo) => !naoVemDoInput.has(campo))
      .filter((campo) => !tenantData.includes('input.' + campo))
      .sort()

    expect(
      semGravar,
      'Campo aceito pelo createSchema que `create` nao copia para `tenantData`. ' +
      'Ele passa na validacao e mesmo assim nao chega ao banco — o mesmo ' +
      'silencio, um passo depois. ' + semGravar.join(', ')
    ).toEqual([])
  })
})
