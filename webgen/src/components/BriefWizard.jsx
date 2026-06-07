import { useState } from 'react'
import { DESIGN_DNA, INDUSTRIES, TONES } from '../lib/designDNA.js'

const STEPS = ['Business', 'Services & Style', 'ADN Design', 'Générer']

function StepIndicator({ current }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 48 }}>
      {STEPS.map((s, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            opacity: i > current ? 0.3 : 1,
            transition: 'opacity 0.3s'
          }}>
            <div style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: i < current ? 'var(--accent)' : i === current ? 'var(--accent)' : 'var(--surface)',
              border: i <= current ? 'none' : '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 12,
              fontWeight: 700,
              color: i <= current ? '#000' : 'var(--text-muted)',
              flexShrink: 0,
              transition: 'all 0.3s'
            }}>
              {i < current ? '✓' : i + 1}
            </div>
            <span style={{ fontSize: 13, fontWeight: i === current ? 600 : 400, color: i === current ? 'var(--text)' : 'var(--text-dim)', whiteSpace: 'nowrap' }}>
              {s}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div style={{ width: 24, height: 1, background: i < current ? 'var(--accent)' : 'var(--border)', transition: 'background 0.3s', flexShrink: 0 }} />
          )}
        </div>
      ))}
    </div>
  )
}

function Field({ label, hint, children }) {
  return (
    <div className="field">
      <label className="label">{label}</label>
      {children}
      {hint && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{hint}</span>}
    </div>
  )
}

