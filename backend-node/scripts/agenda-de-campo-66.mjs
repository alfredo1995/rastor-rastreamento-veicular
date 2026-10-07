/**
 * A AGENDA CHEIA da empresa 66 (TESTE GERAL) — oito tecnicos COM LOGIN e duas
 * semanas de visita marcada, com hora.
 *
 * ─── Por que isto existe, se a 66 ja tem 108 ordens ───────────────────
 *
 * Porque ordem de servico e AGENDA sao coisas diferentes, e a 66 tinha a
 * primeira sem ter a segunda. Medido no banco em 07/10/2026:
 *
 *   - 108 ordens com data, espalhadas em 22 dias: TRES por dia. A tela da
 *     Agenda abre um dia de cada vez, e tres cartoes num quadro de tres
 *     colunas e exatamente uma fileira — nada ali diz se o quadro quebra, se
 *     a rolagem funciona, nem o que acontece quando um tecnico tem dez visitas;
 *   - SEIS cadastros de instalador e UM login de instalador. Os outros cinco
 *     eram cadastro sem acesso: a ordem atribuida a eles e ordem que pessoa
 *     nenhuma abre no celular — e o vigia conta exatamente isso
 *     (`ordem_sem_dono_no_celular`, aviso). Semear agenda em cima deles
 *     ACENDERIA o alarme, com razao;
 *   - sem varios tecnicos no mesmo dia, a tela nunca mostra mais de um grupo,
 *     e "Otimizar Rota" / as setas da rota ficam sem o caso real: duas rotas
 *     concorrentes no mesmo dia.
 *
 * Esta leva resolve as tres: cria o LOGIN que falta para cada cadastro, soma
 * dois tecnicos novos (oito no total) e marca de 2 a 4 visitas por tecnico por
 * dia util, com horario de verdade, nos proximos dias.
 *
 * ─── O que ela NAO faz, de proposito ──────────────────────────────────
 *
 * Nao cria ordem com data no PASSADO, e nao conclui nada. Ordem antiga em
 * aberto e ordem ATRASADA — ela apareceria no painel como passivo que nunca
 * existiu —, e concluir em massa dispararia NPS e aviso ao cliente para dezenas
 * de telefones ficticios (a 66 nao tem integracao de WhatsApp: as mensagens
 * ficariam presas na fila, que e sujeira silenciosa). O passado da 66 ja esta
 * povoado por `volume-de-vistoria-66.mjs`: 50 ordens concluidas. O que faltava
 * era o FUTURO, que e do que a agenda trata.
 *
 * Nao cria fatura, nao mexe em placa e nao ativa cobranca — entao a regua nao
 * entra nesta conversa (compare com o cabecalho de `volume-de-vistoria-66.mjs`,
 * onde ela entra porque la nasce fatura vencida).
 *
 * ─── Os recados ───────────────────────────────────────────────────────
 *
 * Parte das ordens nasce com CONVERSA (`service_order_mensagens`): o tecnico
 * escreve, o escritorio responde, com dois logins diferentes de verdade. Sem
 * isso, o modal da conversa so e visto vazio, e o que se julga numa tela vazia
 * e o desenho dela — nunca o que ela faz com texto curto, texto longo, nome
 * comprido e dez mensagens seguidas (memoria `vistoria-passa-tela-sem-dado`).
 * O recado vai pela ROTA, com o token de cada pessoa: assim o `do_tecnico` da
 * resposta sai do servidor, e nao de um `INSERT` que eu escolhi.
 *
 * IDEMPOTENTE: a pergunta de cada visita e "este tecnico JA tem ordem neste
 * dia neste horario?" — e nao "existe a ordem que eu criaria agora". Duas
 * rodadas no mesmo dia nao duplicam nada; uma rodada amanha estende a agenda
 * um dia para frente, que e o que se quer de uma base viva.
 *
 * Uso, DE DENTRO do container da api. `scripts/` nao viaja na imagem (memoria
 * `scripts-entram-no-container-por-docker-cp`), e o destino e `/app/prisma/`, e
 * nao `/app/scripts/`: a pasta `scripts` NAO EXISTE no container, e o processo
 * roda sem root — `mkdir /app/scripts` responde "Permission denied" e o
 * `docker cp` falha com "Could not find the file /app/scripts". `/app/prisma`
 * existe e esta um nivel abaixo de `/app/dist`, que e de onde este arquivo
 * importa o `jwt` e o `prisma`.
 *
 *   cat backend-node/scripts/agenda-de-campo-66.mjs | ssh rastor-tec "cat > /tmp/a.mjs  *     && docker cp /tmp/a.mjs rastor-api:/app/prisma/agenda-de-campo-66.mjs"
 *   docker exec rastor-api node /app/prisma/agenda-de-campo-66.mjs --resumo
 *   docker exec rastor-api node /app/prisma/agenda-de-campo-66.mjs
 *   docker exec rastor-api node /app/prisma/agenda-de-campo-66.mjs --dias=21 --sem-recados
 */

