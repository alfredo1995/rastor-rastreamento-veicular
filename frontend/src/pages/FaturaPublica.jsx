/* eslint-disable react-hooks/set-state-in-effect --
 * MEDIR O DOM E BUSCAR DADO SAO, LITERALMENTE, PARA O QUE O EFEITO SERVE.
 *
 * A regra desencoraja `setState` sincrono em efeito por causa de render em
 * cascata. O conselho dela ("you might not need an effect") vale para estado
 * DERIVADO de props — e nao para estas duas familias, que sao efeito colateral
 * de verdade: ler o DOM depois que ele existe, e marcar "carregando" antes de
 * uma chamada de rede. Nao ha como obter nenhuma das duas durante o render.
 *
 * Desligada por arquivo, com o motivo, em vez de reescrever telas que
 * funcionam para satisfazer uma dica de desempenho. Ver 14/09/2026.
 */
/**
 * FATURA — a página que o CLIENTE FINAL abre pelo link da régua de cobrança.
 *
 * ─── O que existia antes ──────────────────────────────────────────────
 *
 * A régua mandava `{link}` na mensagem de cobrança, e `{link}` era
 * `https://painel.../portal/faturas/{id}` — uma rota que o painel **não
 * servia**. Quem clicasse em "pague sua fatura" caía na tela de login de um
 * sistema em que nunca teve conta. Ficou registrado em `SEM_TELA_AINDA`
 * (`links-publicos.test.ts`) em 25/08/2026, no mesmo dia em que a guarda que o
 * encontrou foi escrita.
 *
 * E o endereço trazia o próprio número sequencial da fatura: mesmo que a
 * página existisse, trocar um dígito abriria a cobrança de outro cliente. Por
 * isso o link passou a carregar um token — ver `invoices/token-publico.ts`.
 *
 * ─── Para quem esta página é ──────────────────────────────────────────
 *
 * Alguém que recebeu uma mensagem e quer pagar, quase sempre no celular, quase
 * sempre com o aplicativo do banco aberto ao lado. A ordem da tela segue isso:
 * primeiro QUANTO e ATÉ QUANDO, depois COMO PAGAR, e o resto no fim.
 *
 * O PIX vem antes do boleto de propósito — é o que se resolve sem sair do
 * telefone. E o QR Code aparece como imagem, não só como texto: quem está no
 * celular não vai selecionar 200 caracteres de copia-e-cola com o dedo.
 *
 * ─── Fatura já paga não é erro ────────────────────────────────────────
 *
 * A mensagem da régua fica no WhatsApp depois de a pessoa pagar. Ela clica de
 * novo, e uma tela vermelha faria parecer que o pagamento não foi reconhecido.
 * Quem já pagou vê a confirmação, com a data — e nenhum meio de pagamento na
 * tela, porque oferecer PIX a quem já pagou é convite a pagar duas vezes.
 */

import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import api from '../services/api'
import { fonteDoQrCode } from '../utils/formatting'

/** Sem sessão: o cliente não tem login, e o header vazio evita mandar token de outra aba. */
const SEM_AUTH = { headers: { Authorization: '' } }

const card = {
  background: '#fff', borderRadius: 16, padding: 28,
  boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
}

const bloco = {
  border: '1px solid #e5e5ea', borderRadius: 12, padding: 18, marginTop: 14,
}

function moeda(v) {
  return Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/**
 * `vencimento` é coluna DATE e chega como `2026-08-30` ou
 * `2026-08-30T00:00:00.000Z`. `new Date('2026-08-30')` é interpretado como
 * UTC e, no fuso de São Paulo, volta um dia — a fatura apareceria vencendo 29.
 * Por isso a data é montada a partir dos pedaços, sem passar pelo fuso.
 */
function dia(iso) {
  if (!iso) return '—'
  const [a, m, d] = String(iso).slice(0, 10).split('-')
  if (!a || !m || !d) return '—'
  return `${d}/${m}/${a}`
}

function Copiar({ texto, rotulo }) {
  const [copiado, setCopiado] = useState(false)
  if (!texto) return null
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto)
          setCopiado(true)
          setTimeout(() => setCopiado(false), 1800)
        } catch {
          // Navegador sem permissão de área de transferência (acontece em
          // webview de aplicativo de mensagem). O texto continua visível na
          // tela para seleção manual — falhar em silêncio aqui é melhor que
          // um alerta que não explica nada.
        }
      }}
      style={{
        width: '100%', padding: '13px 16px', borderRadius: 10, fontSize: 15,
        fontWeight: 600, cursor: 'pointer', marginTop: 10,
        border: 'none', background: copiado ? '#34C759' : '#007AFF', color: '#fff',
      }}
    >
      {copiado ? 'Copiado!' : rotulo}
    </button>
  )
}

