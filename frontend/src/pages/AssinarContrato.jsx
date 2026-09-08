/**
 * ASSINATURA DE CONTRATO — a página que o CLIENTE FINAL abre.
 *
 * ─── O que existia antes ──────────────────────────────────────────────
 *
 * A API de assinatura estava pronta desde a v4.3 e **nenhuma tela a
 * consumia**. O link que ia por WhatsApp era montado assim:
 *
 *     const signUrl = (input.base_url ?? '') + '/api/contracts/sign/' + token
 *
 * Como nada no painel mandava `base_url`, o cliente recebia o texto
 * `/api/contracts/sign/abc123` — um caminho relativo, que aplicativo de
 * mensagem nenhum transforma em link. E, se alguém completasse o domínio à
 * mão, chegava na rota da API e via `{"success":true,...}`.
 *
 * Ou seja: o contrato existia, o token existia, a assinatura funcionava por
 * `curl` — e nenhum cliente tinha como assinar.
 *
 * ─── Por que esta página é sóbria ─────────────────────────────────────
 *
 * Ela é um documento jurídico, não uma tela do sistema. Quem chega aqui não é
 * usuário do painel: é uma pessoa que recebeu um link no WhatsApp e precisa
 * entender, em cinco segundos, o que está assinando e em nome de quem. Por
 * isso o conteúdo do contrato vem antes de qualquer campo, o nome da empresa
 * aparece no topo, e o botão de assinar só acorda quando os dois campos estão
 * preenchidos.
 *
 * ─── O que a página NÃO faz ───────────────────────────────────────────
 *
 * Não coleta assinatura desenhada, não pede foto de documento e não guarda
 * nada além de nome, CPF e IP — que é exatamente o que a API grava. Pedir mais
 * criaria dado pessoal que ninguém decidiu tratar (ver o levantamento em
 * `dados-pessoais.catalogo.ts`).
 */

import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import api from '../services/api'

/** Sem sessão: o cliente não tem login, e um header vazio evita mandar token de outra aba. */
const SEM_AUTH = { headers: { Authorization: '' } }

const card = {
  background: '#fff', borderRadius: 16, padding: 32,
  boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
}

const rotulo = {
  display: 'block', fontSize: 13, color: '#6e6e73',
  marginBottom: 6, fontWeight: 600,
}

const campo = {
  width: '100%', padding: '12px 14px', borderRadius: 10,
  border: '1px solid #d2d2d7', fontSize: 16, boxSizing: 'border-box',
}

/** Só dígitos, no formato que a pessoa reconhece. */
function formatarCpf(v) {
  const d = (v ?? '').replace(/\D/g, '').slice(0, 14)
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4')
  }
  return d
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/(\d{2})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3/$4')
    .replace(/(\d{2})\.(\d{3})\.(\d{3})\/(\d{4})(\d)/, '$1.$2.$3/$4-$5')
}

