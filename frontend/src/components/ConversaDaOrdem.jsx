/**
 * A CONVERSA DA ORDEM — o técnico escreve, o escritório responde.
 *
 * ─── O defeito que originou ───────────────────────────────────────────
 *
 * Pedido do dono em 06/10/2026: "tanto na vistoria quanto na conta de técnico,
 * ambos editam a MESMA mensagem. A intenção é o técnico mandar a mensagem dele,
 * e o auditor, admin, supervisor verem a mensagem e conseguirem responder."
 *
 * O que havia era UMA caixa de texto (`observacoes`) com duas pessoas digitando
 * dentro. Não era falta de recurso: era perda de dado em silêncio — o técnico
 * escrevia "aguardando a peça", o escritório abria o mesmo campo e escrevia a
 * resposta por cima, e o recado do técnico sumia sem ninguém ficar sabendo.
 *
 * ─── Por que balão, e não lista ───────────────────────────────────────
 *
 * Porque o que se procura aqui é DE QUEM é o recado, antes do texto. O balão do
 * técnico fica à esquerda e cinza; o do escritório à direita e azul. É a mesma
 * leitura de qualquer aplicativo de mensagem, e quem usa não precisa aprender
 * nada. O lado sai do perfil de QUEM ESCREVEU (`do_tecnico`, decidido no
 * servidor) e não do perfil de quem está lendo: a mesma conversa tem de contar
 * a mesma história para o técnico e para o auditor.
 *
 * O envio é otimista no desenho e pessimista no dado: a caixa só é limpa depois
 * do 200. Recado é combinação de trabalho — perder o texto digitado porque a
 * rede caiu no meio do pátio seria o pior desfecho possível.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../services/api'

/** "06/10 14:32" — dia e hora, que é o que situa um recado. */
function quando(valor) {
  if (!valor) return ''
  const d = new Date(valor)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export default function ConversaDaOrdem({ ordemId, podeEscrever = true, altura = 300 }) {
  const [mensagens, setMensagens] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const fim = useRef(null)

  const carregar = useCallback(async () => {
    try {
      const { data } = await api.get(`/service-orders/${ordemId}/mensagens`)
      setMensagens(data.data ?? [])
      setErro(null)
    } catch (e) {
      // O erro aparece ESCRITO. Conversa que falha ao carregar e vira lista
      // vazia diz "não há recado nenhum", que é uma afirmação falsa — foi o
      // mesmo engano do NPS em 06/10/2026, quando um 502 virou tela vazia.
      setErro(e.response?.data?.message ?? 'Não foi possível carregar as mensagens.')
    } finally {
      setCarregando(false)
    }
  }, [ordemId])

  useEffect(() => { void carregar() }, [carregar])
  useEffect(() => { fim.current?.scrollIntoView({ block: 'nearest' }) }, [mensagens.length])

  async function enviar() {
    const t = texto.trim()
    if (!t || enviando) return
    setEnviando(true)
    try {
      const { data } = await api.post(`/service-orders/${ordemId}/mensagens`, { texto: t })
      setMensagens((antes) => [...antes, data.data])
      setTexto('')
      setErro(null)
    } catch (e) {
      setErro(e.response?.data?.message ?? 'Não foi possível enviar.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{
        maxHeight: altura, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8,
        background: 'var(--color-surface-secondary)', borderRadius: 12, padding: 12,
      }}>
        {carregando && (
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Carregando...</div>
        )}
        {!carregando && !mensagens.length && !erro && (
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Nenhuma mensagem ainda. O que for escrito aqui fica no histórico da ordem, com autor e hora.
          </div>
        )}
        {mensagens.map((m) => (
          <div key={m.id} style={{
            alignSelf: m.do_tecnico ? 'flex-start' : 'flex-end',
            maxWidth: '85%', minWidth: 0,
          }}>
            <div style={{
              background: m.do_tecnico ? 'var(--color-surface)' : 'var(--color-blue)',
              color: m.do_tecnico ? 'var(--color-text)' : '#FFFFFF',
              border: m.do_tecnico ? '1px solid var(--color-separator)' : 'none',
              borderRadius: 14, padding: '8px 12px', fontSize: 14, lineHeight: 1.45,
              whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
            }}>{m.texto}</div>
            <div style={{
              fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 3,
              textAlign: m.do_tecnico ? 'left' : 'right',
            }}>
              {m.autor_nome || 'sem autor'}
              {m.autor_perfil ? ` · ${m.autor_perfil}` : ''}
              {m.created_at ? ` · ${quando(m.created_at)}` : ''}
            </div>
          </div>
        ))}
        <div ref={fim} />
      </div>

      {erro && (
        <div style={{ fontSize: 13, color: 'var(--color-red)' }}>{erro}</div>
      )}

      {podeEscrever && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <textarea
            rows={2}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escreva uma mensagem..."
            style={{
              flex: 1, resize: 'vertical', borderRadius: 10, padding: '8px 10px',
              border: '1px solid var(--color-separator)', background: 'var(--color-surface)',
              color: 'var(--color-text)', fontFamily: 'inherit',
              // 16px é o mínimo para o iOS não dar zoom automático ao focar o
              // campo — e este é o campo que o técnico usa no celular.
              fontSize: 16,
            }}
          />
          <button className="ios-btn ios-btn-primary" type="button"
            onClick={() => void enviar()} disabled={enviando || !texto.trim()}>
            {enviando ? '...' : 'Enviar'}
          </button>
        </div>
      )}
    </div>
  )
}