import { encode } from '../dist/core/jwt.js'
import { prisma } from '../dist/config/database.js'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3000'
const TENANT = 66
const T = BigInt(TENANT)

/** A mesma senha das outras contas da 66 — ver `memory/senhas.md`. */
const SENHA = 'Girassol#Azul2026'

const SO_RESUMO = process.argv.includes('--resumo')
const SEM_RECADOS = process.argv.includes('--sem-recados')
const opcao = (nome, padrao) => {
  const a = process.argv.find((x) => x.startsWith(`--${nome}=`))
  return a ? Number(a.split('=')[1]) : padrao
}
/** Quantos dias a partir de HOJE a agenda cobre. */
const DIAS = opcao('dias', 14)

const conta = { criados: 0, jaExistiam: 0 }

// ─── HTTP ──────────────────────────────────────────────────────────────

let TOKEN = ''

async function chamar(metodo, caminho, corpo, token = TOKEN) {
  const r = await fetch(`${BASE}/api${caminho}`, {
    method: metodo,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  })
  const texto = await r.text()
  let json
  try { json = JSON.parse(texto) } catch { json = { raw: texto.slice(0, 300) } }
  return { status: r.status, json }
}
const post = (c, b, tk) => chamar('POST', c, b, tk)
const put = (c, b, tk) => chamar('PUT', c, b, tk)

async function garantir(rotulo, achar, criar) {
  const existente = await achar()
  if (existente) { conta.jaExistiam++; return { id: Number(existente), novo: false } }
  const r = await criar()
  if (r.status >= 300) throw new Error(`${rotulo}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`)
  const id = r.json?.data?.id ?? r.json?.id
  if (!id) throw new Error(`${rotulo}: criado sem id — ${JSON.stringify(r.json).slice(0, 200)}`)
  return { id: Number(id), novo: true }
}

// ─── Datas ─────────────────────────────────────────────────────────────
//
// O dia e congelado na carga: uma rodada que atravessa a meia-noite marcaria
// metade das visitas num dia e metade no outro.
//
// Tudo em UTC porque e assim que a agenda RECORTA o dia (`core/dates.ts`:
// `inicioDoDia`/`fimDoDia` sao limites UTC da coluna). A hora do carimbo e
// 12:00Z — meio do dia em qualquer um dos tres relogios do sistema (memoria
// `tres-relogios-vps-app-banco`), entao a visita nunca escorrega para o dia
// vizinho. A hora que o operador le e `hora_agendada`, que e texto.

const hoje = new Date()
const diaISO = (offset) => {
  const d = new Date(hoje)
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}
/** 0 = domingo. */
const diaDaSemana = (offset) => {
  const d = new Date(hoje)
  d.setUTCDate(d.getUTCDate() + offset)
  return d.getUTCDay()
}

// ─── Sorteio DETERMINISTICO ────────────────────────────────────────────
//
// Sem `Math.random`: o valor de cada linha sai do indice dela, entao duas
// rodadas produzem o mesmo dado e a idempotencia nao depende de sorte.

const escolher = (lista, i) => lista[((i % lista.length) + lista.length) % lista.length]

// ─── A EQUIPE ──────────────────────────────────────────────────────────
//
// Os seis primeiros nomes JA existem como cadastro de instalador na 66 (ids 16,
// 18, 19, 24, 25, 26). O que falta neles e o LOGIN: `installers.user_id`. Por
// isso a busca aqui e pelo NOME do cadastro — criar um setimo "Marcelo Rocha"
// ao lado do que existe deixaria a tela com dois Marcelos e a ordem no que nao
// tem acesso.
//
// Os dois ultimos sao novos, e entram para a agenda ter OITO colunas de tecnico
// no mesmo dia. Variedade de proposito: nome curto e nome longo, cidade
// diferente, uma mulher na equipe — a lista de tecnicos tambem e tela.

