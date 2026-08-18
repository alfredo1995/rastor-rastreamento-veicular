import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import { removeAccents } from '../utils/formatting'

/**
 * Parear chips com rastreadores em lote.
 *
 * O chip entra no aparelho na bancada, quando chega o lote — antes de existir
 * veiculo. Fazer isso um a um pela tela de montagem custa dezenas de cliques
 * para o que e uma fileira de pares.
 *
 * A ordem da MARCACAO e o que define o par: o primeiro chip marcado vai com o
 * primeiro rastreador marcado. Por isso cada item mostra o numero da sua vez —
 * sem esse numero, duas colunas de caixas marcadas nao dizem quem vai com
 * quem, e o operador so descobriria depois de gravar.
 */

const soDigitos = (s) => String(s ?? '').replace(/\D/g, '')

function Coluna({ titulo, itens, marcados, onMarcar, busca, setBusca, render, vazio }) {
  return (
    <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <strong style={{ fontSize: 14 }}>{titulo}</strong>
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
          {marcados.length} de {itens.length}
        </span>
      </div>
      <input
        className="ios-input"
        placeholder="Filtrar..."
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        style={{ width: '100%' }}
      />
      <div style={{
        border: '1px solid var(--color-border)', borderRadius: 10,
        maxHeight: 'min(320px, 40vh)', overflowY: 'auto', background: 'var(--color-bg-elevated, transparent)',
      }}>
        {itens.length === 0 ? (
          <div style={{ padding: 16, fontSize: 13, color: 'var(--color-text-secondary)' }}>{vazio}</div>
        ) : itens.map((item) => {
          const posicao = marcados.indexOf(item.id)
          return (
            <label
              key={item.id}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
                borderBottom: '1px solid var(--color-border)', cursor: 'pointer',
              }}
            >
              <input type="checkbox" checked={posicao >= 0} onChange={() => onMarcar(item.id)} />
              <span style={{
                width: 22, height: 22, borderRadius: 11, flexShrink: 0,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 700,
                background: posicao >= 0 ? 'var(--color-blue)' : 'transparent',
                color: posicao >= 0 ? '#fff' : 'transparent',
              }}>{posicao >= 0 ? posicao + 1 : ''}</span>
              <span style={{ fontSize: 13, lineHeight: 1.35 }}>{render(item)}</span>
            </label>
          )
        })}
      </div>
    </div>
  )
}

