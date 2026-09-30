/**
 * Disparo em massa — por WhatsApp, SMS e/ou e-mail.
 *
 * Desde 26/09/2026 escolhe-se o CANAL (um ou varios). A regra de cada um esta
 * em backend-node/src/modules/whatsapp/comunicacao.massa.ts: WhatsApp vai
 * para a fila; SMS e e-mail saem um a um, em segundo plano.
 *
 * A fila (`whatsapp_queue`) e o worker que a entrega existem há meses; o que
 * não existia era como colocar mensagem lá sem ser por régua de cobrança ou
 * NPS. O sistema antigo tinha isso (`massa.php`) e nós não.
 *
 * ─── A tela é a prévia ────────────────────────────────────────────────
 *
 * Manda para a base inteira e não tem desfazer. Por isso o botão que confirma
 * só aparece DEPOIS de a prévia ter sido pedida, e ele mostra o número: não é
 * "Disparar", é "Enfileirar para 87". O sistema de origem tinha uma caixinha
 * "Autorizo o Disparo", que é assinatura em branco — marca-se sem saber o
 * tamanho do que se está autorizando.
 */
import { useState } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'
import { Toast } from '../utils/ui'

const CANAIS = [
  { valor: 'whatsapp', rotulo: 'WhatsApp' },
  { valor: 'sms', rotulo: 'SMS' },
  { valor: 'email', rotulo: 'E-mail' },
]
const NOME_DO_CANAL = Object.fromEntries(CANAIS.map((c) => [c.valor, c.rotulo]))

/** Cor e ícone de cada canal — a mesma identidade nos cartões de prévia. */
const INFO_CANAL = {
  whatsapp: { cor: '#25D366', icone: '💬' },
  sms:      { cor: '#007AFF', icone: '📱' },
  email:    { cor: '#FF9500', icone: '✉️' },
}

const PUBLICOS = [
  { valor: 'ativos', rotulo: 'Clientes ativos' },
  { valor: 'inadimplentes', rotulo: 'Clientes inadimplentes' },
  { valor: 'com_fatura_vencida', rotulo: 'Com fatura vencida' },
  { valor: 'todos', rotulo: 'Todos os clientes' },
]