const EQUIPE = [
  { cadastro: 'Tecnico Teste Geral', login: 'Tecnico Teste Geral', email: 'tecnico.geral@rastor.com.br', cidade: 'LONDRINA', ddd: '43', codigo: 'TEC01', valor: 60 },
  { cadastro: 'TECNICO T ESTE 2', login: 'Tecnico Teste 2', email: 'tecnico2.geral@rastor.com.br', cidade: 'SAO PAULO', ddd: '11', codigo: 'TEC02', valor: 85 },
  { cadastro: 'TECNICO TESTE 3', login: 'Tecnico Teste 3', email: 'tecnico3.geral@rastor.com.br', cidade: 'SUZANO', ddd: '11', codigo: 'TEC03', valor: 85 },
  { cadastro: 'Marcelo Rocha', login: 'Marcelo Rocha', email: 'marcelo.rocha@rastor.com.br', cidade: 'Maringa', ddd: '44', codigo: 'TEC04', valor: 70 },
  { cadastro: 'Sandro Villela', login: 'Sandro Villela', email: 'sandro.villela@rastor.com.br', cidade: 'Londrina', ddd: '43', codigo: 'TEC05', valor: 70 },
  { cadastro: 'Everton Pires', login: 'Everton Pires', email: 'everton.pires@rastor.com.br', cidade: 'Curitiba', ddd: '41', codigo: 'TEC06', valor: 95 },
  { cadastro: 'Juliana Prado', login: 'Juliana Prado', email: 'juliana.prado@rastor.com.br', cidade: 'Cascavel', ddd: '45', codigo: 'TEC07', valor: 75 },
  { cadastro: 'Rafael Antunes de Oliveira Sobrinho', login: 'Rafael Antunes de Oliveira Sobrinho', email: 'rafael.antunes@rastor.com.br', cidade: 'Ponta Grossa', ddd: '42', codigo: 'TEC08', valor: 80 },
]

// Os horarios da visita. Espacamento de 1h30 porque e o que cabe numa
// instalacao com teste: uma grade de 30 em 30 minutos produziria agenda que
// tecnico nenhum cumpre, e dado impossivel na vistoria manda procurar defeito
// onde nao ha.
const HORARIOS = ['08:00', '09:30', '11:00', '13:30', '15:00', '16:30']

// A lista e PESADA para instalacao e manutencao porque e isso que uma empresa
// de rastreamento faz todo dia. Vistoria e suporte aparecem; retirada e
// migracao, raras.
const TIPOS = [
  'instalacao', 'manutencao', 'instalacao', 'vistoria', 'instalacao',
  'manutencao', 'suporte_tecnico', 'instalacao', 'troca_equipamento',
  'manutencao', 'instalacao', 'retirada', 'instalacao', 'migracao', 'vistoria',
]

const PROBLEMAS = {
  instalacao: [
    'Instalacao de rastreador no veiculo novo da frota.',
    'Primeira instalacao. Cliente pediu o aparelho escondido atras do painel.',
    'Instalacao com bloqueio de combustivel, conforme contrato.',
  ],
  manutencao: [
    'Equipamento parou de enviar posicao ha tres dias.',
    'Cliente relata que o bloqueio nao responde pelo aplicativo.',
    'Sinal intermitente desde a revisao na concessionaria.',
  ],
  vistoria: [
    'Vistoria anual do equipamento, exigida pela seguradora.',
    'Conferencia de IMEI e ICCID a pedido do cliente.',
  ],
  suporte_tecnico: [
    'Cliente nao consegue entrar no aplicativo e pediu atendimento no local.',
    'Treinamento do motorista no uso do botao de panico.',
  ],
  retirada: [
    'Retirada do equipamento — veiculo vendido.',
    'Fim de contrato. Retirar rastreador e devolver ao estoque.',
  ],
  troca_equipamento: [
    'Troca do rastreador 2G por 4G, programa de atualizacao da frota.',
    'Aparelho com defeito de fabrica. Substituir mantendo o mesmo plano.',
  ],
  migracao: [
    'Migracao de plataforma: aparelho do concorrente passa a reportar aqui.',
    'Migracao da frota inteira do cliente, placa por placa.',
  ],
}

// Endereco de tamanho MUITO diferente entre si, de proposito: num cartao
// estreito, o que quebra o desenho e o texto comprido, e todo endereco
// ficticio do mesmo tamanho nao quebra nada (memoria
// `cartao-estreito-revela-texto-que-vazava`).
const ENDERECOS = [
  'RUA DAS PALMEIRAS, 120',
  'AV. BRASIL, 3455 - SALA 2',
  'ROD. BR-376, KM 212 - PATIO DA TRANSPORTADORA, ENTRADA PELOS FUNDOS',
  'RUA XV, 88',
  'AV. COLOMBO, 9727 - PARQUE INDUSTRIAL, GALPAO 4, PROCURAR O ENCARREGADO DA MANUTENCAO',
  'TRAV. SAO JOAO, 15',
  'RUA PROFESSOR SAMUEL MOURA, 2210 - ZONA 7',
  'AV. DUQUE DE CAXIAS, 455 - EM FRENTE AO POSTO',
]

