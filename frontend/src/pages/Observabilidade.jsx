/**
 * Duração dos workers ao longo do tempo — a área do master.
 *
 * ─── A pergunta que esta tela responde, e o vigia não ─────────────────
 *
 * O vigia é binário: está quebrado ou não. Ele não tem como dizer "a
 * sincronização está ficando mais lenta" nem "quando foi que começou", porque
 * não guarda história. Um job que levava 2 segundos e passou a levar 50 está
 * funcionando — até o dia em que passa da janela e para de rodar.
 *
 * Aqui a série sai de `job_runs`, que já grava início, fim, desfecho e erro
 * desde 21/08/2026 e que ninguém nunca leu para outra coisa além de "quando
 * foi a última rodada".
 *
 * ─── Por que a barra é a MÉDIA e o traço é o PIOR ─────────────────────
 *
 * A média mostra a tendência; o máximo mostra a travada, que é justamente o
 * que a média esconde. Uma rodada de 50 segundos no meio de 2.880 de 0,05s
 * quase não mexe na média e salta no traço.
 */
import { useEffect, useState } from 'react'
import api from '../services/api'

const JANELAS = [7, 14, 30, 90]

/**
 * Segundos legíveis.
 *
 * A rodada típica da fila do WhatsApp leva 0,05s e a do IPCA leva 2s — quatro
 * ordens de grandeza na mesma tela. Uma casa decimal fixa transformaria metade
 * dos workers em "0,0".
 */
const seg = (v) => {
  if (v == null) return '—'
  if (v >= 10) return `${v.toFixed(1)}s`
  if (v >= 1) return `${v.toFixed(2)}s`
  if (v >= 0.001) return `${(v * 1000).toFixed(0)}ms`
  return '<1ms'
}

const dataCurta = (dia) => {
  const [, m, d] = dia.split('-')
  return `${d}/${m}`
}