export default function WhatsAppMassa() {
  const [mensagem, setMensagem] = useState('')
  const [publico, setPublico] = useState('ativos')
  const [canais, setCanais] = useState(['whatsapp'])
  const [assunto, setAssunto] = useState('')
  const [previa, setPrevia] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [toast, setToast] = useState('')

  function avisar(m) { setToast(m); setTimeout(() => setToast(''), 4000) }

  async function chamar(confirmar) {
    setOcupado(true)
    try {
      const { data } = await api.post('/whatsapp/massa', { mensagem, publico, canais, assunto, confirmar })
      setPrevia(data.data)
      avisar(data.message)
      if (confirmar) { setMensagem(''); setAssunto('') }
    } catch (e) {
      avisar(e.response?.data?.message ?? 'Não foi possível processar.')
      if (confirmar) setPrevia(null)
    } finally { setOcupado(false) }
  }

  // Trocar o texto ou o público invalida a prévia. Sem isso, alguém pede a
  // prévia para "ativos", muda para "todos" e confirma o número antigo.
  function mudar(setter) {
    return (v) => { setPrevia(null); setter(v) }
  }

  function alternarCanal(valor) {
    setPrevia(null)
    setCanais((atual) => atual.includes(valor) ? atual.filter((c) => c !== valor) : [...atual, valor])
  }

  const comEmail = canais.includes('email')
  const totalPrevisto = previa?.canais?.reduce((n, c) => n + c.destinatarios, 0) ?? 0
  // SMS e e-mail sem configuracao bloqueiam: sairiam na hora e falhariam todos.
  // WhatsApp nao: a mensagem espera na fila ate a configuracao existir.
  const semConfig = previa?.canais?.filter((c) => !c.configurado && c.canal !== 'whatsapp').map((c) => NOME_DO_CANAL[c.canal]) ?? []
  const podeConfirmar = previa && !previa.confirmado && totalPrevisto > 0 && semConfig.length === 0
  const podePrever = canais.length > 0 && mensagem.trim().length >= 5 && (!comEmail || assunto.trim().length >= 3)

  return (
    <div>
      <PageHeader
        title="Disparo em massa"
        icon="DM"
        color="green"
        subtitle="Uma mensagem para um público, pelos canais que você escolher."
      />

      <section className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15 }}>✉️ Nova mensagem</h3>
        <label className="ios-input-label" style={{ display: 'block', marginBottom: 6 }}>Canais</label>
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginBottom: 16 }}>
          {CANAIS.map((c) => (
            <label key={c.valor} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, cursor: 'pointer' }}>
              <input type="checkbox" checked={canais.includes(c.valor)} onChange={() => alternarCanal(c.valor)} />
              <span>{INFO_CANAL[c.valor]?.icone}</span> {c.rotulo}
            </label>
          ))}
        </div>

        <label className="ios-input-label" style={{ display: 'block', marginBottom: 4 }}>Público</label>
        <select className="ios-input" value={publico} style={{ maxWidth: 320 }}
          onChange={(e) => mudar(setPublico)(e.target.value)}>
          {PUBLICOS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
        </select>

        {comEmail && (
          <>
            <label className="ios-input-label" style={{ display: 'block', margin: '16px 0 4px' }}>Assunto do e-mail</label>
            <input className="ios-input" value={assunto} maxLength={200}
              placeholder="Ex.: Aviso importante, {cliente_nome}"
              onChange={(e) => mudar(setAssunto)(e.target.value)} />
          </>
        )}

        <label className="ios-input-label" style={{ display: 'block', margin: '16px 0 4px' }}>Mensagem</label>
        <textarea className="ios-input" rows={5} value={mensagem}
          placeholder="Olá {cliente_nome}, ..."
          onChange={(e) => mudar(setMensagem)(e.target.value)} />
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '6px 0 0' }}>
          <code>{'{cliente_nome}'}</code> é trocado pelo nome de cada destinatário.
        </p>

        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <button className="ios-btn ios-btn-secondary" disabled={ocupado || !podePrever}
            onClick={() => chamar(false)}>
            {ocupado ? 'Calculando...' : 'Ver prévia'}
          </button>
          {podeConfirmar && (
            <button className="ios-btn ios-btn-primary" disabled={ocupado}
              onClick={() => chamar(true)}>
              Enviar para {totalPrevisto}
            </button>
          )}
          {previa && !previa.confirmado && semConfig.length > 0 && (
            <span style={{ fontSize: 13, color: 'var(--color-orange)', alignSelf: 'center' }}>
              Sem configuração: {semConfig.join(', ')}. Desmarque ou configure em Integrações.
            </span>
          )}
        </div>
      </section>

      {previa?.canais?.map((c) => (
        <section key={c.canal} className="ios-card" style={{
          padding: 20, marginBottom: 16, paddingLeft: 22,
          borderLeft: `4px solid ${INFO_CANAL[c.canal]?.cor ?? '#8E8E93'}`,
        }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 17, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span>{INFO_CANAL[c.canal]?.icone}</span> {NOME_DO_CANAL[c.canal]}
            {!c.configurado && (
              <span style={{ padding: '2px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3, color: 'var(--color-orange)', background: 'rgba(255,149,0,0.14)' }}>
                {c.canal === 'whatsapp' ? 'fica na fila' : 'não configurado'}
              </span>
            )}
          </h2>
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12, marginBottom: 16,
          }}>
            <Numero rotulo={previa.confirmado ? 'Enviadas' : 'Vão receber'}
              valor={previa.confirmado ? c.enviados : c.destinatarios}
              cor={previa.confirmado ? 'var(--color-green)' : 'var(--color-blue)'} />
            <Numero rotulo="Ficam de fora" valor={c.descartados}
              cor={c.descartados ? 'var(--color-orange)' : undefined} />
          </div>

          {previa.confirmado && (
            <p style={{ fontSize: 14, margin: '0 0 16px' }}>
              {c.canal === 'whatsapp'
                ? <>Na fila. A entrega é feita pelo worker <strong>Fila de WhatsApp</strong>, a cada 30s — acompanhe em <strong>Comunicação › WhatsApp</strong>.</>
                : c.canal === 'sms'
                  ? <>Saindo um a um, em segundo plano — acompanhe em <strong>Comunicação › SMS</strong>.</>
                  : <>Saindo um a um, em segundo plano, pelo servidor de e-mail da empresa.</>}
            </p>
          )}

          {c.amostra?.length > 0 && (
            <>
              <h3 style={{
                margin: '0 0 8px', fontSize: 12, fontWeight: 700, letterSpacing: '.06em',
                textTransform: 'uppercase', color: 'var(--color-text-secondary)',
              }}>📨 Como vai chegar</h3>
              {c.amostra.map((a, i) => (
                <div key={i} style={{
                  padding: '8px 0', borderTop: i ? '1px solid var(--color-separator)' : 'none',
                }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{a.nome} · {a.destino}</div>
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{a.texto}</div>
                </div>
              ))}
            </>
          )}

          {c.motivos_de_descarte?.length > 0 && (
            <>
              <h3 style={{
                margin: '20px 0 8px', fontSize: 12, fontWeight: 700, letterSpacing: '.06em',
                textTransform: 'uppercase', color: 'var(--color-text-secondary)',
              }}>🚫 Quem fica de fora, e por quê</h3>
              {/* Mostrado, e não escondido: "87 enviados" sem dizer que 23
                  ficaram para trás é o número que engana. */}
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, display: 'grid', gap: 3 }}>
                {c.motivos_de_descarte.map((d, i) => (
                  <li key={i}>{d.nome} — {d.motivo}</li>
                ))}
              </ul>
              {c.descartados > c.motivos_de_descarte.length && (
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 6 }}>
                  … e mais {c.descartados - c.motivos_de_descarte.length}.
                </p>
              )}
            </>
          )}
        </section>
      ))}

      {toast && <Toast message={toast} />}
    </div>
  )
}

function Numero({ rotulo, valor, cor }) {
  return (
    <div>
      <div style={{
        fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase',
        color: 'var(--color-text-secondary)',
      }}>{rotulo}</div>
      <div style={{ fontSize: 30, fontWeight: 700, color: cor ?? 'var(--color-text-primary)' }}>
        {valor}
      </div>
    </div>
  )
}