export default function BriefWizard({ onSubmit, onBack }) {
  const [step, setStep] = useState(0)
  const [data, setData] = useState({
    businessName: '',
    industry: '',
    tagline: '',
    description: '',
    targetAudience: '',
    services: '',
    tone: 'premium',
    colorPrefs: '',
    extraInstructions: '',
    dnaId: '',
    apiKey: ''
  })

  const set = (k, v) => setData(prev => ({ ...prev, [k]: v }))

  const canNext = () => {
    if (step === 0) return data.businessName.trim() && data.industry && data.description.trim() && data.targetAudience.trim()
    if (step === 1) return data.services.trim()
    if (step === 2) return data.dnaId
    if (step === 3) return data.apiKey.trim().startsWith('sk-ant-')
    return true
  }

  const next = () => {
    if (step < STEPS.length - 1) setStep(s => s + 1)
    else {
      const dna = DESIGN_DNA.find(d => d.id === data.dnaId)
      onSubmit({ ...data, dnaName: dna?.name, dnaFonts: dna?.fonts })
    }
  }

  const inputProps = (key, type = 'text') => ({
    className: 'input',
    type,
    value: data[key],
    onChange: e => set(key, e.target.value),
    ...(type === 'textarea' ? {} : {})
  })

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      padding: '48px 24px 80px',
    }}>
      <div style={{ width: '100%', maxWidth: 600 }}>
        <StepIndicator current={step} />

        {/* Step 0 — Business */}
        {step === 0 && (
          <div key="step0" className="animate-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ marginBottom: 8 }}>
              <h2 style={{ fontSize: 28, fontWeight: 700, marginBottom: 6 }}>Parle-moi du client</h2>
              <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>Plus c'est précis, plus le site sera unique.</p>
            </div>

            <Field label="Nom du business *">
              <input {...inputProps('businessName')} placeholder="ex: Studio Lumière" />
            </Field>

            <Field label="Secteur d'activité *">
              <select className="input" value={data.industry} onChange={e => set('industry', e.target.value)}>
                <option value="">Choisir un secteur...</option>
                {INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
              </select>
            </Field>

            <Field label="Tagline / Accroche" hint="Laisse vide pour que l'IA en génère une">
              <input {...inputProps('tagline')} placeholder="ex: L'architecture qui change votre quotidien" />
            </Field>

            <Field label="Description du business *" hint="Que font-ils exactement ? Depuis quand ? Qu'est-ce qui les rend différents ?">
              <textarea {...inputProps('description')} className="input" placeholder="ex: Studio de design d'intérieur fondé en 2018 à Lyon, spécialisé dans les espaces résidentiels haut de gamme. Approche sur-mesure, matériaux nobles, projets de 50k€+..." style={{ minHeight: 100 }} />
            </Field>

            <Field label="Public cible *" hint="Qui sont leurs clients idéaux ?">
              <input {...inputProps('targetAudience')} placeholder="ex: Propriétaires 35-55 ans, budget déco 50k€+, quartiers premium" />
            </Field>
          </div>
        )}

        {/* Step 1 — Services & Style */}
        {step === 1 && (
          <div key="step1" className="animate-in" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ marginBottom: 8 }}>
              <h2 style={{ fontSize: 28, fontWeight: 700, marginBottom: 6 }}>Services & personnalité</h2>
              <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>Ce que tu veux mettre en avant.</p>
            </div>

            <Field label="Services / Offres principales *" hint="Liste les 3-5 services clés, séparés par des virgules">
              <textarea {...inputProps('services')} className="input" placeholder="ex: Conception architecture intérieure, Maîtrise d'œuvre, Décoration & mobilier sur-mesure, Home staging" style={{ minHeight: 88 }} />
            </Field>

            <Field label="Ton de communication *">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {TONES.map(t => (
                  <label key={t.value} style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 14px',
                    background: data.tone === t.value ? 'var(--accent-dim)' : 'var(--surface)',
                    border: `1px solid ${data.tone === t.value ? 'rgba(0,232,122,0.4)' : 'var(--border)'}`,
                    borderRadius: 'var(--r)',
                    cursor: 'pointer',
                    fontSize: 13,
                    transition: 'all 0.2s',
                    color: data.tone === t.value ? 'var(--text)' : 'var(--text-dim)'
                  }}>
                    <input type="radio" name="tone" value={t.value} checked={data.tone === t.value} onChange={() => set('tone', t.value)} style={{ display: 'none' }} />
                    <div style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${data.tone === t.value ? 'var(--accent)' : 'var(--border)'}`, background: data.tone === t.value ? 'var(--accent)' : 'transparent', flexShrink: 0, transition: 'all 0.2s' }} />
                    {t.label}
                  </label>
                ))}
              </div>
            </Field>

            <Field label="Préférences couleurs" hint="Optionnel — laisse vide pour laisser l'IA choisir">
              <input {...inputProps('colorPrefs')} placeholder="ex: Couleurs sobres, pas de bleu, on aime le vert forêt" />
            </Field>

            <Field label="Instructions spéciales" hint="Anything goes">
              <textarea {...inputProps('extraInstructions')} className="input" placeholder="ex: Mettre en avant les 12 ans d'expérience, avoir une section témoignages avec 3 clients, inclure les certifications RGE..." style={{ minHeight: 72 }} />
            </Field>
          </div>
        )}

        {/* Step 2 — DNA */}
        {step === 2 && (
          <div key="step2" className="animate-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ marginBottom: 8 }}>
              <h2 style={{ fontSize: 28, fontWeight: 700, marginBottom: 6 }}>Choisis l'ADN design</h2>
              <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>La personnalité visuelle du site — chaque style génère quelque chose de radicalement différent.</p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {DESIGN_DNA.map(dna => (
                <label key={dna.id} style={{
                  display: 'flex',
                  gap: 16,
                  padding: '16px 20px',
                  background: data.dnaId === dna.id ? 'var(--accent-dim)' : 'var(--surface)',
                  border: `1.5px solid ${data.dnaId === dna.id ? 'rgba(0,232,122,0.5)' : 'var(--border)'}`,
                  borderRadius: 'var(--r-lg)',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  alignItems: 'flex-start'
                }}>
                  <input type="radio" name="dna" value={dna.id} checked={data.dnaId === dna.id} onChange={() => set('dnaId', dna.id)} style={{ display: 'none' }} />

                  {/* Color dot */}
                  <div style={{
                    width: 40,
                    height: 40,
                    borderRadius: 8,
                    background: dna.accent,
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 18,
                    color: '#fff',
                    fontWeight: 900
                  }}>
                    {dna.icon}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                      <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>{dna.name}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic' }}>{dna.tagline}</span>
                    </div>
                    <p style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.4, marginBottom: 8 }}>{dna.description}</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', background: 'var(--surface-2)', padding: '3px 8px', borderRadius: 100 }}>
                        {dna.fonts.heading} + {dna.fonts.body}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', background: 'var(--surface-2)', padding: '3px 8px', borderRadius: 100 }}>
                        {dna.palette}
                      </span>
                    </div>
                  </div>

                  <div style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    border: `2px solid ${data.dnaId === dna.id ? 'var(--accent)' : 'var(--border)'}`,
                    background: data.dnaId === dna.id ? 'var(--accent)' : 'transparent',
                    flexShrink: 0,
                    transition: 'all 0.2s'
                  }} />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Step 3 — API Key & Launch */}
        {step === 3 && (
          <div key="step3" className="animate-in" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div style={{ marginBottom: 8 }}>
              <h2 style={{ fontSize: 28, fontWeight: 700, marginBottom: 6 }}>Prêt à générer</h2>
              <p style={{ color: 'var(--text-dim)', fontSize: 14 }}>Dernière étape — ta clé API Anthropic.</p>
            </div>

            {/* Summary card */}
            <div style={{ padding: '20px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)' }}>
              <p style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 12 }}>Récap du brief</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  ['Business', data.businessName],
                  ['Secteur', data.industry],
                  ['Style', DESIGN_DNA.find(d => d.id === data.dnaId)?.name],
                  ['Ton', TONES.find(t => t.value === data.tone)?.label]
                ].map(([k, v]) => v && (
                  <div key={k} style={{ display: 'flex', gap: 12, fontSize: 13 }}>
                    <span style={{ color: 'var(--text-dim)', minWidth: 80 }}>{k}</span>
                    <span style={{ fontWeight: 500, color: 'var(--text)' }}>{v}</span>
                  </div>
                ))}
              </div>
            </div>

            <Field
              label="Clé API Anthropic *"
              hint="Ta clé reste dans ton navigateur et n'est jamais envoyée ailleurs. Format: sk-ant-api03-..."
            >
              <input
                className="input"
                type="password"
                value={data.apiKey}
                onChange={e => set('apiKey', e.target.value)}
                placeholder="sk-ant-api03-..."
                autoComplete="off"
              />
            </Field>

            {data.apiKey && !data.apiKey.startsWith('sk-ant-') && (
              <div style={{ padding: '10px 14px', background: 'rgba(255,77,77,0.1)', border: '1px solid rgba(255,77,77,0.3)', borderRadius: 'var(--r)', fontSize: 13, color: '#FF6B6B' }}>
                ⚠ La clé doit commencer par <code>sk-ant-</code>
              </div>
            )}

            <div style={{ padding: '12px 16px', background: 'var(--accent-dim)', border: '1px solid rgba(0,232,122,0.2)', borderRadius: 'var(--r)', fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.5 }}>
              <strong style={{ color: 'var(--accent)' }}>◈ Ce qui va se passer:</strong><br />
              Claude Opus va générer un site HTML complet en ~60 secondes. Tu verras le code apparaître en direct, puis tu pourras prévisualiser et télécharger le fichier.
            </div>
          </div>
        )}

        {/* Navigation */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 40 }}>
          <button
            className="btn btn-ghost"
            onClick={step === 0 ? onBack : () => setStep(s => s - 1)}
          >
            ← {step === 0 ? 'Accueil' : 'Retour'}
          </button>

          <button
            className="btn btn-primary"
            onClick={next}
            disabled={!canNext()}
          >
            {step === STEPS.length - 1 ? (
              <>
                Générer le site
                <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path d="M13 10V3L4 14h7v7l9-11h-7z"/>
                </svg>
              </>
            ) : (
              <>
                Suivant
                <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path d="M5 12h14M12 5l7 7-7 7"/>
                </svg>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
