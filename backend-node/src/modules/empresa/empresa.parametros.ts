/**
 * Leitura de parametro da empresa pelos demais modulos.
 *
 * Esta e a porta que contratos, faturas e ordens de servico usam para saber a
 * regra da empresa. Antes dela, cada modulo resolvia sozinho — e resolvia
 * diferente:
 *
 *   - `invoices.service.calculate` trazia `2` de multa e `1` de juros escritos
 *     no proprio corpo da funcao, como `?? 2` e `?? 1`. Quem lesse a tela de
 *     Configuracoes com os campos em branco concluiria que nao havia encargo
 *     nenhum; a fatura vinha com 2% assim mesmo.
 *   - `contracts.routes` fixava 30 dias de validade do link de assinatura
 *     numa expressao no meio da criacao do contrato.
 *
 * O padrao agora e um so, declarado no catalogo, e a tela mostra qual valor
 * esta em uso — inclusive quando o valor em uso e o padrao.
 */

import { prisma } from '../../config/database.js'
import { CAMPOS, CAMPO_POR_CHAVE, type CampoResolvido } from './empresa.catalogo.js'

/**
 * Devolve `undefined` para "nao preenchido", e nunca `null`, porque quem chama
 * usa `undefined` como sinal de que o padrao do catalogo deve entrar.
 *
 * Vazio conta como nao preenchido: as colunas herdadas do PHP gravam `''`
 * onde deveriam gravar NULL, e sem isto o padrao nunca entraria.
 */
function converter(campo: CampoResolvido, valor: unknown): unknown {
  if (valor === null || valor === undefined || valor === '') return undefined

  // Booleano em coluna SQL e 0/1; dentro do JSON de tenant_parametros e
  // booleano de verdade.
  if (campo.tipo === 'booleano') {
    return campo.destino === 'parametros' ? Boolean(valor) : Number(valor) === 1
  }
  if (campo.tipo === 'inteiro' || campo.tipo === 'decimal') {
    const n = Number(valor)
    return Number.isFinite(n) ? n : undefined
  }
  return typeof valor === 'bigint' ? Number(valor) : valor
}

/**
 * Valor efetivo de um parametro: o que a empresa gravou, ou o padrao do
 * catalogo. Nunca devolve `undefined` para chave que declara padrao.
 *
 * Lanca para chave fora do catalogo — erro de digitacao aqui viraria "a regra
 * sumiu" em producao, e e melhor quebrar o teste.
 */
export async function parametro<T = unknown>(tenantId: number, chave: string): Promise<T> {
  const todos = await parametros(tenantId, [chave])
  return todos[chave] as T
}

/**
 * Varios parametros de uma vez, com no maximo tres consultas.
 *
 * Preferir esta a chamadas repetidas de `parametro`: a geracao de contrato le
 * uma duzia de chaves, e uma consulta por chave seriam doze idas ao banco por
 * contrato.
 */
export async function parametros(
  tenantId: number,
  chaves: string[]
): Promise<Record<string, unknown>> {
  const id = BigInt(tenantId)

  const campos = chaves.map((chave) => {
    const campo = CAMPO_POR_CHAVE.get(chave)
    if (!campo) throw new Error(`Parametro "${chave}" nao existe no catalogo da empresa.`)
    return campo
  })

  const precisaTenants = campos.some((c) => c.destino === 'tenants')
  const precisaSettings = campos.some((c) => c.destino === 'tenant_settings')
  const gruposDeParametro = [...new Set(campos.filter((c) => c.destino === 'parametros').map((c) => c.grupo))]

  const [tenant, settings, linhas] = await Promise.all([
    precisaTenants ? prisma.tenants.findUnique({ where: { id } }) : Promise.resolve(null),
    precisaSettings ? prisma.tenant_settings.findFirst({ where: { tenant_id: id } }) : Promise.resolve(null),
    gruposDeParametro.length
      ? prisma.tenant_parametros.findMany({ where: { tenant_id: id, grupo: { in: gruposDeParametro } } })
      : Promise.resolve([]),
  ])

  const doJson: Record<string, unknown> = {}
  for (const linha of linhas) {
    const v = linha.valores as Record<string, unknown> | null
    if (v && typeof v === 'object') Object.assign(doJson, v)
  }

  const origens: Record<string, Record<string, unknown> | null> = {
    tenants: tenant as Record<string, unknown> | null,
    tenant_settings: settings as Record<string, unknown> | null,
    parametros: doJson,
  }

  const saida: Record<string, unknown> = {}
  for (const campo of campos) {
    const convertido = converter(campo, origens[campo.destino]?.[campo.chave])
    saida[campo.chave] = convertido !== undefined ? convertido : campo.padrao
  }
  return saida
}

