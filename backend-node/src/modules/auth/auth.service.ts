import bcrypt from 'bcrypt'
import { prisma } from '../../config/database.js'
import { encode, refresh as refreshJwt } from '../../core/jwt.js'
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

  // Logo white-label do tenant (se ja configurou em /api/settings/logo)
  let tenantLogoUrl: string | null = null
  if (tenantIdAsNumber) {
    const settings = await prisma.tenant_settings.findFirst({
      where: { tenant_id: BigInt(tenantIdAsNumber) },
      select: { empresa_logo_url: true },
    })
    tenantLogoUrl = settings?.empresa_logo_url ?? null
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

export async function refreshToken(token: string): Promise<string> {
  const newToken = await refreshJwt(token)
  if (!newToken) throw errors.unauthorized('Nao foi possivel renovar o token.')
  return newToken
}
