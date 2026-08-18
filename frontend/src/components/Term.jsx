// Componente <T term="MRR">MRR</T> - renderiza o termo com underline
// pontilhada e mostra tooltip ao passar o mouse com a definicao do
// glossary.js. Funciona em mobile via tap.

import { useState, useRef, useEffect } from 'react'
import { lookup } from '../utils/glossary'

export function T({ term, children, color }) {
  const text = children ?? term
  const definition = lookup(term)
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [open])

  if (!definition) return <span>{text}</span>

  return (
    <span
      ref={ref}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}
      style={{
        position: 'relative',
        cursor: 'help',
        textDecoration: 'underline dotted',
        textUnderlineOffset: 3,
        textDecorationColor: color || 'currentColor',
      }}
    >
      {text}
      {open && (
        <span
          role="tooltip"
          style={{
            position: 'absolute',
            bottom: '125%',
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#1d1d1f',
            color: '#fff',
            padding: '8px 12px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 400,
            lineHeight: 1.4,
            whiteSpace: 'normal',
            width: 'max-content',
            maxWidth: 280,
            zIndex: 9999,
            boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
            textTransform: 'none',
            letterSpacing: 0,
            textAlign: 'left',
            pointerEvents: 'none',
            textDecoration: 'none',
          }}
        >
          {definition}
          <span
            style={{
              position: 'absolute',
              top: '100%',
              left: '50%',
              transform: 'translateX(-50%)',
              borderWidth: 5,
              borderStyle: 'solid',
              borderColor: '#1d1d1f transparent transparent transparent',
            }}
          />
        </span>
      )}
    </span>
  )
}

export default T
