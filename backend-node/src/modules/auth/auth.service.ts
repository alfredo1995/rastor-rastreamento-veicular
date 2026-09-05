import bcrypt from 'bcrypt'
import { prisma } from '../../config/database.js'
import { decode, encode, refresh as refreshJwt } from '../../core/jwt.js'
import { errors } from '../../core/response.js'
import { logger } from '../../utils/logger.js'
import { igual } from '../../core/busca.js'

export interface LoginInput {
  email: string
  senha: string
  ip: string
}

export interface LoginOutput {
  access_token: string
  token_type: 'bearer'
  expires_in: number
  user: {
    id: number
    nome: string
    email: string
    telefone: string | null
    perfil: string
    tenant_id: number | null
    modo_operacao: string
    tenant_logo_url: string | null
    tenant_nome: string | null
  }
  tenant_id: number | null
}

/**
 * Normaliza o prefixo do hash bcrypt para uma variante que o npm bcrypt aceita.
 *
 * O PHP grava com `$2y$`; o bcrypt 5.1.1 do npm nao reconhece essa variante e
 * devolve false mesmo com a senha correta. `$2y$` e `$2b$` sao o mesmo
 * algoritmo — muda apenas o rotulo — entao a troca e segura e necessaria:
 * sem ela nenhum usuario criado pelo backend PHP consegue autenticar.
 */
export function normalizarHashBcrypt(hash: string): string {
  return hash.startsWith('$2y$') ? `$2b$${hash.slice(4)}` : hash
}

export async function login(input: LoginInput): Promise<LoginOutput> {
  const user = await prisma.users.findFirst({
    // `igual` e nao `input.email` direto: no PostgreSQL a comparacao de texto
    // diferencia maiusculas, entao quem digitasse "Super@rastor.com.br" para um
    // cadastro gravado em minusculas ouvia "Credenciais invalidas" e ia procurar
    // a senha. O teclado do celular capitaliza a primeira letra sozinho.
    where: { email: igual(input.email) },
    include: { tenant: { select: { status: true, modo_operacao: true, empresa_nome: true, nome_fantasia: true } } },
  })

  // Mensagem generica para nao vazar existencia do email
  if (!user) throw errors.unauthorized('Credenciais invalidas.')

  const ok = await bcrypt.compare(input.senha, normalizarHashBcrypt(user.senha))
  if (!ok) throw errors.unauthorized('Credenciais invalidas.')

  if (user.status !== 'ativo') throw errors.forbidden('Usuario inativo. Contate o administrador.')

  // `must_change_password` era gravado pelo importador de plataformas e nunca
  // lido por ninguem — na pratica, um campo decorativo. Como todo usuario
  // importado nascia com a MESMA senha (e ela estava escrita no repositorio),
  // qualquer pessoa entrava nessas contas.
  //
  // Enquanto nao existir troca de senha pelo proprio usuario, a conta fica
  // bloqueada ate um administrador definir uma senha na tela de Usuarios —
  // que e o que ja limpa a marca. Bloquear e melhor do que deixar entrar: a
  // conta importada carrega dados de cliente e de venda.
  if (user.must_change_password === 1) {
    throw errors.forbidden('Esta conta precisa de uma senha definida pelo administrador antes do primeiro acesso.')
  }

  if (user.perfil !== 'super_admin') {
    if (!user.tenant_id || user.tenant?.status !== 'ativo') {
      throw errors.forbidden('Conta da empresa suspensa.')
    }
  }

  // Atualiza last_login (sem await crítico para nao atrasar response)
  prisma.users.update({ where: { id: user.id }, data: { last_login: new Date() } }).catch((err) => {
    logger.warn({ err, userId: user.id }, 'falha ao atualizar last_login')
  })

  const idAsNumber = Number(user.id)
  const tenantIdAsNumber = user.tenant_id == null ? null : Number(user.tenant_id)

  // Logo white-label do tenant, gravado pelo Cadastro da Empresa.
  let tenantLogoUrl: string | null = null
  if (tenantIdAsNumber) {
    const t = await prisma.tenants.findUnique({
      where: { id: BigInt(tenantIdAsNumber) },
      select: { logo_url: true },
    })
    tenantLogoUrl = t?.logo_url ?? null
  }

  const token = await encode({
    sub: idAsNumber,
    tenant_id: tenantIdAsNumber,
    perfil: user.perfil,
  })

  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: 60 * 60,
    user: {
      id: idAsNumber,
      nome: user.nome,
      email: user.email,
      telefone: user.telefone,
      perfil: user.perfil,
      tenant_id: tenantIdAsNumber,
      modo_operacao: user.tenant?.modo_operacao ?? 'manual',
      tenant_logo_url: tenantLogoUrl,
      tenant_nome: user.tenant?.nome_fantasia || user.tenant?.empresa_nome || null,
    },
    tenant_id: tenantIdAsNumber,
  }
}

