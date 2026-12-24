import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FiArrowRight, FiCheck, FiClock, FiHeart, FiPlay, FiShield, FiX } from "react-icons/fi";
import BarrePublique from "../components/BarrePublique";
import PiedDePage from "../components/PiedDePage";
import { useSession } from "../contexts/SessionContext";
import { 
  FaStarAndCrescent, 
  FaHandsPraying, 
  FaScaleBalanced, 
  FaUsers, 
  FaCalendarCheck, 
  FaMosque, 
  FaCertificate,
  FaStar 
} from "react-icons/fa6";

// --- IMPORT DES IMAGES (Mettez vos images dans src/assets/) ---
import img1 from "../assets/1.webp";
import img2 from "../assets/2.webp";
import img3 from "../assets/3.webp";
import img4 from "../assets/4.webp";
import img5 from "../assets/5.webp";
import img6 from "../assets/6.webp"; 

/* --- CONFIGURATION DU CARROUSEL (IMAGES + FAITS) --- */
const carouselData = [
  {
    image: img1,
    top: { icon: FaCalendarCheck, title: null, sub: "D'expérience", color: "bg-blue-500" },
    bottom: { icon: FaCertificate, title: "Premium", sub: "Service Qualité", color: "bg-orange-500" }
  },
  {
    image: img2,
    top: { icon: FaMosque, title: "+10 000", sub: "Sacrifices réalisés", color: "bg-emerald-600" },
    bottom: { icon: FiCheck, title: "Certifié", sub: "Validé DDPP", color: "bg-green-500" }
  },
  {
    image: img3,
    top: { icon: FaUsers, title: "Familial", sub: "Ambiance conviviale", color: "bg-purple-500" },
    bottom: { icon: FaHandsPraying, title: "Respect", sub: "Rite Prophétique", color: "bg-teal-500" }
  },
  {
    image: img4,
    top: { icon: FaStar, title: "4.9/5", sub: "Satisfaction Client", color: "bg-yellow-500" },
    bottom: { icon: FiShield, title: "Sécurité", sub: "Normes Hygiène", color: "bg-red-500" }
  },
  {
    image: img5,
    top: { icon: FaScaleBalanced, title: "Équitable", sub: "Juste Prix", color: "bg-indigo-500" },
    bottom: { icon: FiHeart, title: "Solidaire", sub: "Partage & Don", color: "bg-pink-500" }
  }
];

/* --- CONFIGURATION GALERIE SIMPLE (POUR LA LOGIQUE INTERNE) --- */

/* --- STYLE CSS PERSONNALISÉ --- */
const customStyles = `
  /* ANIMATIONS */
  @keyframes float {
    0% { transform: translateY(0px); }
    50% { transform: translateY(-20px); }
    100% { transform: translateY(0px); }
  }
  @keyframes blob {
    0% { transform: translate(0px, 0px) scale(1); }
    33% { transform: translate(30px, -50px) scale(1.1); }
    66% { transform: translate(-20px, 20px) scale(0.9); }
    100% { transform: translate(0px, 0px) scale(1); }
  }
  
  /* Animations d'entrée pour les cartes */
  @keyframes slideInLeft {
    from { opacity: 0; transform: translateX(-20px); }
    to { opacity: 1; transform: translateX(0); }
  }
  @keyframes slideInRight {
    from { opacity: 0; transform: translateX(20px); }
    to { opacity: 1; transform: translateX(0); }
  }

  .animate-float { animation: float 6s ease-in-out infinite; }
  .animate-blob { animation: blob 7s infinite; }
  
  .animate-slide-left { animation: slideInLeft 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) forwards; }
  .animate-slide-right { animation: slideInRight 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) forwards; }
  

  /* GLASSMORPHISM */
  .glass-panel {
    background: rgba(255, 255, 255, 0.05);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    border: 1px solid rgba(255, 255, 255, 0.1);
  }
  .glass-card-hover:hover {
    background: rgba(255, 255, 255, 0.1);
    box-shadow: 0 8px 32px 0 rgba(31, 38, 135, 0.15);
    border-color: rgba(255, 255, 255, 0.2);
    transform: translateY(-5px);
  }
`;

// --- COMPOSANTS UI ---

const BlobBackground = () => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none">
    <div className="absolute top-0 -left-4 w-72 h-72 bg-purple-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-blob"></div>
    <div className="absolute top-0 -right-4 w-72 h-72 bg-emerald-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-blob animation-delay-2000"></div>
    <div className="absolute -bottom-8 left-20 w-72 h-72 bg-teal-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-blob animation-delay-4000"></div>
  </div>
);

