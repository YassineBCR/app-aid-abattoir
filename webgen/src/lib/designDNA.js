export const DESIGN_DNA = [
  {
    id: 'editorial',
    name: 'Éditorial Magazine',
    icon: '◼',
    tagline: 'NYT · Monocle · Bloomberg',
    description: 'Typographie forte, hiérarchie claire, espaces généreux. Pour les marques qui veulent inspirer confiance et profondeur.',
    fonts: { heading: 'Playfair Display', body: 'DM Sans' },
    palette: 'Noir encre · crème chaud · accents bordeaux ou marine',
    accent: '#1a1a1a',
    suitable: ['cabinet conseil', 'architecte', 'avocat', 'journaliste', 'éditeur'],
    layoutGuide: `
LAYOUT: Éditorial Magazine
- Hero: Titre MASSIF (10-15vw) qui occupe toute la largeur, avec une image offset sur la droite via CSS Grid asymétrique
- Utiliser une grille magazine réelle (pas centrée simplement): colonnes inégales
- Sections séparées par de fines lignes horizontales
- Numérotation des services style "01 — 02 — 03" avec tirets
- Pull-quote en grand sur la page À propos avec de gros guillemets décoratifs
- Pas de cards standards — utiliser des blocs texte + image côte à côte asymétriques`,
    cssGuide: `
CSS:
- Background: #FAFAF8 (blanc cassé chaud) ou #111111 (noir profond)
- Couleur principale: #1A1A1A, secondaire: #F5F0E8
- Accent: bordeaux #8B1A1A ou marine #1A2744
- Heading: Playfair Display, body: DM Sans
- letter-spacing headlines: -0.03em, labels: +0.15em
- line-height headlines: 0.9-1.0
- Tailles: display 120px+, h1 72px, h2 48px, body 18px`
  },

  {
    id: 'brutalist',
    name: 'Brutaliste Digital',
    icon: '█',
    tagline: 'Awwwards · Bold · Inoubliable',
    description: 'Brut, audacieux, délibérément non-conventionnel. Pour les marques qui veulent se démarquer et ne jamais être confondues avec quelqu\'un d\'autre.',
    fonts: { heading: 'Space Grotesk', body: 'IBM Plex Mono' },
    palette: 'Noir absolu · blanc pur · UN accent électrique (jaune, rouge, vert)',
    accent: '#FFE600',
    suitable: ['agence créative', 'studio design', 'artiste', 'startup tech', 'mode'],
    layoutGuide: `
LAYOUT: Brutaliste Digital
- Hero: Texte MASSIF en overlay sur l'image avec mix-blend-mode: difference ou multiply
- Bordures épaisses (3-4px) sur les éléments clés
- Layouts asymétriques délibérément déséquilibrés
- Un élément "ticker" / marquee horizontal qui défile en boucle
- Elements qui "cassent" hors de leurs conteneurs (negative margin, overflow visible)
- CSS clip-path pour des formes non-rectangulaires
- Texte en outline/stroke pour un des headings`,
    cssGuide: `
CSS:
- Background: #000000 ou #FFFFFF
- Texte: inverse du background
- UN accent unique: #FFE600 jaune, ou #FF0000 rouge, ou #00FF00 vert
- Poids: Extra-Bold 800-900 partout
- ZÉRO border-radius (coins carrés absolument)
- Monospace pour les éléments techniques
- Pas d'ombres douces — seulement box-shadow hard (décalé sans blur)`
  },

  {
    id: 'luxe',
    name: 'Luxe Épuré',
    icon: '◇',
    tagline: 'Hermès · Bottega · Byredo',
    description: 'L\'élégance dans le silence. Espaces extrêmes, typographie fine, zero bruit visuel. Présence totale sans effort apparent.',
    fonts: { heading: 'Cormorant Garamond', body: 'Jost' },
    palette: 'Sable chaud · noir profond · or ou terracotta',
    accent: '#C9A84C',
    suitable: ['joaillerie', 'immobilier prestige', 'mode luxe', 'spa', 'hôtel', 'parfum'],
    layoutGuide: `
LAYOUT: Luxe Épuré
- Hero: Texte centré ultra-minimal, UNE image parfaite en dessous, espace immense
- Sections séparées par 150-200px d'espace vide — le vide EST le design
- Services: liste simple avec thin séparateurs, absolument ZÉRO cards
- Images: pleine largeur ou parfaitement cadrées dans un ratio strict
- Chiffres clés: GRANDS nombres avec label minuscule en dessous
- Navigation: transparent sur fond, links en petites capitales espacées
- Un seul CTA très sobre par section`,
    cssGuide: `
CSS:
- Background: #F8F4EE (sable) ou #1A1815 (brun profond)
- Accent: #C9A84C (or) ou #C17F5B (terracotta)
- Poids: 200-300 pour l'élégance, 400 pour le corps
- letter-spacing headings: +0.1em à +0.2em
- font-variant-numeric: oldstyle-nums pour les chiffres
- Bordures ultra-fines: 0.5-1px
- Transitions: très lentes 0.5-0.8s cubic-bezier(0.25, 0.46, 0.45, 0.94)`
  },

  {
    id: 'kinetic',
    name: 'Agence Dynamique',
    icon: '⟡',
    tagline: 'Énergie · Impact · Résultats',
    description: 'Couleurs fortes, layouts audacieux, énergie contagieuse. Pour les marques qui veulent que les visiteurs AGISSENT.',
    fonts: { heading: 'Bebas Neue', body: 'Inter' },
    palette: 'Couleurs saturées · contraste max · dégradés audacieux',
    accent: '#FF3366',
    suitable: ['agence marketing', 'coach', 'startup', 'événementiel', 'sport', 'e-commerce'],
    layoutGuide: `
LAYOUT: Agence Dynamique
- Hero: Fond couleur unie forte + texte MASSIF (Bebas Neue 15vw) + sous-titre + gros CTA
- Section compteur animé: grands chiffres (clients, projets, années) avec animation count-up au scroll
- Services: blocs couleur alternés (layout zigzag), pas de cards uniformes
- Inclure une section couleur pleine largeur très impactante comme "bande annonce" de la marque
- Éléments en diagonale via transform: skewY(-3deg)
- Testimonials: grandes citations avec le nom et photo cercle`,
    cssGuide: `
CSS:
- Palette: 2-3 couleurs fortes qui claquent ensemble (ex: violet #6B21F4 + corail #FF6B35)
- Poids: Bold 700+ partout sauf body
- Animations CSS: fadeSlide, countUp, hover-lift obligatoires
- border-radius: mixte — certains sharp, d'autres très arrondis (24px)
- Box-shadow pour effet "floating" sur les éléments importants
- Gradient backgrounds sur plusieurs sections`
  },

  {
    id: 'organic',
    name: 'Organique & Artisan',
    icon: '◎',
    tagline: 'Chaleur · Authenticité · Confiance',
    description: 'Humain, chaleureux, fait main. Pour les marques qui vendent une relation avant de vendre un service.',
    fonts: { heading: 'Lora', body: 'Nunito' },
    palette: 'Terres · verts doux · crème · bois',
    accent: '#7A9E7E',
    suitable: ['restaurant', 'traiteur', 'naturopathe', 'artisan', 'ONG', 'coach bien-être'],
    layoutGuide: `
LAYOUT: Organique & Artisan
- Hero: Grande image chaude + headline en Lora italique + sous-titre doux
- Séparateurs de sections: formes ondulées SVG (wave) entre les blocs
- À propos: format "histoire personnelle" avec timeline ou récit chronologique
- Services: icônes Unicode créatives + description courte + fond légèrement coloré
- Témoignages: cartes très arrondies avec initiales en cercle coloré
- Galerie: grille masonry irrégulière avec gaps de tailles différentes`,
    cssGuide: `
CSS:
- Couleurs: terracotta #C17F5B, sauge #87A98B, crème #F5ECD7, vert foncé #2D4A3E
- border-radius: 16-24px partout (formes douces)
- Textures: gradient CSS subtil en background (pas de bruit)
- Ombres: douces, très légèrement colorées (pas grises)
- Inter-sections: alternance de backgrounds crème / blanc / vert très pâle`
  },

  {
    id: 'tech',
    name: 'Tech Précision',
    icon: '◈',
    tagline: 'SaaS · B2B · Conversion',
    description: 'Clair, confiant, orienté conversion. Pour les produits techniques qui doivent gagner la confiance en 3 secondes.',
    fonts: { heading: 'Plus Jakarta Sans', body: 'Inter' },
    palette: 'Nuit profonde · bleu électrique · blanc',
    accent: '#0066FF',
    suitable: ['SaaS', 'logiciel', 'agence tech', 'consultant IT', 'fintech', 'data'],
    layoutGuide: `
LAYOUT: Tech Précision
- Hero: Centré, proposition de valeur claire en 10 mots max, 2 CTA (primaire + secondaire)
- "Trusted by": bandeau logos clients (utiliser noms connus en texte stylisé)
- Features: grille asymétrique (certains blocs plus grands), avec icônes SVG inline
- Statistiques: grands chiffres avec micro-texte explicatif, fond sombre
- Pricing: 3 colonnes avec une en évidence (recommandée)
- Social proof: témoignages avec avatar, nom, titre, entreprise`,
    cssGuide: `
CSS:
- Background: #0A0F1E (navy profond) ou #FAFAFA
- Accent: #0066FF (bleu fort) ou #00D2FF (cyan)
- Glassmorphism: backdrop-filter: blur(12px) + semi-transparent sur les cards
- Effet glow: box-shadow 0 0 40px rgba(0,102,255,0.3) sur éléments accent
- Pattern de fond: points ou grille très subtile en CSS
- Border sur cards: 1px rgba(255,255,255,0.1)`
  }
]

export const INDUSTRIES = [
  'Restaurant / Traiteur',
  'Artisan / Commerce local',
  'Cabinet conseil / Avocat',
  'Immobilier',
  'Santé / Bien-être',
  'Mode / Beauté',
  'Agence créative / Studio',
  'Tech / SaaS / Startup',
  'Événementiel',
  'Architecture / Décoration',
  'Sport / Coaching',
  'Association / ONG',
  'E-commerce',
  'Hôtellerie / Tourisme',
  'Formation / Éducation',
  'Autre'
]

export const TONES = [
  { value: 'premium', label: 'Premium & professionnel' },
  { value: 'friendly', label: 'Chaleureux & accessible' },
  { value: 'bold', label: 'Audacieux & disruptif' },
  { value: 'minimal', label: 'Épuré & minimaliste' },
  { value: 'playful', label: 'Dynamique & fun' },
  { value: 'trustworthy', label: 'Sérieux & rassurant' }
]