export default function Observabilidade() {
  const [dias, setDias] = useState(14)
  const [dados, setDados] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true

    // A busca inteira dentro da função assíncrona, e não um `setCarregando`
    // solto antes dela: chamar setState de forma síncrona no corpo do efeito
    // dispara um render em cascata, e o `react-hooks/set-state-in-effect`
    // reprova. Trocar a janela remonta o efeito, então o estado de carregando
    // é o primeiro passo do próprio pedido.
    const buscar = async () => {
      setCarregando(true)
      setErro('')
      try {
        const r = await api.get('/admin/observabilidade/workers', { params: { dias } })
        if (vivo) setDados(r.data?.data ?? null)
      } catch (e) {
        if (vivo) setErro(e.response?.data?.message || 'Não foi possível carregar a série.')
      } finally {
        if (vivo) setCarregando(false)
      }
    }

    buscar()

    // Trocar a janela antes de a anterior responder faria a resposta velha
    // sobrescrever a nova — a tela mostraria 7 dias com o botão de 90 aceso.
    return () => {
      vivo = false
    }
  }, [dias])

  return (
    <div style={{ padding: 20, maxWidth: 1100, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, flexWrap: 'wrap', marginBottom: 6 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 650 }}>Duração dos workers</h1>
        <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
          {JANELAS.map((d) => (
            <button
              key={d}
              onClick={() => setDias(d)}
              className={`ios-btn ${d === dias ? 'ios-btn-primary' : ''}`}
              style={{ padding: '4px 12px', fontSize: 13 }}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <p style={{ color: 'var(--color-text-secondary)', marginTop: 0, fontSize: 14 }}>
        O vigia diz se algo está quebrado <em>agora</em>. Esta tela diz se algo está{' '}
        <strong>piorando</strong> — e desde quando.
      </p>

      {erro && (
        <div className="ios-alert ios-alert-error" style={{ marginBottom: 16 }}>
          {erro}
        </div>
      )}

      {carregando && <div style={{ padding: 40, textAlign: 'center', color: 'var(--color-text-secondary)' }}>Carregando…</div>}

      {!carregando && dados && dados.workers.length === 0 && (
        /*
         * Série vazia num sistema recém-instalado e num sistema quebrado têm a
         * mesma cara. Sem dizer qual é, esta tela repetiria o defeito que a
         * v6.8.42 corrigiu no vigia: "não veio" e "veio vazio" produzindo o
         * mesmo resultado.
         */
        <div className="ios-card" style={{ padding: 24 }}>
          <strong>Nenhuma rodada nos últimos {dados.dias} dias.</strong>
          <p style={{ margin: '8px 0 0', color: 'var(--color-text-secondary)', fontSize: 14 }}>
            Ou o agendador não rodou nesse período, ou a instalação é recente. O agendador acorda a
            cada 30s para a fila de WhatsApp — se ele estiver de pé, alguma linha aparece em minutos.
          </p>
        </div>
      )}

      {!carregando && dados && dados.workers.length > 0 && (
        <>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', margin: '16px 0 20px', fontSize: 14 }}>
            <span>
              <strong>{dados.total_rodadas.toLocaleString('pt-BR')}</strong> rodadas
            </span>
            <span style={{ color: dados.total_falhas > 0 ? 'var(--color-red)' : undefined }}>
              <strong>{dados.total_falhas.toLocaleString('pt-BR')}</strong> falhas
            </span>
            <span>
              <strong>{dados.workers.length}</strong> workers
            </span>
          </div>

          {dados.workers.map((w) => (
            <Worker key={w.nome} w={w} />
          ))}
        </>
      )}
    </div>
  )
}

function Worker({ w }) {
  // A escala é POR WORKER, e não global: numa escala comum, tudo que não é o
  // job mais lento vira uma linha rente ao chão, e a tendência — que é o
  // ponto da tela — deixa de ser visível.
  const teto = Math.max(...w.dias.map((d) => d.pior), 0.001)

  return (
    <div className="ios-card" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <strong style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 15 }}>{w.nome}</strong>
        <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
          {w.rodadas.toLocaleString('pt-BR')} rodadas · média {seg(w.media)} · pior {seg(w.pior)}
        </span>
        {w.falhas > 0 && (
          <span style={{ fontSize: 13, color: 'var(--color-red)', fontWeight: 600 }}>
            {w.falhas} falha{w.falhas > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {w.ultimaFalha && (
        /* O texto do erro, e não só a contagem: "3 falhas" sem o motivo manda
           alguém entrar no container, que é o trabalho que job_runs evita. */
        <div
          style={{
            marginTop: 10,
            padding: '8px 10px',
            background: 'var(--color-red-bg, #fdeaea)',
            borderRadius: 6,
            fontSize: 13,
          }}
        >
          <strong>Última falha</strong> em {new Date(w.ultimaFalha.quando).toLocaleString('pt-BR')} —{' '}
          {w.ultimaFalha.erro || 'sem mensagem registrada'}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 84, marginTop: 14 }}>
        {w.dias.map((d) => {
          const alturaMedia = Math.max((d.media / teto) * 100, 2)
          const alturaPior = Math.max((d.pior / teto) * 100, 2)
          return (
            <div
              key={d.dia}
              title={`${d.dia}\n${d.rodadas} rodadas\nmédia ${seg(d.media)}\npior ${seg(d.pior)}${d.falhas ? `\n${d.falhas} falha(s)` : ''}`}
              style={{ flex: 1, minWidth: 6, position: 'relative', height: '100%', display: 'flex', alignItems: 'flex-end' }}
            >
              <div
                style={{
                  width: '100%',
                  height: `${alturaMedia}%`,
                  background: d.falhas > 0 ? 'var(--color-red)' : 'var(--color-blue, #007AFF)',
                  borderRadius: '3px 3px 0 0',
                }}
              />
              {/* O traço do pior, sobreposto: é ele que denuncia a travada. */}
              <div
                style={{
                  position: 'absolute',
                  bottom: `${alturaPior}%`,
                  left: 0,
                  right: 0,
                  height: 2,
                  background: 'var(--color-text-secondary)',
                  opacity: 0.55,
                }}
              />
            </div>
          )
        })}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 4 }}>
        <span>{dataCurta(w.dias[0].dia)}</span>
        <span style={{ opacity: 0.7 }}>▬ média · ─ pior do dia</span>
        <span>{dataCurta(w.dias[w.dias.length - 1].dia)}</span>
      </div>
    </div>
  )
}