const ConceptCard = ({ Icon, title, description, index }) => (
  <div 
    className="group relative glass-panel p-8 rounded-3xl transition-all duration-500 glass-card-hover overflow-hidden"
    style={{ animationDelay: `${index * 150}ms` }}
  >
    <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-green-400/20 to-transparent rounded-bl-full -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
    
    <div className="relative z-10">
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-green-500 to-emerald-700 flex items-center justify-center text-white text-3xl shadow-lg shadow-green-500/30 mb-6 group-hover:scale-110 transition-transform duration-300">
        <Icon />
      </div>
      <h3 className="text-xl font-bold text-slate-800 dark:text-white mb-3 group-hover:text-green-600 dark:group-hover:text-green-400 transition-colors">
        {title}
      </h3>
      <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
        {description}
      </p>
    </div>
  </div>
);

const StatCard = ({ Icon, number, label, suffix = "" }) => (
  <div className="text-center group">
    <div className="relative inline-block">
        <div className="absolute inset-0 bg-green-500 blur-2xl opacity-0 group-hover:opacity-20 transition-opacity duration-500"></div>
        <Icon className="text-5xl mb-4 text-green-600 dark:text-green-400 relative z-10 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" />
    </div>
    <h2 className="text-4xl md:text-5xl font-black text-slate-800 dark:text-white mb-1 tracking-tight">
      {number.toLocaleString()}<span className="text-green-500">{suffix}</span>
    </h2>
    <p className="text-slate-500 dark:text-slate-400 font-medium text-sm uppercase tracking-widest">{label}</p>
  </div>
);

const CountdownUnit = ({ value, label }) => (
  <div className="flex flex-col items-center glass-panel px-4 py-3 rounded-xl min-w-[80px]">
    <span className="text-3xl font-bold text-white font-mono">{String(value).padStart(2, '0')}</span>
    <span className="text-[10px] uppercase tracking-widest text-green-200 mt-1">{label}</span>
  </div>
);

function useCompteARebours(date) {
  const cible = date ? new Date(date).getTime() : null;
  const [maintenant, setMaintenant] = useState(() => Date.now());
  const reste = cible ? Math.max(0, cible - maintenant) : 0;
  const actif = reste > 0;
  useEffect(() => {
    if (!actif) return undefined;
    const minuterie = setInterval(() => setMaintenant(Date.now()), 1000);
    return () => clearInterval(minuterie);
  }, [actif]);
  return actif && {
    days: Math.floor(reste / 86400000),
    hours: Math.floor(reste / 3600000) % 24,
    minutes: Math.floor(reste / 60000) % 60,
    seconds: Math.floor(reste / 1000) % 60,
  };
}