/**
 * Dados da empresa prontos para substituir variavel de documento.
 *
 * Devolve o mapa `{chave} -> texto` usado na geracao de contrato. Fica aqui, e
 * nao em contracts, porque a lista de dados da empresa e do cadastro — quando
 * um campo novo entrar no cadastro, a variavel correspondente aparece no
 * contrato sem ninguem lembrar de atualizar duas listas.
 */
export async function variaveisDaEmpresa(tenantId: number): Promise<Record<string, string>> {
  // TODAS as chaves do catalogo, e nao uma lista escrita a mao.
  //
  // O cabecalho deste arquivo prometia que "quando um campo novo entrar no
  // cadastro, a variavel correspondente aparece no contrato sem ninguem
  // lembrar de atualizar duas listas". A promessa era falsa: havia uma lista
  // de 26 chaves aqui dentro, e tudo que entrasse no catalogo depois ficava
  // de fora dela em silencio.
  //
  // Em 24/08/2026 isso apareceu na conta: dos 26 parametros que a guarda
  // `parametros-lidos.test.ts` achou orfaos, oito eram dado de empresa que so
  // faria sentido num documento — banco, encarregado da LGPD, regime
  // tributario, renovacao automatica. Ninguem os tinha esquecido; a lista e
  // que nunca cresceu.
  const p = await parametros(tenantId, CAMPOS.map((c) => c.chave))

  const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v))

  // `{chave}` para toda chave do catalogo. Os apelidos abaixo continuam
  // valendo porque sao os nomes que os modelos de contrato ja usam — tirar um
  // deles quebraria contrato salvo em producao.
  const genericas: Record<string, string> = {}
  for (const campo of CAMPOS) genericas[`{${campo.chave}}`] = texto(p[campo.chave])

  // Endereco numa linha, do jeito que entra no preambulo do contrato.
  const partes = [
    texto(p.endereco), texto(p.numero) && `nº ${texto(p.numero)}`, texto(p.complemento),
    texto(p.bairro), texto(p.cidade) && `${texto(p.cidade)}/${texto(p.estado)}`,
    texto(p.cep) && `CEP ${texto(p.cep)}`,
  ].filter(Boolean)

  return {
    ...genericas,
    '{empresa_nome}': texto(p.empresa_nome),
    '{empresa_fantasia}': texto(p.nome_fantasia),
    '{empresa_cnpj}': texto(p.cnpj),
    '{empresa_ie}': texto(p.inscricao_estadual),
    '{empresa_im}': texto(p.inscricao_municipal),
    '{empresa_responsavel}': texto(p.responsavel),
    '{empresa_cpf_responsavel}': texto(p.cpf_responsavel),
    '{empresa_endereco}': partes.join(', '),
    '{empresa_logradouro}': texto(p.endereco),
    '{empresa_numero}': texto(p.numero),
    '{empresa_bairro}': texto(p.bairro),
    '{empresa_cidade}': texto(p.cidade),
    '{empresa_uf}': texto(p.estado),
    '{empresa_cep}': texto(p.cep),
    '{empresa_email}': texto(p.email),
    '{empresa_telefone}': texto(p.telefone),
    '{empresa_whatsapp}': texto(p.whatsapp),
    '{empresa_site}': texto(p.site),
    // Foro em branco cai na cidade da empresa: contrato sem foro eleito e
    // clausula pela metade, e a cidade da sede e o que a lei ja presumiria.
    '{foro}': texto(p.foro_comarca) || texto(p.cidade),
    '{vigencia_meses}': texto(p.vigencia_meses),
    '{multa_rescisoria}': texto(p.multa_rescisoria_percent),
    '{aviso_previo_dias}': texto(p.aviso_previo_dias),
    '{dia_vencimento}': texto(p.dia_vencimento_padrao),
    '{garantia_dias}': texto(p.garantia_instalacao_dias),
  }
}
