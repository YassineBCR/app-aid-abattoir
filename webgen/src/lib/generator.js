import { DESIGN_DNA } from './designDNA.js'

// Unsplash photo IDs by topic — all verified real photos
const UNSPLASH_BY_TOPIC = {
  restaurant: ['photo-1414235077428-338989a2e8c0', 'photo-1504674900247-0877df9cc836', 'photo-1555396273-367ea4eb4db5', 'photo-1424847651672-bf20a4b0982b'],
  artisan: ['photo-1556761175-b413da4baf72', 'photo-1565193566173-7a0ee3dbe261', 'photo-1590682680695-43b964a3ae17', 'photo-1452860606245-08befc0ff44b'],
  conseil: ['photo-1497366216548-37526070297c', 'photo-1542744094-3a31f272c490', 'photo-1560179707-f14e90ef3623', 'photo-1573167243872-43c6433b9d40'],
  immobilier: ['photo-1570129477492-45c003edd2be', 'photo-1512917774080-9991f1c4c750', 'photo-1560185127-6ed189bf02f4', 'photo-1582268611958-ebfd161ef9cf'],
  sante: ['photo-1571019613454-1cb2f99b2d8b', 'photo-1506126613408-eca07ce68773', 'photo-1559757148-5c350d0d3c56', 'photo-1607962837359-5e7e89f86776'],
  mode: ['photo-1490481651871-ab68de25d43d', 'photo-1558769132-cb1aea458c5e', 'photo-1445205170230-053b83016050', 'photo-1523381294911-8d3cead13475'],
  agence: ['photo-1497215842964-222b430dc094', 'photo-1600880292089-90a7e086ee0c', 'photo-1531482615713-2afd69097998', 'photo-1522071820081-009f0129c71c'],
  tech: ['photo-1519389950473-47ba0277781c', 'photo-1518770660439-4636190af475', 'photo-1550751827-4bd374c3f58b', 'photo-1451187580459-43490279c0fa'],
  evenement: ['photo-1540575467063-178a50c2df87', 'photo-1492684223066-81342ee5ff30', 'photo-1511578314322-379afb476865', 'photo-1505373877841-8d25f7d46678'],
  sport: ['photo-1517836357463-d25dfeac3438', 'photo-1571019614242-c5c5dee9f50b', 'photo-1541534741688-6078c6bfb5c5', 'photo-1476480862126-209bfaa8edc8'],
  default: ['photo-1497366216548-37526070297c', 'photo-1542744094-3a31f272c490', 'photo-1519389950473-47ba0277781c', 'photo-1497215842964-222b430dc094']
}

function getPhotos(industry) {
  const lower = industry.toLowerCase()
  if (lower.includes('restaurant') || lower.includes('traiteur')) return UNSPLASH_BY_TOPIC.restaurant
  if (lower.includes('artisan') || lower.includes('commerce')) return UNSPLASH_BY_TOPIC.artisan
  if (lower.includes('conseil') || lower.includes('avocat') || lower.includes('cabinet')) return UNSPLASH_BY_TOPIC.conseil
  if (lower.includes('immobilier')) return UNSPLASH_BY_TOPIC.immobilier
  if (lower.includes('santé') || lower.includes('sante') || lower.includes('bien')) return UNSPLASH_BY_TOPIC.sante
  if (lower.includes('mode') || lower.includes('beauté') || lower.includes('beaute')) return UNSPLASH_BY_TOPIC.mode
  if (lower.includes('agence') || lower.includes('studio') || lower.includes('créat')) return UNSPLASH_BY_TOPIC.agence
  if (lower.includes('tech') || lower.includes('saas') || lower.includes('startup') || lower.includes('logiciel')) return UNSPLASH_BY_TOPIC.tech
  if (lower.includes('événement') || lower.includes('event')) return UNSPLASH_BY_TOPIC.evenement
  if (lower.includes('sport') || lower.includes('coach')) return UNSPLASH_BY_TOPIC.sport
  return UNSPLASH_BY_TOPIC.default
}