// ─── Guardas ───────────────────────────────────────────────────────────

/**
 * A 66 ainda e a empresa de teste?
 *
 * O NOME e conferido, e nao so o id: id de empresa e um numero, e este script
 * escreve centenas de linhas. Se a 66 for apagada e um cadastro novo reaproveitar
 * o id, a leva cairia numa empresa de verdade — e a regra do dono e nunca
 * testar com cliente real (memoria `nunca-testar-com-cliente-real`).
 */
async function conferirEmpresa() {
  const t = await prisma.tenants.findUnique({
    where: { id: T },
    select: { empresa_nome: true, modo_operacao: true, status: true },
  })
  if (!t) throw new Error(`empresa ${TENANT} nao existe neste banco`)
  if (!/TESTE GERAL/i.test(t.empresa_nome)) {
    throw new Error(`empresa ${TENANT} e "${t.empresa_nome}" — nao e a TESTE GERAL. Abortado.`)
  }
  console.log(`  empresa ${TENANT}: ${t.empresa_nome} — modo ${t.modo_operacao}, status ${t.status}`)
}

async function tokenDoAdmin() {
  const u = await prisma.users.findFirst({
    where: { tenant_id: T, perfil: 'admin', status: 'ativo' },
    orderBy: { id: 'asc' },
    select: { id: true, email: true },
  })
  if (!u) throw new Error(`empresa ${TENANT} sem admin ativo — nao ha quem crie o cadastro`)
  TOKEN = await encode({ sub: Number(u.id), tenant_id: TENANT, perfil: 'admin' })
  return u.email
}

// ─── Etapa 1: a equipe com LOGIN ───────────────────────────────────────

/**
 * Cada tecnico passa a ter as DUAS metades: o cadastro (`installers`) e o
 * acesso (`users`), ligados por `installers.user_id`.
 *
 * Sem esse vinculo a ordem fica orfa no celular: `instaladorDaSessao` devolve
 * null e o tecnico logado nao ve a ordem que e dele — o defeito de 29/09/2026
 * que virou a verificacao `ordem_sem_dono_no_celular` do vigia. As duas metades
 * certas, e o trabalho parado.
 *
 * ─── Quem cria o cadastro NAO e este script ───────────────────────────
 *
 * E `POST /users`: desde 26/09/2026 a conta de perfil instalador ja nasce
 * ligada a um cadastro (`users/cadastro-de-campo.ts`) — ele ADOTA o cadastro
 * solto de mesmo nome, e cria um novo quando nao acha. Por isso aqui so se
 * pede a conta, e depois se PROCURA o cadastro que ela ganhou.
 *
 * A primeira versao deste script nao sabia disso e criava o vinculo por conta
 * propria: o resultado, medido na rodada de 07/10/2026, foi um login dono de
 * DOIS cadastros — o antigo "TECNICO T ESTE 2" (33 ordens) e um novo "Tecnico
 * Teste 2" (zero), porque o espaco no meio do nome impediu a adocao. Com dois,
 * `escopoDoTecnico` escolhe um e as ordens do outro respondem 404 para o
 * proprio tecnico: foi assim que o recado dele na ordem dele foi recusado.
 * O backend passou a RECUSAR o vinculo duplo (installers.service.ts), e esta
 * funcao desfaz o que ja existia.
 */
async function equipe() {
  const fora = []
  for (const [i, p] of EQUIPE.entries()) {
    const telefone = `${p.ddd}9${String(84000000 + i * 13)}`

    // O LOGIN primeiro: e ele que faz nascer (ou adotar) o cadastro.
    const usuario = await garantir(`login ${p.email}`,
      async () => {
        const u = await prisma.users.findFirst({
          where: { tenant_id: T, email: p.email }, select: { id: true },
        })
        return u ? Number(u.id) : null
      },
      () => post('/users', {
        nome: p.login, email: p.email, senha: SENHA,
        telefone, perfil: 'instalador',
      }))
    if (usuario.novo) conta.criados++

    const principal = await cadastroDoTecnico(p, usuario.id, telefone)

    fora.push({
      ...p, installer_id: principal, user_id: usuario.id,
      token: await encode({ sub: usuario.id, tenant_id: TENANT, perfil: 'instalador' }),
    })
  }
  console.log(`  ${fora.length} tecnicos com cadastro E login`)
  return fora
}

