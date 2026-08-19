/**
 * Bloqueio de rastreador na plataforma, para a acao `bloquear` da regua.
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

// Bloqueia rastreadores via TraccarService.safeUpdateDeviceAttrs.
// Retorna o status para gravar em dunning_executions.
export async function blockClientDevices(
  tenantId: bigint,
  clientId: bigint | null,
  log: (msg: string) => void
): Promise<string> {
  if (!clientId) return 'simulado_bloquear'
  // Pega vehicles do cliente que tem id_traccar
  const vehicles = await prisma.vehicles.findMany({
    where: { tenant_id: tenantId, client_id: clientId, id_traccar: { not: null } },
    select: { id: true, placa: true, id_traccar: true },
  })
  if (vehicles.length === 0) {
    log('cliente sem veiculo com id_traccar')
    return 'simulado_bloquear'
  }
  const svc = await TraccarClientFactory.forTenant(Number(tenantId))
  if (!svc) {
    log('Traccar nao configurado')
    return 'sem_integracao_traccar'
  }
  let ok = 0
  let fail = 0
  for (const v of vehicles) {
    if (!v.id_traccar) continue
    try {
      const r = await svc.safeUpdateDeviceAttrs(String(v.id_traccar), { disabled: true })
      if (r.success) { ok++; log(`device ${v.id_traccar} placa ${v.placa ?? '-'} disabled=true`) }
      else { fail++; log(`device ${v.id_traccar} falha: ${r.error ?? r.http_code}`) }
    } catch (e: unknown) {
      fail++
      const err = e as { message?: string }
      log(`device ${v.id_traccar} excecao: ${err.message ?? '-'}`)
    }
  }
  if (ok > 0 && fail === 0) return 'rastreador_bloqueado'
  if (ok > 0 && fail > 0) return 'rastreador_parcial'
  return 'rastreador_falha'
}