export default function Home() {
  const { parametres, estStaff } = useSession();
  const [showVideoPopup, setShowVideoPopup] = useState(false);
  const [avancement, setAvancement] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const statsRef = useRef(null);

  const ouvert = parametres?.ventes_ouvertes;
  const countdown = useCompteARebours(ouvert ? null : parametres?.date_ouverture);
  const annees = parametres?.annees_experience ?? 10;
  const stats = {
    families: Math.floor(10000 * avancement), years: Math.floor(annees * avancement),
    sacrifices: Math.floor(10000 * avancement), satisfaction: Math.floor(100 * avancement),
  };

  useEffect(() => {
    // Pas d'animation pour les personnes qui les ont désactivées sur leur appareil
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const galerie = calme ? null : setInterval(() => setCurrentIndex((i) => (i + 1) % carouselData.length), 3500);
    let compteur;
    const observer = new IntersectionObserver(([entree]) => {
      if (!entree.isIntersecting) return;
      observer.disconnect();
      if (calme) return setAvancement(1);
      const debut = performance.now();
      compteur = setInterval(() => {
        const progres = Math.min(1, (performance.now() - debut) / 2000);
        setAvancement(1 - (1 - progres) ** 3);
        if (progres === 1) clearInterval(compteur);
      }, 33);
    }, { threshold: 0.3 });
    observer.observe(statsRef.current);
    return () => {
      clearInterval(galerie);
      clearInterval(compteur);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!showVideoPopup) return undefined;
    const fermer = (e) => { if (e.key === "Escape") setShowVideoPopup(false); };
    document.addEventListener("keydown", fermer);
    return () => document.removeEventListener("keydown", fermer);
  }, [showVideoPopup]);

  // Helper pour obtenir les données actuelles
  const currentData = carouselData[currentIndex];

  return (
    <div className="min-h-screen font-sans selection:bg-green-500 selection:text-white bg-slate-50 dark:bg-slate-900 transition-colors duration-500 overflow-x-hidden">
      <style>{customStyles}</style>

      <BarrePublique transparente />

      {/* --- HERO SECTION --- */}
      <section className="relative min-h-screen flex items-center pt-24 pb-20 overflow-hidden">
        <div className="absolute inset-0 bg-slate-900">
             <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-green-900 to-slate-900 opacity-80"></div>
             <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-emerald-500/30 rounded-full mix-blend-screen filter blur-[100px] animate-blob"></div>
             <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-blue-600/20 rounded-full mix-blend-screen filter blur-[100px] animate-blob animation-delay-2000"></div>
             <div className="absolute top-[20%] right-[30%] w-[300px] h-[300px] bg-purple-500/20 rounded-full mix-blend-screen filter blur-[80px] animate-blob animation-delay-4000"></div>
             <div className="absolute inset-0 bg-[url('/static/images/grid.svg')] bg-center [mask-image:linear-gradient(180deg,white,rgba(255,255,255,0))] opacity-20"></div>
        </div>

        <div className="container max-w-7xl mx-auto px-6 relative z-10">
          {/* ORDRE MOBILE CORRIGÉ: flex-col et non flex-col-reverse */}
          <div className="flex flex-col lg:flex-row items-center gap-12 lg:gap-20">
            
            {/* Colonne Texte */}
            <div className="w-full lg:w-1/2 space-y-8 text-center lg:text-left animate-fade-in-up">
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass-panel border-green-500/30">
                    <span className="relative flex h-3 w-3"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span><span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span></span>
                    <span className="text-green-300 text-xs font-bold uppercase tracking-wider">{parametres?.titre_evenement} : {ouvert ? "réservations ouvertes" : countdown ? "ouverture prochaine" : "réservations fermées"}</span>
                </div>
                <h1 className="text-5xl lg:text-7xl font-bold text-white leading-[1.1] tracking-tight">L'Aïd al-Adha <br/><span className="text-transparent bg-clip-text bg-gradient-to-r from-green-400 to-emerald-200">Serein & Sacré</span></h1>
                <p className="text-lg text-slate-300 max-w-lg mx-auto lg:mx-0 leading-relaxed">Une solution clé en main respectant strictement le rite et les normes sanitaires. Réservez votre créneau en toute tranquillité.</p>

                {countdown && <div className="pt-2" role="timer">
                    <p className="text-green-400 font-bold text-sm uppercase tracking-widest mb-3 text-center lg:text-left">
                        Ouverture des réservations dans :
                    </p>
                    <div className="flex justify-center lg:justify-start gap-3">
                        <CountdownUnit value={countdown.days} label="Jours" />
                        <CountdownUnit value={countdown.hours} label="Heures" />
                        <CountdownUnit value={countdown.minutes} label="Min" />
                        <CountdownUnit value={countdown.seconds} label="Sec" />
                    </div>
                </div>}

                <div className="flex flex-col sm:flex-row items-center gap-4 justify-center lg:justify-start pt-4">
                    <Link
                        to={estStaff ? "/dashboard" : "/reservation"}
                        className="group relative px-8 py-4 bg-gradient-to-r from-green-500 to-emerald-600 rounded-2xl font-bold text-white shadow-lg shadow-green-500/25 hover:shadow-green-500/50 hover:scale-105 transition-all duration-300 w-full sm:w-auto overflow-hidden"
                    >
                        <div className="absolute inset-0 bg-white/20 group-hover:translate-x-full transition-transform duration-500 ease-out skew-x-12 -translate-x-full"></div>
                        <span className="relative flex items-center justify-center gap-2">{estStaff ? "Tableau de bord" : ouvert ? "Réserver maintenant" : "Comment réserver"} <FiArrowRight /></span>
                    </Link>
                    <button onClick={() => document.getElementById('about').scrollIntoView({ behavior: 'smooth'})} className="px-8 py-4 rounded-2xl font-bold text-white border border-white/20 hover:bg-white/10 transition-all w-full sm:w-auto">En savoir plus</button>
                </div>
            </div>

            {/* --- VISUEL 3D : CADRE PHOTO & FACTS --- */}
            <div className="w-full lg:w-1/2 flex justify-center relative perspective-1000">
                <div className="relative w-full max-w-md animate-float z-10">
                    
                    {/* Lueur d'arrière-plan */}
                    <div className="absolute inset-0 bg-gradient-to-tr from-green-500 to-emerald-300 rounded-[2rem] rotate-3 opacity-30 blur-2xl"></div>

                    {/* Cadre Photo Modern Glassmorphism */}
                    <div className="relative z-10 bg-slate-900/40 backdrop-blur-xl rounded-[2rem] border-2 border-white/20 shadow-2xl overflow-hidden p-2">
                        
                        {/* Conteneur Image avec Ratio Vertical */}
                        <div className="relative aspect-[4/5] w-full rounded-[1.5rem] overflow-hidden bg-slate-800">
                            {carouselData.map((item, index) => (
                                <img 
                                  key={index}
                                  src={item.image} 
                                  className={`absolute inset-0 w-full h-full object-cover transition-all duration-1000 ease-in-out ${
                                      index === currentIndex ? 'opacity-100 scale-100' : 'opacity-0 scale-110'
                                  }`}
                                  alt={`Galerie ${index}`}
                                  onError={(e) => { e.target.style.display = 'none'; }}
                                />
                            ))}
                            
                            {/* Overlay Texte */}
                            <div className="absolute inset-x-0 bottom-0 p-6 bg-gradient-to-t from-black/90 via-black/50 to-transparent">
                                <p className="text-white font-bold text-lg drop-shadow-md">Souvenirs de l'Aïd</p>
                                <p className="text-green-300 text-sm font-medium">Moments partagés</p>
                            </div>
                        </div>

                    </div>
                    
                    {/* Cartes Flottantes (DYNAMIQUES AVEC CLÉ POUR ANIMATION) */}
                    <div key={currentIndex} className="absolute inset-0 pointer-events-none z-20">
                        {/* Carte Haut Gauche */}
                        <div className="absolute top-12 -left-8 glass-panel p-4 rounded-2xl flex items-center gap-3 animate-slide-left shadow-lg bg-slate-900/40 backdrop-blur-md border border-white/10">
                            <div className={`${currentData.top.color} p-2.5 rounded-xl text-white shadow-lg`}>
                                <currentData.top.icon className="text-lg" />
                            </div>
                            <div>
                                <p className="text-[10px] text-slate-300 uppercase tracking-wider font-semibold">{currentData.top.sub}</p>
                                <p className="text-white font-bold text-sm leading-tight">{currentData.top.title ?? `${annees} ans`}</p>
                            </div>
                        </div>

                        {/* Carte Bas Droite */}
                        <div className="absolute bottom-20 -right-6 glass-panel p-4 rounded-2xl flex items-center gap-3 animate-slide-right shadow-lg bg-slate-900/40 backdrop-blur-md border border-white/10">
                            <div className={`${currentData.bottom.color} p-2.5 rounded-xl text-white shadow-lg`}>
                                <currentData.bottom.icon className="text-lg" />
                            </div>
                            <div>
                                <p className="text-[10px] text-slate-300 uppercase tracking-wider font-semibold">{currentData.bottom.sub}</p>
                                <p className="text-white font-bold text-sm leading-tight">{currentData.bottom.title}</p>
                            </div>
                        </div>
                    </div>

                </div>
            </div>

          </div>
        </div>
      </section>

      {/* --- CONCEPT SECTION --- */}
      <section id="about" className="py-24 px-6 relative bg-white dark:bg-slate-900 transition-colors">
        <BlobBackground />
        <div className="container max-w-7xl mx-auto relative z-10">
          <div className="text-center mb-20 max-w-3xl mx-auto space-y-4">
            <h2 className="text-base font-bold text-green-600 dark:text-green-400 uppercase tracking-widest">Pourquoi nous choisir ?</h2>
            <h3 className="text-4xl md:text-5xl font-black text-slate-900 dark:text-white">L'Excellence du Service</h3>
            <p className="text-lg text-slate-600 dark:text-slate-400">Nous avons repensé l'expérience de l'Aïd pour allier tradition prophétique et confort moderne.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <ConceptCard index={1} Icon={FaStarAndCrescent} title="Respect du Rite" description="Sacrifice réalisé strictement selon le rite musulman par des sacrificateurs agréés par la Grande Mosquée." />
            <ConceptCard index={2} Icon={FaHandsPraying} title="Confort Familial" description="Des espaces d'attente aménagés, des écrans de suivi et une organisation fluide pour éviter l'attente." />
            <ConceptCard index={3} Icon={FaScaleBalanced} title="Traçabilité Totale" description="Chaque bête est identifiée. Suivez votre commande de la réservation jusqu'au retrait via l'application." />
          </div>
        </div>
      </section>

      {/* --- STATS SECTION --- */}
      <section ref={statsRef} className="py-24 bg-slate-50 dark:bg-slate-800/50 border-y border-slate-200 dark:border-slate-700/50">
        <div className="container max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-12 lg:gap-8">
            <StatCard Icon={FaUsers} number={stats.families} label="Familles" suffix="+" />
            <StatCard Icon={FaCalendarCheck} number={stats.years} label="Ans d'expérience" />
            <StatCard Icon={FaMosque} number={stats.sacrifices} label="Sacrifices" suffix="+" />
            <StatCard Icon={FaCertificate} number={stats.satisfaction} label="Satisfaction" suffix="%" />
          </div>
        </div>
      </section>

      {/* --- VIDEO SECTION REVISITÉE (CARTE PREMIUM) --- */}
      <section className="relative py-24 overflow-hidden">
        {/* Background dark */}
        <div className="absolute inset-0 bg-slate-900">
             <div className="absolute inset-0 bg-[url('/static/images/grid.svg')] opacity-10"></div>
             {/* Blobs */}
             <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-green-500/20 rounded-full blur-[120px] pointer-events-none"></div>
        </div>

        <div className="container max-w-7xl mx-auto px-6 relative z-10">
          
          {/* Header Section */}
          <div className="text-center mb-16 space-y-4">
             <h3 className="text-4xl md:text-5xl font-black text-white">
                Immersion au cœur <br/>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-green-400 to-emerald-300">
                  de l'événement
                </span>
             </h3>
             <p className="text-slate-400 max-w-2xl mx-auto">
               Découvrez en images le déroulement de l'Aïd al-Adha à l'abattoir. Transparence, respect et convivialité.
             </p>
          </div>

          {/* Video Card Container */}
          <button type="button" aria-label="Regarder la vidéo" className="block text-left w-full relative max-w-4xl mx-auto group cursor-pointer" onClick={() => setShowVideoPopup(true)}>
             
             {/* Decorative Border / Glow */}
             <div className="absolute -inset-1 bg-gradient-to-r from-green-500 to-teal-500 rounded-3xl blur opacity-30 group-hover:opacity-60 transition duration-500"></div>
             
             {/* The Card */}
             <div className="relative aspect-video bg-slate-800 rounded-3xl overflow-hidden border border-white/10 shadow-2xl">
                
                {/* Thumbnail Image - IMPORTÉ */}
                <img 
                  src={img6} 
                  alt="Video Thumbnail" 
                  className="w-full h-full object-cover transform group-hover:scale-105 transition duration-700 ease-out opacity-80 group-hover:opacity-60"
                />

                {/* Overlay Gradient */}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/90 via-slate-900/20 to-transparent"></div>

                {/* Center Play Button */}
                <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-20 h-20 md:w-24 md:h-24 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center border border-white/30 group-hover:scale-110 transition duration-300 shadow-lg shadow-green-500/20">
                        <FiPlay className="text-3xl md:text-4xl text-white ml-2 group-hover:text-green-400 transition" />
                    </div>
                </div>

                {/* Bottom Info Bar */}
                <div className="absolute bottom-0 inset-x-0 p-6 md:p-8 flex items-end justify-between">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-green-500/20 border border-green-500/30 backdrop-blur-sm mb-3">
                            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
                            <span className="text-xs font-bold text-green-300 uppercase tracking-wide">Reportage Officiel</span>
                        </div>
                        <h4 className="text-xl md:text-3xl font-bold text-white">L'Excellence du Service</h4>
                        <div className="flex items-center gap-2 text-slate-300 text-sm mt-1">
                            <FiClock className="text-green-400" /> <span>03 min 45s</span>
                        </div>
                    </div>
                </div>

             </div>
          </button>

        </div>
      </section>

      {showVideoPopup && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl animate-in fade-in duration-300">
          <div className="relative w-full max-w-5xl aspect-video bg-black rounded-3xl overflow-hidden shadow-2xl ring-1 ring-white/10">
            <button autoFocus aria-label="Fermer la vidéo" onClick={() => setShowVideoPopup(false)} className="absolute top-6 right-6 z-20 p-2 bg-black/50 hover:bg-white/20 text-white rounded-full transition-all hover:rotate-90"><FiX size={24} /></button>
            <iframe className="w-full h-full" src="https://www.youtube.com/embed/Dsf3csUASlc?autoplay=1" title="Le déroulement de l’Aïd à l’abattoir" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen></iframe>
          </div>
        </div>
      )}

      <PiedDePage />
    </div>
  );
}