/**
 * O cadastro de instalador deste tecnico — UM so, o que tem o historico.
 *
 * Candidatos: o que estiver ligado a este login, e o de mesmo nome. Ganha o que
 * tem MAIS ordens, porque e nele que mora o passado (fechamento do tecnico,
 * comissao do ponto, ordens concluidas). Copia vazia ligada ao mesmo login e
 * apagada; copia com ordens NAO e tocada — qual dos dois historicos fica e
 * decisao de quem manda na empresa, e o script avisa em vez de escolher.
 */
async function cadastroDoTecnico(p, userId, telefone) {
  let candidatos = await prisma.installers.findMany({
    where: { tenant_id: T, OR: [{ user_id: BigInt(userId) }, { nome: p.cadastro }] },
    orderBy: { id: 'asc' },
    select: { id: true, nome: true, user_id: true, status: true, codigo: true },
  })

  if (!candidatos.length) {
    // Nao deveria acontecer (a conta nasce ligada), mas um banco antigo pode
    // ter conta de instalador criada antes de 26/09/2026 e sem cadastro.
    const r = await post('/installers', {
      nome: p.cadastro, telefone, cidade: p.cidade,
      valor_instalacao: p.valor, codigo: p.codigo, user_id: userId,
    })
    if (r.status >= 300) throw new Error(`cadastro ${p.cadastro}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`)
    conta.criados++
    return Number(r.json.data.id)
  }

  const comOrdens = []
  for (const c of candidatos) {
    comOrdens.push({
      ...c,
      ordens: await prisma.service_orders.count({ where: { tenant_id: T, installer_id: c.id } }),
    })
  }
  comOrdens.sort((a, b) => (b.ordens - a.ordens) || (Number(a.id) - Number(b.id)))
  const principal = comOrdens[0]

  for (const c of comOrdens.slice(1)) {
    if (c.user_id == null || String(c.user_id) !== String(userId)) continue
    if (c.ordens > 0) {
      console.log(`  ATENCAO: o login ${p.email} e acesso de DOIS cadastros com ordens — #${Number(principal.id)} "${principal.nome}" (${principal.ordens}) e #${Number(c.id)} "${c.nome}" (${c.ordens}). Nao vou escolher: resolva na tela de Instaladores.`)
      continue
    }
    await prisma.installers.delete({ where: { id: c.id } })
    console.log(`  cadastro #${Number(c.id)} "${c.nome}" APAGADO: copia vazia do mesmo login, deixava as ordens de "${principal.nome}" invisiveis no celular`)
  }

  // O que falta no principal: o vinculo, e os campos que o cadastro criado
  // automaticamente nao tem (ele nasce so com nome e telefone).
  const ajuste = {}
  if (principal.user_id == null) ajuste.user_id = userId
  if (principal.status !== 'ativo') ajuste.status = 'ativo'
  if (!principal.codigo) ajuste.codigo = p.codigo
  if (Object.keys(ajuste).length) {
    const r = await put(`/installers/${Number(principal.id)}`, { ...ajuste, cidade: p.cidade, valor_instalacao: p.valor })
    if (r.status >= 300) throw new Error(`ajustar ${principal.nome}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 250)}`)
    console.log(`  cadastro #${Number(principal.id)} "${principal.nome}": ${Object.keys(ajuste).join(', ')} ajustado(s) para ${p.email}`)
  }
  return Number(principal.id)
}

/** O outro lado da conversa: quem responde o tecnico. */
async function escritorio() {
  const gente = await prisma.users.findMany({
    where: { tenant_id: T, status: 'ativo', perfil: { in: ['admin', 'supervisor'] } },
    orderBy: { id: 'asc' }, select: { id: true, nome: true, perfil: true },
  })
  if (!gente.length) throw new Error(`empresa ${TENANT} sem admin/supervisor para responder os recados`)
  return Promise.all(gente.map(async (u) => ({
    nome: u.nome, perfil: u.perfil,
    token: await encode({ sub: Number(u.id), tenant_id: TENANT, perfil: u.perfil }),
  })))
}

// ─── Etapa 2: a agenda ─────────────────────────────────────────────────

/**
 * Quais tecnicos trabalham no dia `d`, e quantas visitas cada um leva.
 *
 * Nem todo tecnico atende todo dia — folga, atestado e curso existem, e uma
 * agenda com os oito sempre cheios e a unica configuracao que a tela nunca
 * precisa desenhar. Sabado e meio periodo com dois tecnicos; domingo nao tem
 * visita marcada, e isso tambem e caso de tela (o quadro vazio da agenda).
 */