export default function VincularChips({ aberto, onFechar, onPronto }) {
  const [carregando, setCarregando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [dados, setDados] = useState({ chips: [], rastreadores: [] })
  const [chipsMarcados, setChipsMarcados] = useState([])
  const [devicesMarcados, setDevicesMarcados] = useState([])
  const [buscaChip, setBuscaChip] = useState('')
  const [buscaDevice, setBuscaDevice] = useState('')

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const { data } = await api.get('/chips/para-vincular')
      setDados(data.data || { chips: [], rastreadores: [] })
    } catch (e) {
      setErro(e?.response?.data?.message || 'Falha ao carregar os disponiveis.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (!aberto) return
    setChipsMarcados([])
    setDevicesMarcados([])
    setBuscaChip('')
    setBuscaDevice('')
    carregar()
  }, [aberto, carregar])

  if (!aberto) return null

  const filtrar = (lista, termo, campos) => {
    const t = removeAccents(String(termo || '')).toUpperCase().trim()
    if (!t) return lista
    return lista.filter((i) => campos.some((c) => removeAccents(String(i[c] ?? '')).toUpperCase().includes(t)))
  }

  const chips = filtrar(dados.chips, buscaChip, ['iccid', 'linha', 'numero', 'operadora'])
  const rastreadores = filtrar(dados.rastreadores, buscaDevice, ['imei', 'modelo', 'fabricante'])

  function alternar(lista, setLista, id) {
    setLista(lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id])
  }

  const pares = Math.min(chipsMarcados.length, devicesMarcados.length)
  const desbalanceado = chipsMarcados.length !== devicesMarcados.length

  async function vincular() {
    setSalvando(true)
    setErro('')
    try {
      const corpo = {
        pares: chipsMarcados.slice(0, pares).map((chip_id, i) => ({
          chip_id,
          device_id: devicesMarcados[i],
        })),
      }
      const { data } = await api.post('/chips/vinculos', corpo)
      onPronto?.(data.message || `${corpo.pares.length} chip(s) vinculado(s).`)
      onFechar()
    } catch (e) {
      // A recusa do backend diz QUAL par tem problema; mostrar a mensagem dele
      // e mais util do que um "erro ao vincular" generico.
      setErro(e?.response?.data?.message || 'Falha ao vincular.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="ios-modal-overlay">
      {/* Nao fecha ao clicar fora, como os demais modais do painel: aqui isso
          apagaria uma fileira de pares ja marcada. */}
      <div
        className="ios-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 900, width: '95%',
          // O modal ja tem max-height e rolagem propria; aqui ele vira coluna
          // para o rodape com o botao nao cair abaixo da dobra junto com as
          // listas.
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}
      >
        <div className="ios-modal-header">
          <button className="ios-btn ios-btn-plain" onClick={onFechar} aria-label="Fechar">X</button>
          <h2>Vincular chips a rastreadores</h2>
          <div style={{ width: 44 }} />
        </div>

        <div className="ios-modal-body" style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 0 }}>
            Marque os chips e os rastreadores na mesma ordem: o número ao lado mostra
            com quem cada um vai. Só aparecem aqui os que ainda não têm par.
          </p>

          {erro && (
            <div style={{
              marginBottom: 12, padding: '10px 14px', borderRadius: 10, fontSize: 13,
              background: 'rgba(255,59,48,0.12)', color: 'var(--color-red)',
            }}>{erro}</div>
          )}

          {carregando ? (
            <div className="ios-loading"><div className="ios-spinner" /></div>
          ) : (
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <Coluna
                titulo="Chips sem rastreador"
                itens={chips}
                marcados={chipsMarcados}
                onMarcar={(id) => alternar(chipsMarcados, setChipsMarcados, id)}
                busca={buscaChip}
                setBusca={setBuscaChip}
                vazio="Nenhum chip livre."
                render={(c) => (
                  <>
                    <strong>{c.iccid || '(sem ICCID)'}</strong>
                    {(c.linha || c.numero) && <> · {soDigitos(c.linha || c.numero)}</>}
                    {c.operadora && <> · {c.operadora}</>}
                  </>
                )}
              />
              <Coluna
                titulo="Rastreadores sem chip"
                itens={rastreadores}
                marcados={devicesMarcados}
                onMarcar={(id) => alternar(devicesMarcados, setDevicesMarcados, id)}
                busca={buscaDevice}
                setBusca={setBuscaDevice}
                vazio="Nenhum rastreador livre."
                render={(d) => (
                  <>
                    <strong>{d.imei}</strong>
                    {d.modelo && <> · {d.modelo}</>}
                    {d.fabricante && <> · {d.fabricante}</>}
                  </>
                )}
              />
            </div>
          )}
        </div>

        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          gap: 12, flexWrap: 'wrap', padding: '14px 20px',
          borderTop: '1px solid var(--color-border)',
          flexShrink: 0, background: 'inherit',
        }}>
          <span style={{ fontSize: 13, color: desbalanceado ? 'var(--color-orange)' : 'var(--color-text-secondary)' }}>
            {desbalanceado
              ? `${chipsMarcados.length} chip(s) e ${devicesMarcados.length} rastreador(es) — marque a mesma quantidade`
              : `${pares} par(es) prontos`}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="ios-btn" onClick={onFechar} disabled={salvando}>Cancelar</button>
            <button
              className="ios-btn ios-btn-primary"
              onClick={vincular}
              disabled={salvando || pares === 0 || desbalanceado}
            >
              {salvando ? 'Vinculando...' : `Vincular ${pares} par(es)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
