/**
 * GEOCERCAS.
 *
 * ─── O que faltava ────────────────────────────────────────────────────
 * A tela era um `CrudPage readOnly` e mais nada: listava as cercas que a
 * sincronização traz da plataforma. Duas rotas existiam e nenhuma tela as
 * chamava — achadas em 25/08/2026 pela guarda de contrato de rotas:
 *
 *   POST   /geofences/:id/vehicles   vincular veículo(s) à cerca
 *   DELETE /geofences/:id/vehicles   desvincular
 *
 * A cerca é da PLATAFORMA (por isso a tela não edita). **Quais veículos ela
 * cobre é do RASTOR** — a tabela `geofence_vehicles` só existe deste lado, e
 * a plataforma nunca soube dela. É a mesma divisão de `device_assignments`,
 * descrita no CLAUDE.md: a plataforma diz onde o veículo está; o RASTOR diz
 * de quem ele é e a que regra pertence.
 *
 * Sem esta tela, o vínculo era gravável por `curl` e invisível para quem opera.
 *
 * ─── A correção de 31/08/2026 ─────────────────────────────────────────
 * Esta tela AFIRMAVA, em texto, que "cerca sem veículo vinculado não dispara
 * alerta nenhum". **Medido, é falso.** Quem dispara o alerta é a plataforma,
 * que mantém os próprios vínculos aparelho→cerca; os eventos chegam prontos em
 * `tracking_events` (7 entradas e 7 saídas já registradas antes de a
 * credencial cair). `geofence_vehicles` é lido e escrito por um arquivo só — a
 * rota desta tela — e nenhuma automação o consulta.
 *
 * O efeito da frase errada: "21 cercas, 0 vinculados" virava item de vistoria
 * como se fosse proteção desligada. Agora a tela mostra também **o número da
 * plataforma**, que a sincronização já trazia em `devices.geofence_ids` e que
 * nenhuma tela mostrava. "0 aqui, 1 lá" é uma decisão que o operador toma; "0"
 * sozinho parece defeito.
 */

import { useState } from 'react'
import CrudPage from '../components/CrudPage'
import api, { carregarTodos } from '../services/api'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'tipo', label: 'Tipo' },
  { key: 'raio', label: 'Raio (m)' },
  { key: 'cor', label: 'Cor' },
  { key: 'alerta_entrada', label: 'Alerta Entrada' },
  { key: 'alerta_saida', label: 'Alerta Saída' },
  { key: 'status', label: 'Status' },
  // O número do outro lado, ao lado do daqui. Ver o cabeçalho.
  { key: 'vinculos_na_plataforma', label: 'Na plataforma' },
]