function escalaDoDia(d) {
  const semana = diaDaSemana(d)
  if (semana === 0) return []                       // domingo: ninguem
  if (semana === 6) {                               // sabado: dois, meio periodo
    return [d % EQUIPE.length, (d + 4) % EQUIPE.length]
      .map((t) => ({ t, visitas: 2 }))
  }
  const folga = new Set([d % EQUIPE.length, (d * 3 + 1) % EQUIPE.length])
  const escala = []
  for (let t = 0; t < EQUIPE.length; t++) {
    if (folga.has(t)) continue
    escala.push({ t, visitas: 2 + ((d + t) % 3) })  // 2 a 4 visitas
  }
  return escala
}

async function agenda(tecnicos, veiculos) {
  let criadas = 0
  let existiam = 0
  const novas = []

  for (let d = 0; d < DIAS; d++) {
    const data = diaISO(d)
    for (const { t, visitas } of escalaDoDia(d)) {
      const tec = tecnicos[t]
      for (let s = 0; s < visitas; s++) {
        const hora = escolher(HORARIOS, s + (t % 2))
        // IDEMPOTENCIA pela realidade: um tecnico nao esta em dois lugares no
        // mesmo horario. Perguntar "existe a ordem que eu criaria agora?"
        // faria uma leva nova a cada rodada (o defeito de 28/09, que duplicou
        // tres faturas).
        const jaTem = await prisma.service_orders.findFirst({
          where: {
            tenant_id: T, installer_id: BigInt(tec.installer_id), hora_agendada: hora,
            data_agendada: { gte: new Date(`${data}T00:00:00.000Z`), lte: new Date(`${data}T23:59:59.999Z`) },
          },
          select: { id: true },
        })
        if (jaTem) { existiam++; continue }

        const i = d * 31 + t * 7 + s
        const v = escolher(veiculos, i * 5 + 3)
        const tipo = escolher(TIPOS, i)
        const r = await post('/service-orders', {
          tipo_servico: tipo,
          client_id: v.client_id,
          vehicle_id: v.id,
          installer_id: tec.installer_id,
          endereco: escolher(ENDERECOS, i),
          valor: escolher([90, 110, 150, 180, 0, 120], i),
          data_agendada: `${data}T12:00:00.000Z`,
          hora_agendada: hora,
          descricao_problema: escolher(PROBLEMAS[tipo], i),
        })
        if (r.status >= 300) {
          throw new Error(`OS ${tipo} ${data} ${hora}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 250)}`)
        }
        const id = Number(r.json?.data?.id)
        criadas++
        conta.criados++
        novas.push({ id, d, t, i, hora, tipo, tecnico: tec })
      }
    }
  }

  // O STATUS. A ordem nasce `aberta` (o POST nao aceita status — concluir e
  // cancelar tem porta propria), e "aberta" para uma visita com dia e hora
  // marcados e errado: quem le a agenda precisa ver AGENDADA. Uma parte fica
  // aberta de proposito — existe ordem marcada que ainda nao foi confirmada
  // com o cliente, e a tela pinta os dois estados com cores diferentes.
  //
  // HOJE leva os dois estados que so existem no dia: o tecnico que ja esta com
  // a mao no carro (`em_andamento`) e o que travou esperando peca
  // (`aguardando_peca`).
  for (const o of novas) {
    const status = o.d === 0
      ? (o.i % 5 === 0 ? 'em_andamento' : o.i % 7 === 0 ? 'aguardando_peca' : 'agendada')
      : (o.i % 9 === 0 ? 'aberta' : 'agendada')
    if (status === 'aberta') continue
    const r = await put(`/service-orders/${o.id}`, { status })
    if (r.status >= 300) throw new Error(`status ${status} na OS ${o.id}: HTTP ${r.status}`)
  }

  console.log(`  ${criadas} visitas marcadas, ${existiam} ja existiam no horario`)
  return novas
}

// ─── Etapa 3: a conversa ───────────────────────────────────────────────

/**
 * Os recados, pelos DOIS lados e pela ROTA.
 *
 * O roteiro e sempre o mesmo: o tecnico fala primeiro (ele e quem esta no
 * local), o escritorio responde. O `do_tecnico` que separa os lados da tela sai
 * do PERFIL de quem escreveu, decidido no servidor — por isso cada mensagem vai
 * com o token de uma pessoa diferente, e nao por `INSERT`. Um seed por SQL
 * gravaria `autor_perfil` na mao e a tela pareceria certa mesmo se a rota
 * estivesse errada.
 */