export default function AssinarContrato() {
  const { token } = useParams()
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [nome, setNome] = useState('')
  const [cpf, setCpf] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [assinado, setAssinado] = useState(null)

  useEffect(() => {
    setLoading(true)
    api.get(`/contracts/sign/${token}`, SEM_AUTH)
      .then((r) => {
        const d = r.data.data
        setInfo(d)
        // O contrato já assinado responde 200 com `status: assinado` — e não
        // erro. Quem abre o link duas vezes precisa ver a confirmação, não uma
        // tela vermelha dizendo que algo deu errado.
        if (d.status === 'assinado') setAssinado({ assinado_em: d.assinado_em })
        else {
          setNome(d.client_nome ?? '')
          setCpf(formatarCpf(d.client_cpf ?? ''))
        }
      })
      .catch((err) => setErro(
        err.response?.data?.message || 'Não foi possível abrir este contrato.'
      ))
      .finally(() => setLoading(false))
  }, [token])

  const podeAssinar = nome.trim().length > 2 && cpf.replace(/\D/g, '').length >= 11

  async function assinar() {
    if (!podeAssinar || enviando) return
    setEnviando(true)
    setErro('')
    try {
      const r = await api.post(
        `/contracts/sign/${token}`,
        { nome: nome.trim(), cpf: cpf.replace(/\D/g, '') },
        SEM_AUTH
      )
      setAssinado(r.data.data)
    } catch (err) {
      setErro(err.response?.data?.message || 'Não foi possível registrar a assinatura.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
      padding: 16, background: 'linear-gradient(135deg, #007AFF 0%, #5856D6 100%)',
    }}>
      <div style={{ ...card, maxWidth: 720, width: '100%', margin: '24px 0' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
            <div style={{ fontSize: 14, color: '#86868b' }}>Carregando o contrato...</div>
          </div>
        ) : assinado ? (
          <div style={{ textAlign: 'center', padding: '24px 8px' }}>
            <div style={{ fontSize: 48, lineHeight: 1, marginBottom: 12 }}>✓</div>
            <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Contrato assinado</h1>
            {/*
              QUEM ASSINOU E A PESSOA, E NAO A EMPRESA.

              Ate 08/09/2026 esta linha mostrava `info.empresa` — a CONTRATADA.
              Quem acabava de assinar lia "Assinatura registrada para ALFREDO
              TESTER TESTER" e via o nome de OUTRO no lugar do seu, na ultima
              tela do processo e sem nada para conferir. O dado gravado sempre
              esteve certo (`assinatura_nome`); era so a exibicao.

              `nome` e o que a pessoa acabou de digitar. `client_nome` cobre a
              REVISITA: quando o contrato ja esta assinado, a pagina abre direto
              nesta tela e o formulario nunca existiu, entao `nome` esta vazio.
              A empresa continua dita, como a outra parte — que e a informacao
              que ela de fato acrescenta aqui.
            */}
            <p style={{ color: '#6e6e73', fontSize: 15, margin: 0 }}>
              {(nome || info?.assinatura_nome || info?.client_nome)
                ? <>Assinatura registrada em nome de <strong>{nome || info.assinatura_nome || info.client_nome}</strong>.</>
                : 'Assinatura registrada.'}
            </p>
            {info?.empresa && (
              <p style={{ color: '#86868b', fontSize: 13, marginTop: 6 }}>
                Contrato com {info.empresa}.
              </p>
            )}
            {assinado.assinado_em && (
              <p style={{ color: '#86868b', fontSize: 13, marginTop: 10 }}>
                {/* No fuso de quem le. Fatiar o texto cru mostrava UTC, e o
                    cliente via a propria assinatura tres horas no futuro. */}
                Em {new Date(assinado.assinado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
              </p>
            )}
            {/*
              A VIA DO CONTRATANTE.

              Até 26/08/2026 o cliente assinava e ficava sem cópia: para ter o
              documento, precisava pedir à empresa que está do outro lado do
              contrato. Guardar a própria via não é favor.

              O PDF traz a impressão SHA-256 do conteúdo no rodapé de cada
              página — é com ela que duas cópias se provam iguais, e é o que se
              cita numa disputa.
            */}
            <a
              className="ios-btn ios-btn-primary"
              href={`/api/contracts/sign/${token}/pdf`}
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: 'none', display: 'inline-block', marginTop: 18 }}
            >
              Baixar o contrato em PDF
            </a>
            <p style={{ color: '#86868b', fontSize: 13, marginTop: 18 }}>
              Você pode fechar esta página. Guarde este link: ele continua abrindo o contrato assinado.
            </p>
          </div>
        ) : erro && !info ? (
          <div style={{ textAlign: 'center', padding: '24px 8px' }}>
            <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>Contrato indisponível</h1>
            <p style={{ color: '#6e6e73', fontSize: 15 }}>{erro}</p>
            <p style={{ color: '#86868b', fontSize: 13, marginTop: 16 }}>
              Links de assinatura têm prazo de validade. Peça um novo à empresa.
            </p>
          </div>
        ) : (
          <>
            <div style={{ borderBottom: '1px solid #ececec', paddingBottom: 16, marginBottom: 20 }}>
              <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, color: '#86868b', fontWeight: 700 }}>
                {info?.empresa || 'Contrato'}
              </div>
              <h1 style={{ fontSize: 22, margin: '6px 0 0' }}>{info?.template || 'Contrato de prestação de serviços'}</h1>
              {info?.expires_at && (
                <div style={{ fontSize: 13, color: '#86868b', marginTop: 6 }}>
                  Este link expira em {new Date(info.expires_at).toLocaleDateString('pt-BR')}.
                </div>
              )}
            </div>

            {/* O documento vem ANTES dos campos: ninguém assina o que não leu. */}
            <div style={{
              maxHeight: 380, overflowY: 'auto', padding: '16px 18px', marginBottom: 24,
              background: '#fafafa', border: '1px solid #ececec', borderRadius: 12,
              fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap', color: '#1d1d1f',
            }}>
              {info?.conteudo || 'Conteúdo do contrato indisponível.'}
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={rotulo}>Nome completo de quem assina</label>
              <input style={campo} value={nome} onChange={(e) => setNome(e.target.value)}
                placeholder="Como consta no documento" autoComplete="name" />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={rotulo}>CPF ou CNPJ</label>
              <input style={campo} value={cpf} onChange={(e) => setCpf(formatarCpf(e.target.value))}
                placeholder="000.000.000-00" inputMode="numeric" />
            </div>

            {erro && (
              <div style={{
                padding: '10px 14px', marginBottom: 16, borderRadius: 10,
                background: 'rgba(255,59,48,0.08)', color: '#FF3B30', fontSize: 14,
              }}>{erro}</div>
            )}

            <button
              onClick={assinar}
              disabled={!podeAssinar || enviando}
              style={{
                width: '100%', padding: '14px 16px', borderRadius: 12, border: 'none',
                background: podeAssinar ? '#007AFF' : '#c7c7cc', color: '#fff',
                fontSize: 16, fontWeight: 600, cursor: podeAssinar ? 'pointer' : 'default',
              }}
            >
              {enviando ? 'Registrando...' : 'Assinar contrato'}
            </button>

            {/* Dito antes, e não depois: a assinatura registra o endereço de
                onde ela partiu, e a pessoa tem direito de saber disso na hora. */}
            <p style={{ fontSize: 12, color: '#86868b', marginTop: 14, lineHeight: 1.6, textAlign: 'center' }}>
              Ao assinar, ficam registrados seu nome, documento, a data e o endereço de
              rede (IP) de onde a assinatura partiu — é o que dá validade ao aceite.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
