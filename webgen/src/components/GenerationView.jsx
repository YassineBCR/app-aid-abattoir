import { useEffect, useRef, useState } from 'react'
import { generateWebsite } from '../lib/generator.js'

const PHASES = [
  { label: 'Analyse du brief client', duration: 800 },
  { label: 'Conception de la structure', duration: 1200 },
  { label: 'Design du système visuel', duration: 1500 },
  { label: 'Génération du HTML & CSS', duration: null },
  { label: 'Ajout des animations', duration: null },
  { label: 'Finalisation & polish', duration: null },
]

export default function GenerationView({ brief, onComplete, onError }) {
  const [streamedHtml, setStreamedHtml] = useState('')
  const [charCount, setCharCount] = useState(0)
  const [phase, setPhase] = useState(0)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)
  const codeRef = useRef(null)
  const hasStarted = useRef(false)

  useEffect(() => {
    if (hasStarted.current) return
    hasStarted.current = true

    // Animate through fake phases 0-2
    let p = 0
    const advance = () => {
      if (p < 2) {
        setTimeout(() => { p++; setPhase(p); advance() }, PHASES[p].duration)
      }
    }
    advance()

    // Start real generation after short delay
    setTimeout(async () => {
      setPhase(3)
      try {
        let accumulated = ''
        let count = 0
        const html = await generateWebsite(brief, (chunk) => {
          accumulated += chunk
          count += chunk.length
          setStreamedHtml(prev => prev + chunk)
          setCharCount(c => c + chunk.length)

          // Advance phases based on content
          if (count > 2000 && p < 4) { p = 4; setPhase(4) }
          if (count > 5000 && p < 5) { p = 5; setPhase(5) }

          // Auto-scroll code block
          if (codeRef.current) {
            codeRef.current.scrollTop = codeRef.current.scrollHeight
          }
        })
        setDone(true)
        setTimeout(() => onComplete(html), 800)
      } catch (e) {
        setError(e.message)
      }
    }, 2800)
  }, [])

  if (error) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        gap: 20
      }}>
        <div style={{ fontSize: 48 }}>⚠</div>
        <h2 style={{ fontSize: 22, fontWeight: 700 }}>Erreur de génération</h2>
        <p style={{
          fontSize: 14,
          color: 'var(--text-dim)',
          background: 'var(--surface)',
          padding: '12px 16px',
          borderRadius: 'var(--r)',
          border: '1px solid var(--border)',
          maxWidth: 480,
          textAlign: 'center',
          fontFamily: 'monospace',
          wordBreak: 'break-word'
        }}>
          {error}
        </p>
        <button className="btn btn-ghost" onClick={onError}>← Retour au brief</button>
      </div>
    )
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      padding: '40px 24px'
    }}>
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: 40 }}>
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          marginBottom: 16
        }}>
          {done ? (
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#000', fontWeight: 700 }}>✓</div>
          ) : (
            <div style={{ width: 32, height: 32, borderRadius: '50%', border: '2px solid var(--accent)', borderTopColor: 'transparent', animation: 'spin 0.8s linear infinite' }} />
          )}
          <h2 style={{ fontSize: 22, fontWeight: 700 }}>
            {done ? 'Site généré avec succès !' : 'Génération en cours...'}
          </h2>
        </div>

        {/* Phase list */}
        <div style={{ display: 'inline-flex', flexDirection: 'column', gap: 8, textAlign: 'left' }}>
          {PHASES.map((ph, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, opacity: i > phase ? 0.2 : 1, transition: 'opacity 0.4s' }}>
              <div style={{
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: i < phase || done ? 'var(--accent)' : i === phase ? 'transparent' : 'var(--border)',
                border: i === phase && !done ? '2px solid var(--accent)' : 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 10,
                color: '#000',
                flexShrink: 0,
                animation: i === phase && !done ? 'pulse-dot 1.5s infinite' : 'none',
                transition: 'all 0.3s'
              }}>
                {(i < phase || done) && '✓'}
              </div>
              <span style={{ color: i <= phase ? 'var(--text)' : 'var(--text-dim)', fontWeight: i === phase ? 600 : 400 }}>
                {ph.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Code stream */}
      <div style={{ flex: 1, position: 'relative' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
          padding: '0 4px'
        }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            site.html
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
            {charCount.toLocaleString()} caractères
          </span>
        </div>

        <div
          ref={codeRef}
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r-lg)',
            padding: '20px',
            height: '50vh',
            overflow: 'auto',
            fontFamily: '"IBM Plex Mono", "Fira Code", monospace',
            fontSize: 12,
            lineHeight: 1.6,
            color: '#00E87A',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
            position: 'relative'
          }}
        >
          {streamedHtml || <span style={{ color: 'var(--text-muted)', animation: 'pulse-dot 1.5s infinite', display: 'inline-block' }}>En attente du modèle...</span>}
          {!done && <span style={{ animation: 'blink 1s step-end infinite', color: 'var(--accent)', fontWeight: 700 }}>█</span>}
        </div>
      </div>

      {done && (
        <div style={{ textAlign: 'center', marginTop: 24, animation: 'fadeUp 0.4s both' }}>
          <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>Redirection vers la prévisualisation...</p>
        </div>
      )}
    </div>
  )
}