const CONVERSAS = [
  [
    ['tecnico', 'Cheguei no local. O responsavel pediu 20 minutos, esta com o carro em uso.'],
    ['escritorio', 'Sem problema, avisei o cliente que voce esta no local. Se passar de meia hora me chama.'],
    ['tecnico', 'Liberaram o veiculo. Comecando a instalacao agora.'],
  ],
  [
    ['tecnico', 'O chicote original esta cortado e remendado com fita. Nao vou reaproveitar.'],
    ['escritorio', 'Pega um chicote novo no estoque do ponto e lanca como item na ordem. Vou avisar o cliente que entra material.'],
    ['tecnico', 'Chicote trocado. Testei ignicao e corte, os dois respondendo.'],
    ['escritorio', 'Otimo. Pode concluir e colher a assinatura do responsavel.'],
  ],
  [
    ['tecnico', 'Cliente nao esta no endereco e o telefone cai na caixa postal. Esperei 25 minutos.'],
    ['escritorio', 'Nao perde a manha. Volta para a proxima visita que eu remarco esta com ele.'],
  ],
  [
    ['tecnico', 'Aparelho instalado, mas o sinal fica oscilando dentro do galpao. Fora dele, firme.'],
    ['escritorio', 'E blindagem do telhado. Reposiciona a antena para o para-brisa e testa de novo.'],
    ['tecnico', 'Reposicionada. Transmitindo sem falha nos ultimos 10 minutos.'],
  ],
  [
    ['tecnico', 'A peca de reposicao nao chegou no ponto. Deixo a ordem em aguardando peca?'],
    ['escritorio', 'Deixa sim, eu cobro a transportadora. Previsao de chegada amanha no comeco da tarde.'],
    ['tecnico', 'Combinado. Avisei o cliente que volto quando a peca chegar.'],
  ],
  [
    ['tecnico', 'Vistoria feita. IMEI e ICCID do aparelho conferem com o que esta na ordem.'],
    ['escritorio', 'Perfeito, era exatamente isso que a seguradora pediu. Obrigado.'],
  ],
  [
    ['tecnico', 'O cliente quer aproveitar a visita e pediu orcamento para mais duas placas da frota.'],
    ['escritorio', 'Passo para o comercial agora. Nao prometa preco, so anota as placas.'],
    ['tecnico', 'Anotado. Sao uma Strada e uma Fiorino, as duas de 2023.'],
    ['escritorio', 'Recebido. O vendedor liga para ele hoje ainda.'],
  ],
  [
    ['tecnico', 'Terminei antes do previsto. Tem alguma ordem perto daqui para eu adiantar?'],
    ['escritorio', 'Tem uma na mesma avenida, duas quadras adiante. Vou passar para o seu dia.'],
  ],
]

async function recados(tecnicos, escritorios) {
  // A pergunta e "quais ordens da janela AINDA nao tem conversa?", e nao
  // "quais eu acabei de criar". A primeira versao perguntava a segunda coisa, e
  // na rodada seguinte — com as 187 visitas ja criadas — ela nao escrevia
  // recado nenhum e dizia que estava tudo certo. Mesmo conserto que
  // `concluirAtrasadas` recebeu em `volume-de-vistoria-66.mjs`: olhar o que a
  // empresa TEM faz a leva convergir.
  const porInstalador = new Map(tecnicos.map((t) => [String(t.installer_id), t]))
  const ordens = await prisma.service_orders.findMany({
    where: {
      tenant_id: T,
      installer_id: { in: tecnicos.map((t) => BigInt(t.installer_id)) },
      data_agendada: {
        gte: new Date(`${diaISO(0)}T00:00:00.000Z`),
        lte: new Date(`${diaISO(DIAS - 1)}T23:59:59.999Z`),
      },
    },
    orderBy: { id: 'asc' },
    select: { id: true, installer_id: true },
  })

  let escritos = 0
  let pulados = 0
  for (const o of ordens) {
    // Uma em cada tres ordens tem conversa, escolhida pelo ID (que nao muda
    // entre rodadas). Agenda em que TODA ordem tem recado nao mostra a
    // diferenca entre o botao com numero e o sem numero — e e essa diferenca
    // que diz "tem algo para ler aqui".
    const n = Number(o.id)
    if (n % 3 !== 0) continue
    // So ordem SEM conversa recebe conversa: rodar de novo nao reescreve o que
    // alguem respondeu a mao na tela.
    const quantos = await prisma.service_order_mensagens.count({
      where: { tenant_id: T, service_order_id: o.id },
    })
    if (quantos > 0) { pulados++; continue }

    const tecnico = porInstalador.get(String(o.installer_id))
    if (!tecnico) continue
    const roteiro = escolher(CONVERSAS, n)
    for (const [lado, texto] of roteiro) {
      const quem = lado === 'tecnico' ? tecnico : escolher(escritorios, n)
      const r = await post(`/service-orders/${n}/mensagens`, { texto }, quem.token)
      if (r.status >= 300) {
        throw new Error(`recado na OS ${n} por ${lado}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`)
      }
      escritos++
    }
  }
  console.log(`  ${escritos} recados escritos, ${pulados} ordens ja tinham conversa`)
}

