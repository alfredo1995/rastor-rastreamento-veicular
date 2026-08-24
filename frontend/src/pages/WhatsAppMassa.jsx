/**
 * Disparo de WhatsApp em massa.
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

const PUBLICOS = [
  { valor: 'ativos', rotulo: 'Clientes ativos' },
  { valor: 'inadimplentes', rotulo: 'Clientes inadimplentes' },
  { valor: 'com_fatura_vencida', rotulo: 'Com fatura vencida' },
  { valor: 'todos', rotulo: 'Todos os clientes' },
]

export default function WhatsAppMassa() {
  const [mensagem, setMensagem] = useState('')
  const [publico, setPublico] = useState('ativos')
  const [previa, setPrevia] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [toast, setToast] = useState('')

  function avisar(m) { setToast(m); setTimeout(() => setToast(''), 4000) }

  async function chamar(confirmar) {
    setOcupado(true)
    try {
      const { data } = await api.post('/whatsapp/massa', { mensagem, publico, confirmar })
      setPrevia(data.data)
      avisar(data.message)
      if (confirmar) setMensagem('')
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

  const podeConfirmar = previa && !previa.confirmado && previa.destinatarios > 0

  return (
    <div>
      <PageHeader
        title="Disparo em massa"
        icon="DM"
        color="green"
        subtitle="Uma mensagem para um público. Passa pela fila, não sai daqui."
      />

      <section className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
        <label className="ios-input-label" style={{ display: 'block', marginBottom: 4 }}>Público</label>
        <select className="ios-input" value={publico} style={{ maxWidth: 320 }}
          onChange={(e) => mudar(setPublico)(e.target.value)}>
          {PUBLICOS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
        </select>

        <label className="ios-input-label" style={{ display: 'block', margin: '16px 0 4px' }}>Mensagem</label>
        <textarea className="ios-input" rows={5} value={mensagem}
          placeholder="Olá {cliente_nome}, ..."
          onChange={(e) => mudar(setMensagem)(e.target.value)} />
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '6px 0 0' }}>
          <code>{'{cliente_nome}'}</code> é trocado pelo nome de cada destinatário.
        </p>

        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <button className="ios-btn ios-btn-secondary" disabled={ocupado || mensagem.trim().length < 5}
            onClick={() => chamar(false)}>
            {ocupado ? 'Calculando...' : 'Ver prévia'}
          </button>
          {podeConfirmar && (
            <button className="ios-btn ios-btn-primary" disabled={ocupado}
              onClick={() => chamar(true)}>
              Enfileirar para {previa.destinatarios}
            </button>
          )}
        </div>
      </section>

      {previa && (
        <section className="ios-card" style={{ padding: 20 }}>
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12, marginBottom: 16,
          }}>
            <Numero rotulo={previa.confirmado ? 'Enfileiradas' : 'Vão receber'}
              valor={previa.confirmado ? previa.enfileiradas : previa.destinatarios}
              cor={previa.confirmado ? 'var(--color-green)' : 'var(--color-blue)'} />
            <Numero rotulo="Ficam de fora" valor={previa.descartados}
              cor={previa.descartados ? 'var(--color-orange)' : undefined} />
          </div>

          {previa.confirmado && (
            <p style={{ fontSize: 14, margin: '0 0 16px' }}>
              As mensagens estão na fila. A entrega é feita pelo worker
              <strong> Fila de WhatsApp</strong>, que roda a cada 30s — acompanhe em
              <strong> Comunicação › WhatsApp</strong>.
            </p>
          )}

          {previa.amostra?.length > 0 && (
            <>
              <h3 style={{
                margin: '0 0 8px', fontSize: 12, fontWeight: 700, letterSpacing: '.06em',
                textTransform: 'uppercase', color: 'var(--color-text-secondary)',
              }}>Como vai chegar</h3>
              {previa.amostra.map((a, i) => (
                <div key={i} style={{
                  padding: '8px 0', borderTop: i ? '1px solid var(--color-separator)' : 'none',
                }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{a.nome} · {a.numero}</div>
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{a.texto}</div>
                </div>
              ))}
            </>
          )}

          {previa.motivos_de_descarte?.length > 0 && (
            <>
              <h3 style={{
                margin: '20px 0 8px', fontSize: 12, fontWeight: 700, letterSpacing: '.06em',
                textTransform: 'uppercase', color: 'var(--color-text-secondary)',
              }}>Quem fica de fora, e por quê</h3>
              {/* Mostrado, e não escondido: "87 enviados" sem dizer que 23
                  ficaram para trás é o número que engana. */}
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, display: 'grid', gap: 3 }}>
                {previa.motivos_de_descarte.map((d, i) => (
                  <li key={i}>{d.nome} — {d.motivo}</li>
                ))}
              </ul>
              {previa.descartados > previa.motivos_de_descarte.length && (
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 6 }}>
                  … e mais {previa.descartados - previa.motivos_de_descarte.length}.
                </p>
              )}
            </>
          )}
        </section>
      )}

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
