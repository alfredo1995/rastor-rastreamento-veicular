/**
 * AS ORDENS DE UM PERIODO, do jeito que a agenda precisa — numa consulta so.
 *
 * ─── Por que isto existe ──────────────────────────────────────────────
 *
 * Esta consulta vivia DUAS VEZES em `agenda.routes.ts`: uma em `GET /agenda/me`
 * (o dia do tecnico logado, no celular) e outra em `GET /agenda` (o periodo que
 * o painel pede). As duas selecionavam as mesmas colunas, com os mesmos
 * comentarios copiados linha a linha, e divergiam so no `ORDER BY` e no JOIN com
 * `installers`.
 *
 * Duas copias da mesma pergunta e como uma delas fica para tras. Isso nao e
 * hipotese: em 06/10/2026 a contagem de recados (`mensagens`) entrou nas duas,
 * de mao — bastava esquecer uma para o celular do tecnico ficar com o botao da
 * conversa sem numero, sem erro nenhum e sem teste vermelho. Mesma familia da
 * memoria `guarda-entre-duas-copias-fica-verde`: comparar copia com copia
 * concorda quando as duas esquecem o mesmo campo.
 *
 * ─── O que ela devolve, e por que cada coluna esta aqui ───────────────
 *
 * O TIPO e a COR do veiculo viajam junto com a placa porque o cartao da agenda
 * DESENHA o veiculo (a forma diz o tipo, o preenchimento diz a cor cadastrada).
 * Sem as duas colunas o desenho cai no reserva e pinta carro cinza para tudo —
 * sem erro na tela, que e o jeito mais facil de um dado faltando passar
 * despercebido.
 *
 * `mensagens` e quantos recados a ordem ja tem. O botao da conversa mostra o
 * numero: botao sem numero nao diz se ha algo para ler, e abrir uma conversa
 * vazia por engano e o tipo de clique que ensina a ignorar o botao.
 *
 * A ORDEM e pelo DIA e depois pela HORA que a tela mostra. Com `data_agendada`
 * crua a lista do dia saia fora de ordem: a coluna guarda timestamp, e ordens do
 * MESMO dia tem horas diferentes dentro dela (00:00 numa, 14:00 noutra, resto da
 * epoca em que a hora morava ali). Em 06/10/2026 a agenda do dia 07 abria 17:35,
 * 11:01, 15:30 — quem monta a rota le a primeira linha como a primeira visita.
 * A ordem SEM hora fica no fim, que e onde ela pertence: o que ainda nao tem
 * relogio nao disputa comeco de dia com o que tem.
 */
import { Prisma } from '@prisma/client'
import { prisma, sql, join } from '../../config/database.js'

export interface OrdemDaAgenda {
  id: bigint
  numero_os: string | null
  tipo_servico: string | null
  installer_id: bigint | null
  installer_nome: string | null
  client_id: bigint | null
  client_nome: string | null
  client_telefone: string | null
  vehicle_placa: string | null
  vehicle_tipo_veiculo: string | null
  vehicle_cor: string | null
  endereco: string | null
  latitude: unknown
  longitude: unknown
  mensagens: bigint
  data_agendada: Date | null
  hora_agendada: string | null
  status: string
  valor: unknown
  observacoes: string | null
  descricao_problema: string | null
}

export interface Periodo {
  tenantId: bigint
  de: Date
  ate: Date
  /** `null` = todos os tecnicos; um id = a agenda daquele tecnico. */
  installerId?: bigint | null
}

export function ordensNoPeriodo(p: Periodo): Promise<OrdemDaAgenda[]> {
  const conds: Prisma.Sql[] = [
    sql`so.tenant_id = ${p.tenantId}`,
    sql`so.data_agendada BETWEEN ${p.de} AND ${p.ate}`,
  ]
  if (p.installerId != null) conds.push(sql`so.installer_id = ${p.installerId}`)

  return prisma.$queryRaw<OrdemDaAgenda[]>(sql`
    SELECT so.id, so.numero_os, so.tipo_servico,
           so.installer_id, i.nome AS installer_nome,
           so.client_id, c.nome AS client_nome, c.telefone AS client_telefone,
           v.placa AS vehicle_placa, v.tipo_veiculo AS vehicle_tipo_veiculo,
           v.cor AS vehicle_cor, so.endereco,
           -- A COORDENADA do atendimento, para o quadro da visita desenhar o
           -- endereco em vez de so escreve-lo. Ela e resolvida quando a ordem e
           -- gravada (modules/service-orders/mapa-do-atendimento.ts) e fica
           -- NULA quando o geocodificador nao reconhece o lugar ("EM FRENTE AO
           -- POSTO"): nesse caso a tela nao desenha mapa nenhum, que e melhor
           -- que um pino no lugar errado.
           so.latitude, so.longitude,
           (SELECT COUNT(*) FROM service_order_mensagens m
             WHERE m.service_order_id = so.id AND m.tenant_id = so.tenant_id) AS mensagens,
           so.data_agendada, so.hora_agendada,
           so.status, so.valor, so.observacoes, so.descricao_problema
    FROM service_orders so
    LEFT JOIN installers i ON i.id = so.installer_id AND i.tenant_id = so.tenant_id
    LEFT JOIN clients c ON c.id = so.client_id AND c.tenant_id = so.tenant_id
    LEFT JOIN vehicles v ON v.id = so.vehicle_id AND v.tenant_id = so.tenant_id
    WHERE ${join(conds, ' AND ')}
    ORDER BY DATE(so.data_agendada) ASC, (so.hora_agendada IS NULL) ASC,
             so.hora_agendada ASC, so.id ASC
  `)
}