// ─── Resumo ────────────────────────────────────────────────────────────

async function resumo() {
  const semLogin = await prisma.installers.count({ where: { tenant_id: T, user_id: null } })
  const comLogin = await prisma.installers.count({ where: { tenant_id: T, user_id: { not: null } } })
  console.log(`\n  instaladores: ${comLogin} com login, ${semLogin} SEM login`)

  const porDia = await prisma.$queryRaw`
    SELECT DATE(data_agendada) AS dia, COUNT(*) AS ordens,
           COUNT(DISTINCT installer_id) AS tecnicos,
           COUNT(hora_agendada) AS com_hora
    FROM service_orders
    WHERE tenant_id = ${T} AND data_agendada >= DATE(NOW())
    GROUP BY 1 ORDER BY 1 LIMIT 30
  `
  console.log('\n  dia          ordens  tecnicos  com hora')
  for (const l of porDia) {
    console.log(`  ${new Date(l.dia).toISOString().slice(0, 10)}   ${String(l.ordens).padStart(5)}  ${String(l.tecnicos).padStart(7)}  ${String(l.com_hora).padStart(7)}`)
  }

  const conversa = await prisma.$queryRaw`
    SELECT COUNT(DISTINCT service_order_id) AS ordens, COUNT(*) AS mensagens
    FROM service_order_mensagens WHERE tenant_id = ${T}
  `
  console.log(`\n  conversa: ${conversa[0].mensagens} mensagens em ${conversa[0].ordens} ordens`)

  const orfas = await prisma.$queryRaw`
    SELECT COUNT(*) AS n FROM service_orders so
    JOIN installers i ON i.id = so.installer_id AND i.tenant_id = so.tenant_id
    WHERE so.tenant_id = ${T} AND i.user_id IS NULL
      AND so.status NOT IN ('concluida', 'cancelada')
  `
  console.log(`  ordens abertas em instalador SEM login (o que o vigia conta): ${orfas[0].n}`)
}

// ─── Principal ─────────────────────────────────────────────────────────

async function principal() {
  console.log(`\nAGENDA DE CAMPO — empresa ${TENANT}, ${DIAS} dias a partir de ${diaISO(0)}\n`)
  await conferirEmpresa()

  if (SO_RESUMO) { await resumo(); return }

  const admin = await tokenDoAdmin()
  console.log(`  token do admin ${admin}`)

  const veiculos = (await prisma.vehicles.findMany({
    where: { tenant_id: T, client_id: { not: null } },
    orderBy: { id: 'asc' }, select: { id: true, client_id: true, placa: true },
  })).map((v) => ({ id: Number(v.id), client_id: Number(v.client_id), placa: v.placa }))
  if (veiculos.length < 10) {
    throw new Error(`empresa ${TENANT} tem ${veiculos.length} veiculo(s) com cliente — rode volume-de-vistoria-66.mjs antes`)
  }
  console.log(`  ${veiculos.length} veiculos com cliente para marcar visita`)

  console.log('\n[1/3] equipe de campo (cadastro + login)')
  const tecnicos = await equipe()

  console.log('\n[2/3] visitas marcadas')
  await agenda(tecnicos, veiculos)

  if (SEM_RECADOS) {
    console.log('\n[3/3] recados: pulado (--sem-recados)')
  } else {
    console.log('\n[3/3] recados da ordem')
    await recados(tecnicos, await escritorio())
  }

  console.log(`\n  ${conta.criados} linhas criadas, ${conta.jaExistiam} ja existiam`)
  await resumo()
  console.log(`\n  senha dos logins novos: ${SENHA}\n`)
}

principal()
  .catch((e) => { console.error(`\nFALHOU: ${e.message}\n`); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
