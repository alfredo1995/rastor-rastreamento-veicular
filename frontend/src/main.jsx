import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import App from './App'
import './styles/cupertino.css'
import { aplicarMarcaDoDominio } from './marca-do-dominio'

// PWA Service Worker - DESLIGADO (2026-05-09).
// O SW antigo cacheava assets versionados e em alguns paths fazia fallback
// para HTML, quebrando 'Expected JS but got HTML'. O sw.js publicado agora
// e um kill switch que se desregistra; nao queremos registrar de novo.
// Ainda assim, se ja existe SW registrado em algum cliente, force unregister
// + clear caches em qualquer pageload (defesa em camadas).
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((r) => r.unregister().catch(() => {}))
  }).catch(() => {})
  if (window.caches?.keys) {
    caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {})
  }
}

// A aba e o icone saem do DOMINIO, e nao da sessao: no login ainda nao ha
// empresa nenhuma, e e ali que a marca ja precisa estar certa.
aplicarMarcaDoDominio()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {/* Sem basename: o painel e servido na raiz de painel.rastor.com.br.
        O nginx de producao tem `root .../public` e `location /` — um basename
        faria toda rota nascer sob /rastor e nenhuma casaria. */}
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
)
