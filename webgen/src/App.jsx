import { useState } from 'react'
import WelcomeScreen from './components/WelcomeScreen.jsx'
import BriefWizard from './components/BriefWizard.jsx'
import GenerationView from './components/GenerationView.jsx'
import PreviewPanel from './components/PreviewPanel.jsx'

export default function App() {
  const [screen, setScreen] = useState('welcome')
  const [brief, setBrief] = useState(null)
  const [html, setHtml] = useState('')

  const goHome = () => { setBrief(null); setHtml(''); setScreen('welcome') }

  return (
    <>
      {screen === 'welcome' && (
        <WelcomeScreen onStart={() => setScreen('brief')} />
      )}
      {screen === 'brief' && (
        <BriefWizard
          onSubmit={(data) => { setBrief(data); setScreen('generating') }}
          onBack={goHome}
        />
      )}
      {screen === 'generating' && brief && (
        <GenerationView
          brief={brief}
          onComplete={(generatedHtml) => { setHtml(generatedHtml); setScreen('preview') }}
          onError={() => setScreen('brief')}
        />
      )}
      {screen === 'preview' && (
        <PreviewPanel
          html={html}
          brief={brief}
          onNew={goHome}
          onRegenerate={() => setScreen('generating')}
        />
      )}
    </>
  )
}