export async function generateWebsite(brief, onChunk) {
  const dna = DESIGN_DNA.find(d => d.id === brief.dnaId) || DESIGN_DNA[0]
  const photos = getPhotos(brief.industry)
  const photoUrls = photos.map(id => `https://images.unsplash.com/${id}?w=1400&q=85&fit=crop`).join('\n   ')

  const systemPrompt = `Tu es un web designer et développeur d'élite. Tu crées des sites web remarquables, primés sur Awwwards, qui se démarquent immédiatement des sites génériques. Ton code est propre, sémantique et entièrement responsive. Chaque site que tu crées a une personnalité visuelle distincte — jamais de templates, jamais de générique.`

  const userPrompt = `Crée un site web complet et prêt pour la production. Génère UNIQUEMENT le code HTML brut — pas de markdown, pas d'explication, pas de blocs de code. Commence directement par <!DOCTYPE html>.

╔══════════════════════════════════════════╗
  BRIEF CLIENT
╚══════════════════════════════════════════╝
Nom du business: ${brief.businessName}
Secteur: ${brief.industry}
Tagline: ${brief.tagline || 'Crée une tagline percutante basée sur le business'}
Description: ${brief.description}
Public cible: ${brief.targetAudience}
Services clés: ${brief.services}
Personnalité de marque: ${brief.tone}
Préférences couleurs: ${brief.colorPrefs || 'Crée une palette distinctive adaptée au style choisi'}
Instructions spéciales: ${brief.extraInstructions || 'Aucune'}

Sections nécessaires: Accueil (hero), À propos, Services/Offres, Réalisations ou Témoignages, Contact

╔══════════════════════════════════════════╗
  DIRECTION DESIGN: ${dna.name}
╚══════════════════════════════════════════╝
${dna.layoutGuide}

${dna.cssGuide}

╔══════════════════════════════════════════╗
  IMAGES DISPONIBLES (Unsplash — URLs réelles)
╚══════════════════════════════════════════╝
Utilise ces URLs d'images directement dans le HTML:
   ${photoUrls}

╔══════════════════════════════════════════╗
  EXIGENCES TECHNIQUES OBLIGATOIRES
╚══════════════════════════════════════════╝
1. UN SEUL fichier HTML — tout le CSS dans <style>, tout le JS dans <script>
2. Importe ces 2 Google Fonts dans <head>: ${dna.fonts.heading} (headings) + ${dna.fonts.body} (body)
   Format: <link href="https://fonts.googleapis.com/css2?family=...&display=swap" rel="stylesheet">
3. CSS custom properties pour TOUS les design tokens (couleurs, fonts, espacements)
4. Entièrement responsive — approche mobile-first, media queries à 768px et 1200px
5. Navigation sticky avec backdrop-filter: blur(12px) + fond semi-transparent
6. smooth-scroll: html { scroll-behavior: smooth }
7. Minimum 2 animations @keyframes CSS (ex: fadeIn hero, hover interactions)
8. JS pour: menu mobile burger, compteurs animés si section stats, smooth parallax léger
9. Tout le contenu RÉEL et SPÉCIFIQUE au business — zéro Lorem ipsum
10. Footer complet: nom, liens navigation, Copyright ${new Date().getFullYear()}, réseaux sociaux
11. Formulaire de contact avec champs nom, email, message, bouton d'envoi stylisé
12. Méta SEO dans <head>: title, description, og:tags pertinents

╔══════════════════════════════════════════╗
  BARRE QUALITÉ
╚══════════════════════════════════════════╝
Ce site doit ressembler à un SOTD Awwwards. Premium, intentionnel, distinctif.
Chaque choix doit être justifié. La typographie doit avoir une hiérarchie irréprochable.
Les espaces doivent être calculés. Les animations subtiles mais présentes.
Le client doit être fier de montrer ce site.

SORTIE: Commence IMMÉDIATEMENT avec <!DOCTYPE html>. Rien avant.`

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': brief.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      model: 'claude-opus-4-8',
      max_tokens: 8000,
      stream: true,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }]
    })
  })

  if (!response.ok) {
    let errMsg = `Erreur API: ${response.status}`
    try {
      const err = await response.json()
      errMsg = err.error?.message || errMsg
    } catch {}
    throw new Error(errMsg)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let fullText = ''
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const data = line.slice(6).trim()
      if (data === '[DONE]') continue
      try {
        const parsed = JSON.parse(data)
        if (parsed.type === 'content_block_delta' && parsed.delta?.type === 'text_delta') {
          fullText += parsed.delta.text
          onChunk(parsed.delta.text)
        }
      } catch {}
    }
  }

  // Strip any accidental markdown code fences
  return fullText.replace(/^```html?\n?/i, '').replace(/\n?```$/i, '').trim()
}
