import { useEffect, useState } from 'react'

const FEATURES = [
  { icon: '◈', text: '6 ADN design distincts — jamais générique' },
  { icon: '⚡', text: 'Site complet généré en 60 secondes' },
  { icon: '↓', text: 'HTML prêt à déployer, téléchargeable' },
  { icon: '◎', text: 'Contenu 100% réel, adapté au client' },
]

export default function WelcomeScreen({ onStart }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => { setTimeout(() => setVisible(true), 50) }, [])

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px 24px',
      opacity: visible ? 1 : 0,
      transition: 'opacity 0.6s ease'
    }}>
      {/* Badge */}
      <div style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: 'var(--accent-dim)',
        border: '1px solid rgba(0,232,122,0.3)',
        borderRadius: 100,
        padding: '6px 14px',
        marginBottom: 32,
        fontSize: 12,
        fontWeight: 600,
        color: 'var(--accent)',
        letterSpacing: '0.08em',
        textTransform: 'uppercase'
      }}>
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)', animation: 'pulse-dot 2s infinite', display: 'inline-block' }} />
        Propulsé par Claude Opus
      </div>

      {/* Wordmark */}
      <h1 style={{
        fontSize: 'clamp(72px, 15vw, 160px)',
        fontWeight: 900,
        letterSpacing: '-0.04em',
        lineHeight: 0.9,
        marginBottom: 24,
        textAlign: 'center',
        background: 'linear-gradient(135deg, #FAFAFA 0%, #777777 100%)',
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        backgroundClip: 'text'
      }}>
        WEB<span style={{ color: 'var(--accent)', WebkitTextFillColor: 'var(--accent)' }}>GEN</span>
      </h1>

      <p style={{
        fontSize: 'clamp(16px, 2.5vw, 20px)',
        color: 'var(--text-dim)',
        textAlign: 'center',
        maxWidth: 520,
        marginBottom: 56,
        lineHeight: 1.5
      }}>
        Décris ton client. Choisis un ADN design.<br />
        Reçois un site web <span style={{ color: 'var(--text)', fontWeight: 600 }}>unique et premium</span> en moins d'une minute.
      </p>

      {/* Features */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: 12,
        maxWidth: 640,
        width: '100%',
        marginBottom: 48
      }}>
        {FEATURES.map((f, i) => (
          <div key={i} style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--r)',
            fontSize: 13,
            color: 'var(--text-dim)',
            animation: `fadeUp 0.4s ${0.1 * i}s cubic-bezier(0.16,1,0.3,1) both`
          }}>
            <span style={{ color: 'var(--accent)', fontSize: 16, flexShrink: 0 }}>{f.icon}</span>
            {f.text}
          </div>
        ))}
      </div>

      <button className="btn btn-primary" onClick={onStart} style={{ fontSize: 16, padding: '14px 36px' }}>
        Créer un site
        <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
          <path d="M5 12h14M12 5l7 7-7 7"/>
        </svg>
      </button>

      <p style={{ marginTop: 24, fontSize: 12, color: 'var(--text-muted)' }}>
        Clé API Anthropic requise · Gratuit pour ton usage
      </p>
    </div>
  )
}