export default function FaturaPublica() {
  const { token } = useParams()
  const [fatura, setFatura] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  useEffect(() => {
    setCarregando(true)
    api.get(`/portal/fatura/${token}`, SEM_AUTH)
      .then((r) => setFatura(r.data.data))
      .catch((err) => setErro(
        err.response?.data?.message || 'Não foi possível abrir esta fatura.'
      ))
      .finally(() => setCarregando(false))
  }, [token])

  const empresa = fatura?.empresa

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
      padding: 16, background: 'linear-gradient(135deg, #007AFF 0%, #5856D6 100%)',
    }}>
      <div style={{ ...card, maxWidth: 560, width: '100%', margin: '24px 0' }}>
        {carregando ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
            <div style={{ fontSize: 14, color: '#86868b' }}>Carregando a fatura...</div>
          </div>
        ) : erro ? (
          <div style={{ textAlign: 'center', padding: '24px 8px' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>⚠️</div>
            <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>{erro}</h1>
            <p style={{ color: '#86868b', fontSize: 14, margin: 0 }}>
              O link pode ter sido digitado pela metade. Se veio por mensagem, abra tocando nele.
            </p>
          </div>
        ) : (
          <>
            {/* Quem está cobrando, antes de qualquer valor. Uma cobrança sem
                remetente reconhecível é indistinguível de golpe — e golpe por
                link de boleto é comum o bastante para a pessoa desconfiar. */}
            <div style={{ textAlign: 'center', marginBottom: 6 }}>
              {empresa?.logo && (
                <img src={empresa.logo} alt="" style={{ maxHeight: 52, marginBottom: 10 }} />
              )}
              <div style={{ fontSize: 15, fontWeight: 700 }}>{empresa?.nome || 'Sua empresa'}</div>
            </div>

            {fatura.paga ? (
              <div style={{ textAlign: 'center', padding: '20px 8px' }}>
                <div style={{ fontSize: 46, lineHeight: 1, marginBottom: 10 }}>✓</div>
                <h1 style={{ fontSize: 22, margin: '0 0 6px' }}>Esta fatura já foi paga</h1>
                <p style={{ color: '#6e6e73', fontSize: 15, margin: 0 }}>
                  {moeda(fatura.valor)}
                  {fatura.data_pagamento && <> · recebida em {dia(fatura.data_pagamento)}</>}
                </p>
                <p style={{ color: '#86868b', fontSize: 13, marginTop: 16 }}>
                  Não é preciso pagar de novo. Você pode fechar esta página.
                </p>
              </div>
            ) : fatura.cancelada ? (
              <div style={{ textAlign: 'center', padding: '20px 8px' }}>
                <h1 style={{ fontSize: 21, margin: '0 0 6px' }}>Cobrança cancelada</h1>
                <p style={{ color: '#6e6e73', fontSize: 15, margin: 0 }}>
                  Esta cobrança de {moeda(fatura.valor)} não está mais em aberto.
                </p>
                {empresa?.telefone && (
                  <p style={{ color: '#86868b', fontSize: 13, marginTop: 16 }}>
                    Em caso de dúvida, fale com {empresa.nome} pelo {empresa.telefone}.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div style={{
                  textAlign: 'center', padding: '18px 0 4px',
                  borderTop: '1px solid #f0f0f2', marginTop: 14,
                }}>
                  <div style={{ fontSize: 14, color: '#6e6e73' }}>
                    Olá, {fatura.cliente_nome}. Valor a pagar:
                  </div>
                  <div style={{ fontSize: 38, fontWeight: 700, letterSpacing: -1, margin: '4px 0' }}>
                    {moeda(fatura.valor)}
                  </div>
                  <div style={{
                    fontSize: 14, fontWeight: 600,
                    color: fatura.vencida ? '#FF3B30' : '#6e6e73',
                  }}>
                    {fatura.vencida
                      ? `Venceu em ${dia(fatura.vencimento)} · ${fatura.dias_de_atraso} dia(s) em atraso`
                      : `Vence em ${dia(fatura.vencimento)}`}
                  </div>
                  {fatura.descricao && (
                    <div style={{ fontSize: 13, color: '#86868b', marginTop: 8 }}>
                      {fatura.descricao}
                      {/* "3 de 12": sem isso o cliente vê doze cobranças do
                          mesmo valor e não sabe se são repetidas. */}
                      {fatura.total_parcelas > 1 && (
                        <> · parcela {fatura.parcela} de {fatura.total_parcelas}</>
                      )}
                    </div>
                  )}
                </div>

                {fatura.pix_copia_e_cola && (
                  <div style={bloco}>
                    <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>Pagar com PIX</div>
                    <div style={{ fontSize: 13, color: '#6e6e73' }}>
                      Aponte a câmera do aplicativo do banco, ou copie o código.
                    </div>
                    {fatura.pix_imagem && (
                      <div style={{ textAlign: 'center', margin: '14px 0' }}>
                        <img
                          src={fonteDoQrCode(fatura.pix_imagem)}
                          alt="QR Code do PIX"
                          style={{ width: 200, height: 200, maxWidth: '100%' }}
                        />
                      </div>
                    )}
                    <div style={{
                      fontSize: 11, color: '#6e6e73', wordBreak: 'break-all',
                      background: '#f5f5f7', padding: 10, borderRadius: 8, marginTop: 10,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    }}>
                      {fatura.pix_copia_e_cola}
                    </div>
                    <Copiar texto={fatura.pix_copia_e_cola} rotulo="Copiar código PIX" />
                  </div>
                )}

                {(fatura.linha_digitavel || fatura.link_boleto) && (
                  <div style={bloco}>
                    <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>Boleto</div>
                    {fatura.linha_digitavel && (
                      <>
                        <div style={{
                          fontSize: 13, letterSpacing: 0.4, marginTop: 8,
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          wordBreak: 'break-all',
                        }}>
                          {fatura.linha_digitavel}
                        </div>
                        <Copiar texto={fatura.linha_digitavel} rotulo="Copiar linha digitável" />
                      </>
                    )}
                    {fatura.link_boleto && (
                      <a
                        href={fatura.link_boleto} target="_blank" rel="noreferrer"
                        style={{
                          display: 'block', textAlign: 'center', marginTop: 10,
                          padding: '13px 16px', borderRadius: 10, fontSize: 15, fontWeight: 600,
                          border: '1px solid #007AFF', color: '#007AFF', textDecoration: 'none',
                        }}
                      >
                        Abrir boleto
                      </a>
                    )}
                  </div>
                )}

                {fatura.link_pagamento && (
                  <a
                    href={fatura.link_pagamento} target="_blank" rel="noreferrer"
                    style={{
                      display: 'block', textAlign: 'center', marginTop: 14,
                      padding: '14px 16px', borderRadius: 10, fontSize: 15, fontWeight: 600,
                      background: '#34C759', color: '#fff', textDecoration: 'none',
                    }}
                  >
                    Outras formas de pagamento
                  </a>
                )}

                {/* Nenhum meio de pagamento chegou. Acontece quando a fatura foi
                    criada sem gateway (cobrança manual). Dizer isso é melhor que
                    mostrar uma página com valor e nenhum botão, que parece defeito. */}
                {!fatura.pix_copia_e_cola && !fatura.linha_digitavel
                  && !fatura.link_boleto && !fatura.link_pagamento && (
                  <div style={{ ...bloco, borderColor: '#FF9500', background: '#FFF9F0' }}>
                    <div style={{ fontSize: 14, lineHeight: 1.6 }}>
                      Esta cobrança ainda não tem PIX ou boleto emitido.
                      {empresa?.telefone
                        ? <> Fale com {empresa.nome} pelo <strong>{empresa.telefone}</strong> para combinar o pagamento.</>
                        : <> Entre em contato com {empresa?.nome || 'a empresa'} para combinar o pagamento.</>}
                    </div>
                  </div>
                )}

                <div style={{
                  marginTop: 20, paddingTop: 14, borderTop: '1px solid #f0f0f2',
                  fontSize: 12, color: '#86868b', textAlign: 'center', lineHeight: 1.6,
                }}>
                  Fatura nº {fatura.numero}
                  {empresa?.telefone && <> · Dúvidas: {empresa.telefone}</>}
                  {empresa?.email && <> · {empresa.email}</>}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
