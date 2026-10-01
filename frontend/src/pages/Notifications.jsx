/**
 * NOTIFICAÇÕES — a tela que nunca funcionou.
 *
 * ─── Os quatro desencontros ───────────────────────────────────────────
 *
 * Achados em 25/08/2026, pela guarda de contrato de rotas
 * (`rotas-com-tela.test.ts`). Cada um sozinho já quebrava alguma coisa; juntos
 * faziam a tela inteira mentir, e **nenhum deles produzia erro visível**:
 *
 * | a tela lia            | o backend manda        | efeito                     |
 * |-----------------------|------------------------|----------------------------|
 * | `n.titulo`            | `assunto`              | título em branco, sempre   |
 * | `n.lida`              | `status` (`lido`)      | tudo aparecia como não lida|
 * | `data.data?.count`    | `{ unread }`           | crachá travado em zero     |
 * | `PUT /notifications/:id` | `POST /:id/read`    | o botão dava 404           |
 *
 * O `catch` de cada chamada engolia o 404, o `?.` devolvia `undefined` e a
 * interface caía no valor padrão — que é sempre plausível. É o mesmo modo de
 * falha descrito em `contrato-do-painel.test.ts`: "o painel lê um campo, a API
 * manda outro, e os dois continuam funcionando".
 *
 * ─── Por que ninguém percebeu ─────────────────────────────────────────
 * A tabela `notifications` está VAZIA em produção (conferido: 0 linhas). A
 * tela nunca teve o que mostrar, então nunca teve como parecer errada. Tela
 * que existe não prova comportamento que acontece.
 */

import { useState, useEffect } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'

/**
 * O backend guarda `status`, não um booleano.
 *
 * `pendente` e `enviado` contam como não lida — é exatamente o critério que
 * `/notifications/unread-count` usa do outro lado. Repetir o critério aqui de
 * outro jeito faria o crachá e a lista discordarem.
 */
const naoLida = (n) => n?.status !== 'lido'

export default function Notifications() {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [unread, setUnread] = useState(0)
  const [erro, setErro] = useState('')

  useEffect(() => {
    Promise.all([
      api.get('/notifications').then(r => r.data.data || []).catch(() => []),
      api.get('/notifications/unread-count').then(r => r.data.data?.unread ?? 0).catch(() => 0),
    ]).then(([notifs, count]) => {
      setNotifications(notifs)
      setUnread(count)
    }).finally(() => setLoading(false))
  }, [])

  async function markAsRead(id) {
    setErro('')
    try {
      await api.post(`/notifications/${id}/read`)
      setNotifications(prev => prev.map(n => (n.id === id ? { ...n, status: 'lido' } : n)))
      setUnread(prev => Math.max(0, prev - 1))
    } catch (err) {
      // O erro aparece. Engolir a falha foi metade do motivo de o defeito
      // anterior ter durado tanto: o botão não fazia nada e não dizia nada.
      setErro(err.response?.data?.message || 'Não foi possível marcar como lida.')
    }
  }

  return (
    <div>
      <PageHeader
        title="Notificações"
        icon="NO"
        color="orange"
        subtitle="O que o sistema avisou, do mais recente para o mais antigo."
        right={unread > 0 ? <span className="ios-badge ios-badge-red">{unread} não lida(s)</span> : null}
      />

      {erro && (
        <div className="ios-card" style={{ marginBottom: 16, borderColor: 'var(--color-red)' }}>
          <div style={{ color: 'var(--color-red)', fontWeight: 600, padding: 4 }}>{erro}</div>
        </div>
      )}

      {loading ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : notifications.length === 0 ? (
        <div className="ios-card">
          <div className="ios-empty">
            <div style={{ fontSize: 46, marginBottom: 10, lineHeight: 1 }}>🔔</div>
            <div className="ios-empty-title">Nenhuma notificação</div>
            <div className="ios-empty-text">Os avisos do sistema aparecem aqui.</div>
          </div>
        </div>
      ) : (
        <div className="ios-card">
          <div className="ios-list">
            {notifications.map(n => (
              <div key={n.id} className="ios-list-item" style={{
                padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                background: naoLida(n) ? 'rgba(0,122,255,0.04)' : 'transparent',
                // Borda azul na não-lida: a notificação nova se destaca de relance.
                borderLeft: naoLida(n) ? '3px solid var(--color-blue)' : '3px solid transparent',
              }}>
                <div>
                  <div style={{ fontWeight: naoLida(n) ? 600 : 400, fontSize: 15 }}>
                    {n.assunto || '(sem assunto)'}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>{n.mensagem}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 4 }}>
                    {n.tipo && <span className="ios-badge ios-badge-gray" style={{ marginRight: 8 }}>{n.tipo}</span>}
                    {/* O canal responde "por onde isso saiu" — a pergunta que
                        vem logo depois de "o cliente recebeu?". */}
                    {n.canal && <span className="ios-badge ios-badge-gray" style={{ marginRight: 8 }}>{n.canal}</span>}
                    {n.created_at ? new Date(n.created_at).toLocaleString('pt-BR') : ''}
                  </div>
                </div>
                {naoLida(n) && (
                  <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={() => markAsRead(n.id)}>
                    Marcar lida
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
