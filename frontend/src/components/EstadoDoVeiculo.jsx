import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'

/**
 * "Onde está este carro, a ignição está ligada, e ele está bloqueado?" — lido
 * AO VIVO na plataforma, para UM veículo.
 *
 * ─── Por que ao vivo, se o mapa já mostra a frota ─────────────────────
 *
 * O mapa lê `last_positions`, alimentada pelo job `sync-posicoes`. Para ver a
 * frota de relance isso é o certo — ninguém consulta 400 aparelhos ao vivo
 * para desenhar um mapa. Mas quando alguém abre UM veículo é porque tem uma
 * pergunta ("o cliente ligou dizendo que o carro não aparece"), e aí a tabela
 * é a fonte errada: ela responde a verdade da última rodada do job, e a
 * empresa pode ter o job desligado — respondendo a verdade de ontem com cara
 * de agora.
 *
 * Além disso `last_positions` não guarda bloqueio nenhum: o corte de motor
 * nunca foi gravado, e a suspensão da régua mora no cadastro do dispositivo na
 * plataforma.
 *
 * ─── Os DOIS bloqueios, separados de propósito ────────────────────────
 *
 * MOTOR corta a alimentação e para o carro. RASTREAMENTO é a ação `bloquear`
 * da régua de cobrança: corta o serviço de quem não pagou e não para nada.
 * Um rótulo único faria alguém mandar guincho para um veículo que está
 * rodando — ou garantir ao cliente que o carro está livre com o motor cortado.
 *
 * A mesma regra de rótulos e cores está em `OrdemDeServicoCampo.jsx` (tela do
 * técnico) e em `mobile/src/lib/transmissao.ts` (a versão com teste). Mudou
 * aqui, mude nos três.
 */
export default function EstadoDoVeiculo({ veiculo, onFechar }) {
  const [estado, setEstado] = useState(null)
  const [erro, setErro] = useState(null)
  const [carregando, setCarregando] = useState(true)

  const consultar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      const { data } = await api.get(`/vehicles/${veiculo.id}/estado`)
      setEstado(data?.data ?? null)
    } catch (e) {
      // A rota responde 200 mesmo com o aparelho calado ou a plataforma fora
      // do ar — esses são RESULTADOS. Cair aqui é rede ou sessão, e dizer
      // "não transmite" neste ponto inventaria uma medição que não houve.
      setErro(e.response?.data?.message
        ?? 'Não foi possível consultar agora. Isto não diz nada sobre o rastreador.')
    } finally { setCarregando(false) }
  }, [veiculo.id])

  useEffect(() => { consultar() }, [consultar])

  const naoInformado = { valor: 'Não informado', cor: 'var(--color-text-tertiary)', atencao: false }
  const linhas = estado ? [
    estado.ignicao === 1 ? { rotulo: 'Ignição', valor: 'Ligada', cor: '#34C759', atencao: false }
      : estado.ignicao === 0 ? { rotulo: 'Ignição', valor: 'Desligada', cor: 'var(--color-text-secondary)', atencao: false }
      : { rotulo: 'Ignição', ...naoInformado },
    estado.bloqueio_motor === true ? { rotulo: 'Motor', valor: 'BLOQUEADO', cor: '#FF9500', atencao: true }
      : estado.bloqueio_motor === false ? { rotulo: 'Motor', valor: 'Liberado', cor: 'var(--color-text-secondary)', atencao: false }
      : { rotulo: 'Motor', ...naoInformado },
    estado.suspensao_rastreamento?.suspenso === true ? { rotulo: 'Rastreamento', valor: 'SUSPENSO', cor: '#FF9500', atencao: true }
      : estado.suspensao_rastreamento?.suspenso === false ? { rotulo: 'Rastreamento', valor: 'Ativo', cor: 'var(--color-text-secondary)', atencao: false }
      : { rotulo: 'Rastreamento', ...naoInformado },
  ] : []

  const loc = estado?.localizacao
  const consultou = !!estado?.id_na_plataforma

  return (
    <div className="ios-modal-overlay" onClick={onFechar}>
      <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
        <div className="ios-modal-header">
          <button className="ios-btn ios-btn-plain" onClick={onFechar}>Fechar</button>
          <h2>{veiculo.placa || 'Veículo'}</h2>
          <span />
        </div>

        <div className="ios-modal-body">
          {carregando && (
            <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
              Consultando a plataforma...
            </div>
          )}

          {!carregando && erro && (
            <div style={{
              padding: '10px 12px', borderRadius: 10, fontSize: 13, lineHeight: 1.5,
              border: '1px solid var(--color-orange)', background: 'rgba(255,149,0,0.08)',
            }}>{erro}</div>
          )}

          {!carregando && estado && (
            <>
              <div style={{ fontSize: 14, lineHeight: 1.5, marginBottom: 14 }}>
                {estado.mensagem}
              </div>

              {consultou && (
                <div style={{
                  padding: '10px 12px', borderRadius: 10,
                  border: '1px solid var(--color-separator)',
                }}>
                  {linhas.map((l) => (
                    <div key={l.rotulo} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      gap: 12, padding: '4px 0',
                    }}>
                      <span style={{
                        fontSize: 11, fontWeight: 700, letterSpacing: 0.4,
                        textTransform: 'uppercase', color: 'var(--color-text-secondary)',
                      }}>{l.rotulo}</span>
                      <span style={{ fontSize: 14, fontWeight: l.atencao ? 700 : 600, color: l.cor }}>
                        {l.valor}
                      </span>
                    </div>
                  ))}

                  {loc && (
                    <div style={{
                      marginTop: 10, paddingTop: 10,
                      borderTop: '1px dashed var(--color-separator)',
                    }}>
                      <div style={{
                        fontSize: 11, fontWeight: 700, letterSpacing: 0.4,
                        textTransform: 'uppercase', color: 'var(--color-text-secondary)',
                      }}>Localização</div>
                      {loc.endereco && <div style={{ fontSize: 14, marginTop: 3 }}>{loc.endereco}</div>}
                      <div style={{ fontSize: 12, marginTop: 3, color: 'var(--color-text-secondary)' }}>
                        {loc.latitude.toFixed(5).replace('.', ',')}, {loc.longitude.toFixed(5).replace('.', ',')}
                        {loc.precisao_m != null && ` · ±${loc.precisao_m} m`}
                        {loc.velocidade_kmh != null && ` · ${loc.velocidade_kmh} km/h`}
                      </div>
                      {/* PONTO decimal na URL: a vírgula acima é formatação de
                          tela, e no link quebraria o mapa. */}
                      <a href={`https://maps.google.com/?q=${loc.latitude},${loc.longitude}`}
                        target="_blank" rel="noreferrer"
                        className="ios-btn ios-btn-secondary"
                        style={{ display: 'inline-block', marginTop: 10, padding: '6px 12px', fontSize: 13 }}>
                        Abrir no mapa
                      </a>
                    </div>
                  )}
                </div>
              )}

              {estado.idade && (
                <div style={{ fontSize: 12, marginTop: 10, color: 'var(--color-text-tertiary)' }}>
                  Posição de {estado.idade}. Medido agora, direto na plataforma.
                </div>
              )}
            </>
          )}

          <button className="ios-btn ios-btn-primary" onClick={consultar} disabled={carregando}
            style={{ width: '100%', padding: 12, fontSize: 15, marginTop: 16 }}>
            {carregando ? 'Consultando...' : 'Consultar de novo'}
          </button>
        </div>
      </div>
    </div>
  )
}