export default function Geofences() {
  const [cerca, setCerca] = useState(null)
  const [vinculados, setVinculados] = useState([])
  const [naPlataforma, setNaPlataforma] = useState([])
  const [frota, setFrota] = useState([])
  const [busca, setBusca] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  async function abrir(item) {
    setErro('')
    setBusca('')
    setCerca(item)
    setOcupado(true)
    try {
      // `GET /geofences/:id` já devolve os veículos vinculados — não há rota
      // separada para isso, e inventar uma segunda consulta daria duas
      // respostas para a mesma pergunta.
      const [detalhe, todos] = await Promise.all([
        api.get(`/geofences/${item.id}`).then((r) => r.data.data),
        carregarTodos('/vehicles').catch(() => []),
      ])
      setVinculados(detalhe.vehicles || [])
      setNaPlataforma(detalhe.plataforma || [])
      setFrota(todos || [])
    } catch (err) {
      setErro(err.response?.data?.message || 'Não foi possível abrir a cerca.')
    } finally {
      setOcupado(false)
    }
  }

  async function recarregarVinculos() {
    const r = await api.get(`/geofences/${cerca.id}`)
    setVinculados(r.data.data.vehicles || [])
    setNaPlataforma(r.data.data.plataforma || [])
  }

  async function vincular(vehicleId) {
    setOcupado(true)
    setErro('')
    try {
      await api.post(`/geofences/${cerca.id}/vehicles`, { vehicle_ids: [vehicleId] })
      await recarregarVinculos()
    } catch (err) {
      setErro(err.response?.data?.message || 'Não foi possível vincular.')
    } finally { setOcupado(false) }
  }

  async function desvincular(vehicleId) {
    setOcupado(true)
    setErro('')
    try {
      // O corpo vai em DELETE de propósito: é o que a rota valida
      // (`vehiclesSchema`). O axios exige `{ data: ... }` para mandar corpo
      // num DELETE — sem isso a requisição sai vazia e o backend devolve 422.
      await api.delete(`/geofences/${cerca.id}/vehicles`, { data: { vehicle_ids: [vehicleId] } })
      await recarregarVinculos()
    } catch (err) {
      setErro(err.response?.data?.message || 'Não foi possível desvincular.')
    } finally { setOcupado(false) }
  }

  const jaVinculado = (id) => vinculados.some((v) => Number(v.vehicle_id) === Number(id))

  const candidatos = frota
    .filter((v) => !jaVinculado(v.id))
    .filter((v) => {
      const t = busca.trim().toLowerCase()
      if (!t) return false // sem busca, não despeja a frota inteira na tela
      return (v.placa || '').toLowerCase().includes(t) || (v.modelo || '').toLowerCase().includes(t)
    })
    .slice(0, 20)

  const acoes = [
    {
      chave: 'veiculos',
      rotulo: 'V',
      titulo: 'Veículos cobertos por esta cerca',
      cor: 'var(--color-green)',
      soLeitura: true,
      aoClicar: (item) => abrir(item),
    },
  ]

  return (
    <>
      <CrudPage
        title="Geocercas"
        endpoint="/geofences"
        columns={columns}
        readOnly
        rowActions={acoes}
      />

      {cerca && (
        <div className="ios-modal-overlay">
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setCerca(null)}>X</button>
              <h2>{cerca.nome}</h2>
              <div style={{ width: 44 }} />
            </div>
            <div className="ios-modal-body">
              {erro && (
                <div style={{ color: 'var(--color-red)', fontWeight: 600, marginBottom: 12 }}>{erro}</div>
              )}

              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 12, lineHeight: 1.6 }}>
                A cerca vem da plataforma de rastreamento, e é <strong>ela</strong> que dispara o alerta
                de entrada e saída — com os vínculos dela, que aparecem abaixo. O vínculo registrado
                aqui é do RASTOR e serve ao cadastro; deixá-lo vazio não desliga alerta nenhum.
              </div>

              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
                Na plataforma ({naPlataforma.length})
              </div>
              {naPlataforma.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
                  A plataforma não associa nenhum rastreador a esta cerca.
                </div>
              ) : (
                <div style={{ marginBottom: 16 }}>
                  {naPlataforma.map((v) => (
                    <div key={v.device_id} style={{ fontSize: 13, padding: '4px 0' }}>
                      {/* Sem placa quando o rastreador está em estoque: ele não
                          está em veículo nenhum, e mostrar a placa antiga diria
                          que um carro está na cerca depois de o aparelho sair dele. */}
                      <strong>{v.placa || 'sem veículo montado'}</strong>
                      <span style={{ color: 'var(--color-text-secondary)' }}>
                        {' · IMEI '}{v.imei}{v.client_nome ? ` · ${v.client_nome}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
                Vinculados ({vinculados.length})
              </div>
              {vinculados.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
                  Nenhum veículo vinculado.
                </div>
              ) : (
                <div className="ios-list" style={{ marginBottom: 16 }}>
                  {vinculados.map((v) => (
                    <div key={v.vehicle_id} className="ios-list-item"
                      style={{ padding: '8px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <span>
                        <strong>{v.placa || `Veículo ${v.vehicle_id}`}</strong>
                        {v.client_nome && <span style={{ color: 'var(--color-text-secondary)' }}> · {v.client_nome}</span>}
                      </span>
                      <button className="ios-btn ios-btn-secondary ios-btn-sm"
                        onClick={() => desvincular(v.vehicle_id)} disabled={ocupado}>
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Adicionar veículo</div>
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Busque por placa ou modelo"
                style={{
                  width: '100%', padding: '10px 12px', borderRadius: 10,
                  border: '1px solid var(--color-separator)', fontSize: 14, boxSizing: 'border-box',
                }}
              />
              {/* A lista só aparece com busca: a frota tem centenas de placas, e
                  despejar todas aqui obrigaria a rolar até achar uma. */}
              {busca.trim() && (
                candidatos.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 10 }}>
                    Nenhum veículo disponível com esse termo.
                  </div>
                ) : (
                  <div className="ios-list" style={{ marginTop: 10 }}>
                    {candidatos.map((v) => (
                      <div key={v.id} className="ios-list-item"
                        style={{ padding: '8px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <span>
                          <strong>{v.placa || `Veículo ${v.id}`}</strong>
                          {v.modelo && <span style={{ color: 'var(--color-text-secondary)' }}> · {v.modelo}</span>}
                        </span>
                        <button className="ios-btn ios-btn-secondary ios-btn-sm"
                          onClick={() => vincular(v.id)} disabled={ocupado}>
                          Vincular
                        </button>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