/**
 * Renova o token — e reconfere a CONTA antes de assinar o proximo.
 *
 * ─── O que faltava ────────────────────────────────────────────────────
 * `refreshJwt` olha a assinatura e a janela de renovacao, e mais nada: o
 * token novo nascia do CONTEUDO do antigo, sem uma consulta sequer ao banco.
 * E como cada renovacao carimba um `iat` novo, a janela recomeca — na pratica
 * a corrente nao termina enquanto o cliente for renovando.
 *
 * Duas consequencias, e a segunda e a que doi:
 *
 *   1. Usuario DESATIVADO seguia emitindo token novo. Ele nao passaria pelo
 *      `requireAuth`, que le o estado no banco — mas continuava com uma
 *      credencial viva na mao, indefinidamente.
 *
 *   2. Empresa SUSPENSA nao derrubava ninguem. `login` recusa quando o tenant
 *      nao esta ativo (e a suspensao por inadimplencia passa por ali), e o
 *      `requireAuth` NAO reconfere o tenant. Sem esta checagem, suspender uma
 *      empresa nao tirava do ar quem ja estava logado: bastava o navegador ir
 *      renovando.
 *
 * As regras aqui sao as MESMAS do login, de proposito. Duas listas de motivo
 * para recusar acesso divergem no primeiro ajuste, e a que ficar para tras e a
 * que continua deixando entrar.
 *
 * O efeito pratico: desativar a conta ou suspender a empresa passa a encerrar
 * a sessao em ate uma hora (o TTL do token), em vez de nunca.
 */
/**
 * Todas as razoes para NAO renovar, reunidas — e nas MESMAS regras do login.
 *
 * Separada de `refreshToken` como `decidir()` esta separada em
 * `dunning.reativacao`: intercalar as recusas com o ato deixa a ultima a trinta
 * linhas da primeira, e e assim que uma delas some numa edicao futura.
 *
 * Duas listas de motivo para recusar acesso divergem no primeiro ajuste, e a
 * que ficar para tras e a que continua deixando entrar — por isso o criterio
 * aqui e o mesmo de `login`, e nao um parecido.
 */
async function exigirContaRenovavel(userId: number): Promise<void> {
  const user = await prisma.users.findFirst({
    where: { id: BigInt(userId), status: 'ativo' },
    select: { perfil: true, tenant_id: true, tenant: { select: { status: true } } },
  })
  if (!user) throw errors.unauthorized('Conta inativa ou inexistente. Entre novamente.')

  if (user.perfil !== 'super_admin' && (!user.tenant_id || user.tenant?.status !== 'ativo')) {
    throw errors.forbidden('Conta da empresa suspensa.')
  }
}

export async function refreshToken(token: string): Promise<string> {
  const newToken = await refreshJwt(token)
  if (!newToken) throw errors.unauthorized('Nao foi possivel renovar o token.')

  // O token novo acabou de ser assinado por nos, entao `decode` nao falha — o
  // `?? 0` existe so para o tipo, e id invalido cai na recusa logo abaixo.
  const payload = await decode(newToken)
  const userId = Number(payload?.sub ?? 0)
  if (!Number.isInteger(userId) || userId <= 0) {
    throw errors.unauthorized('Nao foi possivel renovar o token.')
  }

  await exigirContaRenovavel(userId)
  return newToken
}
