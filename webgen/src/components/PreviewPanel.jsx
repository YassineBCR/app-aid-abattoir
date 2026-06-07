import { useState } from 'react'

function downloadHtml(html, filename) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text)
}

export default function PreviewPanel({ html, brief, onNew, onRegenerate }) {
  const [viewport, setViewport] = useState('desktop')
  const [copied, setCopied] = useState(false)
  const [showCode, setShowCode] = useState(false)

  const filename = `${brief.businessName.toLowerCase().replace(/\s+/g, '-') || 'site'}.html`

  const handleCopy = () => {
    copyToClipboard(html)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const viewportWidth = viewport === 'mobile' ? 375 : viewport === 'tablet' ? 768 : '100%'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      {/* Toolbar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 20px',
        background: 'var(--surface)',
        borderBottom: '1px solid var(--border)',
        gap: 12,
        flexWrap: 'wrap',
        flexShrink: 0
      }}>
        {/* Left: title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn btn-ghost btn-sm" onClick={onNew}>← Nouveau</button>
          <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
          <div>
            <p style={{ fontSize: 14, fontWeight: 600 }}>{brief.businessName}</p>
            <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>{brief.industry} · {brief.dnaName}</p>
          </div>
        </div>

        {/* Center: viewport switcher */}
        <div style={{ display: 'flex', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--r)', padding: 3, gap: 2 }}>
          {[
            { key: 'mobile', label: '📱', title: 'Mobile (375px)' },
            { key: 'tablet', label: '⬜', title: 'Tablette (768px)' },
            { key: 'desktop', label: '🖥', title: 'Desktop' }
          ].map(v => (
            <button
              key={v.key}
              title={v.title}
              onClick={() => setViewport(v.key)}
              style={{
                padding: '5px 12px',
                borderRadius: 7,
                fontSize: 13,
                background: viewport === v.key ? 'var(--surface)' : 'transparent',
                color: viewport === v.key ? 'var(--text)' : 'var(--text-dim)',
                border: viewport === v.key ? '1px solid var(--border)' : '1px solid transparent',
                transition: 'all 0.15s'
              }}
            >
              {v.label}
            </button>
          ))}
        </div>

        {/* Right: actions */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowCode(s => !s)}
          >
            {showCode ? '👁 Preview' : '</> Code'}
          </button>

          <button
            className="btn btn-ghost btn-sm"
            onClick={handleCopy}
          >
            {copied ? '✓ Copié !' : 'Copier'}
          </button>

          <button
            className="btn btn-ghost btn-sm"
            onClick={onRegenerate}
          >
            ↺ Régénérer
          </button>

          <button
            className="btn btn-primary btn-sm"
            onClick={() => downloadHtml(html, filename)}
          >
            ↓ Télécharger HTML
          </button>

          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const w = window.open('', '_blank')
              w.document.write(html)
              w.document.close()
            }}
          >
            ↗ Ouvrir
          </button>
        </div>
      </div>

      {/* Content */}
      {showCode ? (
        <div style={{
          flex: 1,
          overflow: 'auto',
          background: '#0A0A0A',
          padding: 24
        }}>
          <pre style={{
            fontFamily: '"IBM Plex Mono", monospace',
            fontSize: 12,
            lineHeight: 1.7,
            color: '#A8B1C0',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all'
          }}>
            {html}
          </pre>
        </div>
      ) : (
        <div style={{
          flex: 1,
          overflow: 'hidden',
          display: 'flex',
          justifyContent: 'center',
          background: '#1A1A1A',
          padding: viewport !== 'desktop' ? '24px' : 0
        }}>
          <div style={{
            width: viewportWidth,
            height: '100%',
            background: '#fff',
            boxShadow: viewport !== 'desktop' ? '0 8px 40px rgba(0,0,0,0.4)' : 'none',
            borderRadius: viewport !== 'desktop' ? 12 : 0,
            overflow: 'hidden',
            transition: 'width 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
          }}>
            <iframe
              srcDoc={html}
              style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
              title="Site généré"
              sandbox="allow-scripts allow-same-origin"
            />
          </div>
        </div>
      )}

      {/* Footer status */}
      <div style={{
        padding: '8px 20px',
        background: 'var(--surface)',
        borderTop: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />
          <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
            {html.length.toLocaleString()} caractères · {(html.length / 1024).toFixed(1)} KB
          </span>
        </div>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Généré par WebGen avec Claude Opus
        </span>
      </div>
    </div>
  )
}
