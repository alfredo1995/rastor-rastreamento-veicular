/**
 * Suspensao do RASTREAMENTO, para a acao `bloquear` da regua de cobranca.
 *
 * ─── O que este "bloqueio" e, e o que ele nao e ───────────────────────
 *
 * Poe `disabled: true` no dispositivo da plataforma. O efeito e que o cliente
 * inadimplente PARA DE SER RASTREADO — deixa de ver o veiculo no mapa. E a
 * suspensao do servico que ele paga.
 *
 * O VEICULO CONTINUA ANDANDO. Nada aqui corta motor. Quem corta e
 * `POST /tracking/command` com `engineStop`, que e outro caminho, manual, e o
 * unico dos tres "bloqueios" do sistema com consequencia fisica. O terceiro,
 * `POST /automations/marcar-inadimplentes`, so muda um rotulo no CRM.
 *
 * Os tres ja se chamaram a mesma coisa na tela. Ver o cabecalho de
 * `automations.routes.ts`.
 *
 * Mora fora de `dunning.worker.ts` de proposito: o worker recebe o bloqueador
 * como parametro (`BloqueadorDeDispositivos`) para nao depender da plataforma
 * de rastreamento — e o que o torna testavel sem rede. Aqui fica a
 * implementacao de verdade, que fala com o Traccar/TrackMax.
 *
 * Mora fora de `dunning.routes.ts` porque agora tem dois chamadores: a rota
 * `POST /dunning/run`, que o admin dispara na tela, e o job diario do
 * agendador. Duplicar seria manter dois bloqueios que divergem no primeiro
 * ajuste.
 *
 * A trava `TRACKING_SOMENTE_LEITURA` vale aqui como em todo o resto: com ela
 * ligada o cliente Traccar recusa o PUT e o retorno vira falha — de proposito,
 * porque em base de cliente real nao se escreve sem alguem decidir.
 */

import { prisma } from '../../config/database.js'
import { TraccarClientFactory } from '../../services/tracking/traccar-client-factory.js'

/**
 * Suspende ou reativa o rastreamento dos veiculos do cliente.
 *
 * `suspender: false` existe porque a regua OFERECIA o passo "Desbloquear" na
 * tela e o worker o ignorava — caia em `NADA_A_FAZER`, sem erro e sem registro.
 * Quem configurasse a regua para reativar o cliente depois do pagamento veria
 * o passo "executado" no log e o cliente continuaria sem enxergar o proprio
 * veiculo. Suspender sem reativar e pior do que nao suspender.
 */
export async function blockClientDevices(
  tenantId: bigint,
  clientId: bigint | null,
  log: (msg: string) => void,
  suspender = true
): Promise<string> {
  if (!clientId) return suspender ? 'simulado_bloquear' : 'simulado_desbloquear'
  // Pega vehicles do cliente que tem id_traccar
  const vehicles = await prisma.vehicles.findMany({
    where: { tenant_id: tenantId, client_id: clientId, id_traccar: { not: null } },
    select: { id: true, placa: true, id_traccar: true },
  })
  if (vehicles.length === 0) {
    log('cliente sem veiculo com id_traccar')
    return suspender ? 'simulado_bloquear' : 'simulado_desbloquear'
  }
  const svc = await TraccarClientFactory.forTenant(Number(tenantId))
  if (!svc) {
    log('Traccar nao configurado')
    return 'sem_integracao_traccar'
  }
  let ok = 0
  let fail = 0
  // Recusa NOSSA, contada a parte de falha da plataforma. Sao coisas
  // diferentes: uma e o servidor do cliente dizendo nao, a outra somos nos
  // decidindo nao escrever. Somadas, viravam "Bloqueio falhou" na tela, e quem
  // lesse iria procurar defeito na integracao — que esta perfeita.
  let travado = 0
  for (const v of vehicles) {
    if (!v.id_traccar) continue
    try {
      const r = await svc.safeUpdateDeviceAttrs(String(v.id_traccar), { disabled: suspender })
      if (r.success) { ok++; log(`device ${v.id_traccar} placa ${v.placa ?? '-'} disabled=${suspender}`) }
      else if (String(r.error ?? '').includes('TRACKING_SOMENTE_LEITURA')) {
        travado++
        log(`device ${v.id_traccar} nao escrito: trava de somente leitura ligada`)
      }
      else { fail++; log(`device ${v.id_traccar} falha: ${r.error ?? r.http_code}`) }
    } catch (e: unknown) {
      fail++
      const err = e as { message?: string }
      log(`device ${v.id_traccar} excecao: ${err.message ?? '-'}`)
    }
  }
  return statusFinal({ ok, fail, travado, suspender })
}

/**
 * Traduz a contagem no status que vai para `dunning_executions` e para a tela.
 *
 * Fora da funcao principal porque ela ja estava no teto de tamanho — e porque
 * a regra e o que interessa aqui: `travado` NAO conta como falha. Somado a
 * ela, virava "Suspensao falhou" e mandava procurar defeito numa integracao
 * que esta boa; a trava e recusa nossa, deliberada.
 */
function statusFinal(
  { ok, fail, travado, suspender }: { ok: number; fail: number; travado: number; suspender: boolean }
): string {
  if (ok > 0 && fail === 0 && travado === 0) {
    return suspender ? 'rastreador_bloqueado' : 'rastreamento_reativado'
  }
  if (ok > 0) return suspender ? 'rastreador_parcial' : 'reativacao_parcial'
  if (travado > 0 && fail === 0) return 'plataforma_somente_leitura'
  return suspender ? 'rastreador_falha' : 'reativacao_falha'
}

