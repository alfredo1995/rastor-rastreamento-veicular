/**
 * O QUE O CADASTRO DE EMPRESA ACEITA — UM LUGAR SO.
 *
 * Este arquivo existe porque o mesmo campo vivia em TRES copias: este schema,
 * a interface `CreateTenantInput` do service, e o bloco `tenantData` que grava.
 * Bastava esquecer uma para o campo ser aceito e nao gravado, ou digitado e
 * descartado — e foi o que aconteceu duas vezes: `bairro`/`cep` primeiro,
 * `site`/`dns_rastor` depois, achados em 03/09/2026 pelo dono cadastrando a
 * primeira empresa pela tela.
 *
 * Agora o tipo do service SAI daqui (`z.infer`), entao restam duas copias e o
 * compilador acusa a divergencia. A terceira (o `tenantData`) e coberta por
 * `tenants.campos.test.ts`, que le o codigo do `create`.
 *
 * Fica separado do controller para o service poder importar sem ciclo: o
 * controller ja importa o service.
 */
import { z } from 'zod'
import { campoDeSenha } from '../../core/senha.js'

export const createSchema = z.object({
  empresa_nome: z.string().min(1).max(255),
  nome_fantasia: z.string().max(255).optional().nullable(),
  cnpj: z.string().min(1).max(20),
  email: z.string().email().max(255),
  telefone: z.string().max(20).optional().nullable(),
  endereco: z.string().max(255).optional().nullable(),
  // `numero` e `complemento` sao o TERCEIRO caso do mesmo defeito, e o mais
  // caro: as colunas existem desde 21/08/2026 e faltavam na tela, no schema, no
  // `tenantData` e em `UPDATABLE_FIELDS` ao mesmo tempo — entao a guarda, que
  // compara criacao com edicao, ficava verde sobre os dois lados errados.
  // Logradouro sem numero nao identifica imovel nenhum, e e esse endereco que
  // sai no preambulo do contrato assinado e no prestador da nota fiscal.
  // Achado em 12/09/2026 pelo dono, cadastrando empresa pela tela.
  numero: z.string().max(20).optional().nullable(),
  complemento: z.string().max(100).optional().nullable(),
  // bairro e cep existem no banco e na edicao, e faltavam AQUI: quem cadastrava
  // a empresa preenchendo os dois via API os perdia em silencio, com resposta
  // 200, e so descobria abrindo o cadastro depois.
  bairro: z.string().max(255).optional().nullable(),
  cep: z.string().max(10).optional().nullable(),
  cidade: z.string().max(100).optional().nullable(),
  estado: z.string().max(2).optional().nullable(),
  // `site` e `dns_rastor` sao o MESMO defeito de `bairro` e `cep` acima, e o
  // comentario deles ja estava aqui: a tela de Nova Empresa pede os dois, o
  // banco tem as colunas, a EDICAO grava — e a criacao os descartava em
  // silencio, porque `z.object` remove chave que nao esta no schema. Resposta
  // 200, campo vazio, e ninguem sabe por que. Achado em 03/09/2026 pelo dono,
  // ao cadastrar a primeira empresa pela tela.
  site: z.string().max(255).optional().nullable(),
  dns_rastor: z.string().max(255).optional().nullable(),
  plano: z.string().max(50).optional().nullable(),
  platform_plan_id: z.coerce.number().int().positive().optional().nullable(),
  modo_operacao: z.enum(['manual', 'api']).optional().nullable(),
  api_plataforma: z.string().optional().nullable(),
  api_url: z.string().optional().nullable(),
  api_porta: z.string().optional().nullable(),
  api_email: z.string().optional().nullable(),
  api_senha: z.string().optional().nullable(),
  api_token: z.string().optional().nullable(),
  api_verify_tls: z.coerce.number().int().min(0).max(1).optional().nullable(),
  admin_nome: z.string().min(1).max(255),
  admin_email: z.string().email().max(255),
  admin_senha: campoDeSenha(),
})
