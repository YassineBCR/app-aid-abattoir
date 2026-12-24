import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiAlertCircle, FiArrowLeft, FiArrowRight, FiClock, FiCreditCard, FiLoader, FiMail, FiMapPin, FiPhone, FiPlus, FiShoppingCart, FiTrash2, FiUser
} from "react-icons/fi";
import BarrePublique from "../components/BarrePublique";
import { useDarkMode } from "../contexts/DarkModeContext";
import { useNotification } from "../contexts/NotificationContext";
import { useSession } from "../contexts/SessionContext";
import { appelerApi } from "../lib/api";
import { euros, formatJour, heure, nomDuCreneau, nomDuJour, telephoneValide } from "../lib/outils";
import { exiger, rpc, supabase } from "../lib/supabase";

const customStyles = `
  @keyframes blob { 0% { transform: translate(0px, 0px) scale(1); } 33% { transform: translate(30px, -50px) scale(1.1); } 66% { transform: translate(-20px, 20px) scale(0.9); } 100% { transform: translate(0px, 0px) scale(1); } }
  .animate-blob { animation: blob 7s infinite; }
    .input-field { width: 100%; padding: 12px 12px 12px 40px; border-radius: 12px; outline: none; transition: all 0.2s; border-width: 2px; }
  .input-field { background-color: #f8fafc; border-color: #e2e8f0; color: #1e293b; }
  .input-field:focus { border-color: #22c55e; box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.1); background-color: #ffffff; }
  .dark .input-field { background-color: #0f172a; border-color: #334155; color: #f1f5f9; }
  .dark .input-field:focus { border-color: #4ade80; box-shadow: 0 0 0 3px rgba(74, 222, 128, 0.2); }
`;

const BlobBackground = () => (
  <div className="fixed inset-0 overflow-hidden pointer-events-none -z-10">
    <div className="absolute top-0 -left-4 w-72 h-72 bg-purple-500/30 rounded-full mix-blend-multiply filter blur-3xl opacity-30 animate-blob"></div>
    <div className="absolute top-0 -right-4 w-72 h-72 bg-emerald-500/30 rounded-full mix-blend-multiply filter blur-3xl opacity-30 animate-blob animation-delay-2000"></div>
  </div>
);

const FORMULAIRE = { first_name: "", last_name: "", phone: "", email: "", sacrifice_name: "" };

export default function Reservation() {
  const navigate = useNavigate();
  const { darkMode } = useDarkMode();
  const { showNotification } = useNotification();
  const { utilisateur, role, parametres } = useSession();

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [addingToCart, setAddingToCart] = useState(false);
  const [paying, setPaying] = useState(false);

  const [creneaux, setCreneaux] = useState([]);
  const [jours, setJours] = useState([]);
  const [tarifs, setTarifs] = useState([]);
  const [form, setForm] = useState({ ...FORMULAIRE, email: utilisateur.email });
  const [categorie, setCategorie] = useState(null);
  const [selectedCreneau, setSelectedCreneau] = useState(null);

  const [panier, setPanier] = useState([]);
  const [resteMs, setResteMs] = useState(null);

  // Le panier affiché est toujours celui de la base : il survit à un rechargement ou à un autre appareil
  const chargerPanier = useCallback(async () => {
    const lignes = await exiger(supabase.from("commandes")
      .select("*, creneaux_horaires(date, heure_debut)")
      .eq("client_id", utilisateur.id).eq("statut", "en_attente")
      .gt("expire_le", new Date().toISOString()).order("ticket_num"));
    setPanier(lignes);
    return lignes;
  }, [utilisateur.id]);

  const chargerCreneaux = useCallback(async () => {
    const lignes = await rpc("get_creneaux_public");
    setCreneaux(lignes);
    setSelectedCreneau((choisi) => lignes.find((c) => c.id === choisi?.id && c.places_restantes > 0) ?? null);
  }, []);

  useEffect(() => {
    const charger = async () => {
      try {
        const [listeJours, listeTarifs, lignes] = await Promise.all([
          exiger(supabase.from("jours_fete").select("*")),
          exiger(supabase.from("tarifs").select("*").order("prix_cents")),
          chargerPanier(),
          chargerCreneaux(),
        ]);
        setJours(listeJours);
        setTarifs(listeTarifs);
        setCategorie((c) => c ?? listeTarifs[0]?.categorie ?? null);
        if (lignes.length > 0) {
          setForm((f) => ({ ...f, first_name: lignes[0].contact_first_name, last_name: lignes[0].contact_last_name, phone: lignes[0].contact_phone }));
        }
      } catch (erreur) {
        console.error(erreur);
        showNotification("Les créneaux n'ont pas pu être chargés. Rechargez la page.", "error");
      } finally {
        setLoading(false);
      }
    };
    charger();
  }, [chargerPanier, chargerCreneaux, showNotification]);

  const selectedTarif = tarifs.find((t) => t.categorie === categorie);
  const acompte = selectedTarif && Math.min(selectedTarif.acompte_cents, selectedTarif.prix_cents);

  const groupedCreneaux = useMemo(() => {
    const groupes = new Map();
    for (const c of creneaux) {
      if (!groupes.has(c.date)) groupes.set(c.date, []);
      groupes.get(c.date).push(c);
    }
    return [...groupes].map(([date, slots]) => ({ date, slots, label: nomDuJour(jours, date) }));
  }, [creneaux, jours]);

  const expireLe = panier[0]?.expire_le;
  useEffect(() => {
    if (!expireLe) return undefined;
    const suivre = () => {
      const reste = new Date(expireLe) - Date.now();
      setResteMs(Math.max(0, reste));
      if (reste > 0) return;
      clearInterval(minuterie);
      setPanier([]);
      setStep(1);
      showNotification("Le temps est écoulé : les places de votre panier ont été libérées.", "error");
      chargerCreneaux().catch(console.error);
    };
    const minuterie = setInterval(suivre, 1000);
    return () => clearInterval(minuterie);
  }, [expireLe, showNotification, chargerCreneaux]);
  const secondes = Math.floor((resteMs ?? 0) / 1000);
  const timeLeft = resteMs === null ? "--:--" : `${String(Math.floor(secondes / 60)).padStart(2, "0")}:${String(secondes % 60).padStart(2, "0")}`;

  const handleNext = () => {
    if (step === 1) {
      if (!form.first_name.trim() || !form.last_name.trim() || !form.phone.trim() || !form.sacrifice_name.trim()) {
        return showNotification("Veuillez remplir tous les champs.", "error");
      }
      if (!telephoneValide(form.phone)) {
        return showNotification("Numéro de téléphone invalide. Exemple : 06 12 34 56 78.", "error");
      }
      if (!selectedTarif) return showNotification("Choisissez une catégorie.", "error");
      return setStep(2);
    }
    if (!selectedCreneau) return showNotification("Veuillez choisir un créneau.", "error");
    return setStep(3);
  };
  const handleBack = () => setStep((s) => Math.max(1, s - 1));

  const ajouterAuPanier = async () => {
    setAddingToCart(true);
    try {
      await rpc("panier_ajouter", {
        p_creneau_id: selectedCreneau.id, p_categorie: categorie, p_prenom: form.first_name, p_nom: form.last_name,
        p_tel: form.phone, p_sacrifice_name: form.sacrifice_name,
      });
      showNotification("Place ajoutée au panier.", "success");
      setForm((f) => ({ ...f, sacrifice_name: "" }));
      setSelectedCreneau(null);
      setStep(1);
    } catch (erreur) {
      showNotification(erreur.message, "error");
    }
    await Promise.all([chargerPanier(), chargerCreneaux()]).catch(console.error);
    setAddingToCart(false);
  };

  const retirerDuPanier = async (id) => {
    try {
      await rpc("panier_retirer", { p_commande_id: id });
    } catch (erreur) {
      showNotification(erreur.message, "error");
    }
    await Promise.all([chargerPanier(), chargerCreneaux()]).catch(console.error);
  };

  const validerPanierEtPayer = async () => {
    setPaying(true);
    try {
      const { url } = await appelerApi("create-checkout-session", { type: "web" });
      window.location.assign(url);
    } catch (erreur) {
      showNotification(erreur.message, "error");
      setPaying(false);
      chargerPanier().catch(console.error);
    }
  };

  if (!parametres) return null;
  // L'administrateur peut tester le parcours avant l'ouverture
  const ouverture = parametres.date_ouverture && new Date(parametres.date_ouverture) > new Date() ? new Date(parametres.date_ouverture) : null;
  const ouvert = parametres.ventes_ouvertes || role === "admin_global";

  // ── Page de clôture des réservations ──────────────────────────────────────
  if (!ouvert) {
    return (
      <div className={`min-h-screen font-sans transition-colors duration-500 ${darkMode ? 'dark bg-slate-900 text-white' : 'bg-slate-50 text-slate-800'}`}>
        <style>{customStyles}</style>
        <BlobBackground />

        <BarrePublique />

        {/* Message principal */}
        <div className="min-h-screen flex items-center justify-center px-6 pt-20">
          <div className="max-w-lg w-full text-center">

            {/* Icône */}
            <div className="w-24 h-24 mx-auto mb-8 rounded-full bg-gradient-to-br from-orange-400 to-red-500 flex items-center justify-center shadow-2xl shadow-orange-500/30">
              <FiClock className="text-white text-4xl" />
            </div>

            {/* Titre */}
            <h1 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white mb-4 leading-tight">
              Réservations en ligne
              <span className="block text-orange-500 mt-1">{ouverture ? "bientôt ouvertes" : "fermées"}</span>
            </h1>

            <p className="text-slate-500 dark:text-slate-400 text-lg mb-10 leading-relaxed">
              {ouverture
                ? <>Ouverture le {ouverture.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}.</>
                : <>Les réservations en ligne sont fermées pour le moment.</>}<br />
              Vous pouvez réserver votre place <strong className="text-slate-700 dark:text-slate-200">sur place</strong> ou par <strong className="text-slate-700 dark:text-slate-200">téléphone</strong>.
            </p>

            {/* Cartes contact */}
            <div className="space-y-4 mb-10">
              <a
                href={`https://maps.google.com/?q=${encodeURIComponent(parametres.adresse || "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-4 p-5 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all group text-left"
              >
                <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 flex items-center justify-center flex-shrink-0 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                  <FiMapPin className="text-xl" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-0.5">Adresse</p>
                  <p className="font-bold text-slate-800 dark:text-white">{parametres.adresse}</p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{parametres.horaires}</p>
                </div>
              </a>

              <a
                href={`tel:${(parametres.telephone || "").replace(/\s/g, "")}`}
                className="flex items-center gap-4 p-5 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all group text-left"
              >
                <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-500/20 text-blue-600 flex items-center justify-center flex-shrink-0 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                  <FiPhone className="text-xl" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-0.5">Téléphone</p>
                  <p className="font-bold text-slate-800 dark:text-white text-xl tracking-wide">{parametres.telephone}</p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Appuyez pour appeler</p>
                </div>
              </a>
            </div>

            <button
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-2 px-8 py-3.5 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold rounded-2xl shadow-lg shadow-emerald-500/30 hover:shadow-xl hover:-translate-y-0.5 transition-all"
            >
              <FiArrowLeft /> Retour à l'accueil
            </button>

          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen font-sans transition-colors duration-500 pb-32 md:pb-20 ${darkMode ? 'dark bg-slate-900 text-white' : 'bg-slate-50 text-slate-800'}`}>
      <style>{customStyles}</style>
      <BlobBackground />
      <BarrePublique />

      <main className="pt-32 px-4 md:px-6">
        <div className="max-w-6xl mx-auto">
            <div className="text-center mb-10"><h1 className="text-3xl md:text-5xl font-black mb-2">Réservation</h1></div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 bg-white dark:bg-slate-800 rounded-3xl shadow-xl border border-slate-200 dark:border-slate-700 p-6 md:p-10 min-h-[400px]">
                    {loading ? (
                        <div className="flex justify-center items-center h-64"><FiLoader className="w-8 h-8 animate-spin text-green-500" /></div>
                    ) : (
                        <>
                            {step === 1 && (
                                <div className="space-y-6 animate-fade-in">
                                    <h2 className="text-2xl font-bold flex items-center gap-2"><span className="bg-green-100 text-green-600 w-8 h-8 rounded-full flex items-center justify-center text-sm">1</span> Vos Coordonnées</h2>
                                    <div className="grid gap-6 md:grid-cols-2">
                                        <div className="relative"><FiUser className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" /><input className="input-field" placeholder="Prénom" value={form.first_name} onChange={e => setForm({...form, first_name: e.target.value})} /></div>
                                        <div className="relative"><FiUser className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" /><input className="input-field" placeholder="Nom" value={form.last_name} onChange={e => setForm({...form, last_name: e.target.value})} /></div>
                                        <div className="relative"><FiPhone className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" /><input type="tel" className="input-field" placeholder="Téléphone (ex: 0612345678)" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
                                        <div className="relative"><FiMail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" /><input type="email" className="input-field opacity-60 cursor-not-allowed" placeholder="Email" value={form.email} disabled /></div>
                                        <div className="relative sm:col-span-2"><FiMapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" /><input className="input-field border-green-300 dark:border-green-700/50 bg-green-50/30 dark:bg-green-900/10" placeholder="Nom pour le sacrifice (ex: Famille X...)" value={form.sacrifice_name} onChange={e => setForm({...form, sacrifice_name: e.target.value})} /></div>
                                    </div>
                                    
                                    <fieldset>
                                        <legend className="font-bold mb-3">Catégorie de l'agneau</legend>
                                        <div className="grid gap-3 sm:grid-cols-3">
                                            {tarifs.map((t) => (
                                                <label key={t.categorie} className={`p-4 rounded-2xl border-2 cursor-pointer transition-colors ${categorie === t.categorie ? 'border-green-500 bg-green-50 dark:bg-green-900/20' : 'border-slate-200 dark:border-slate-700'}`}>
                                                    <input type="radio" name="categorie" className="sr-only peer" value={t.categorie} checked={categorie === t.categorie} onChange={() => setCategorie(t.categorie)} />
                                                    <span className="block font-bold peer-focus-visible:underline">{t.nom}</span>
                                                    <span className="block text-2xl font-black text-green-700 dark:text-green-400">{euros(t.prix_cents)}</span>
                                                    <span className="block text-xs text-slate-500 dark:text-slate-400">Acompte en ligne : {euros(t.acompte_cents)}</span>
                                                    {t.description && <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">{t.description}</span>}
                                                </label>
                                            ))}
                                        </div>
                                    </fieldset>

                                    <div className="mt-8">
                                        <div className="flex-1 w-full bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-6 text-amber-900 dark:text-amber-200">
                                            <h3 className="text-lg font-black mb-4 flex items-center gap-2"><FiAlertCircle /> Informations importantes</h3>
                                            <div className="space-y-4 text-sm">
                                                <div>
                                                    <p className="font-bold">En cas de retard ?</p>
                                                    <p>Les horaires de passage sont donnés à titre indicatif et nous ne pouvons nous tenir responsables en cas de retard lors du sacrifice.</p>
                                                </div>
                                                <div>
                                                    <p className="font-bold">En cas d'absence ?</p>
                                                    <p>En cas d'absence lors du sacrifice, il devra être effectué en votre absence et nous ne pouvons nous tenir responsables.</p>
                                                </div>
                                                <div>
                                                    <p className="font-bold">En cas de saisie ?</p>
                                                    <p>En cas de saisies par les services vétérinaires :</p>
                                                    <ul className="list-disc pl-5 mt-1 space-y-1">
                                                        <li>Lors d'une saisie partielle (cœur, foie, abats, etc...) : Aucun remboursement ni dédommagement ne pourra être demandé.</li>
                                                        <li>En cas de saisie totale : Un remplacement à l'identique sera proposé, aucun remboursement ne pourra être demandé.</li>
                                                    </ul>
                                                </div>
                                                <div>
                                                    <p className="font-bold">En cas d'annulation ?</p>
                                                    <p>Aucun remboursement ne pourra être effectué.</p>
                                                </div>
                                                <div>
                                                    <p className="font-bold">Après le bouclage de l'agneau ?</p>
                                                    <p>Aucun échange ou modification ne pourra être effectué.</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex justify-end mt-10 pt-6 border-t border-slate-100 dark:border-slate-700">
                                        <button onClick={handleNext} className="flex items-center gap-2 px-8 py-3 bg-green-500 hover:bg-green-600 text-white rounded-xl font-bold shadow-lg hover:scale-105 transition-all">
                                            {panier.length === 0 ? "Suivant" : "Ajouter une autre place"} <FiArrowRight />
                                        </button>
                                    </div>
                                </div>
                            )}
                            {step === 2 && (
                                <div className="space-y-8 animate-fade-in">
                                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-4">
                                        <h3 className="text-2xl font-bold flex items-center gap-2"><span className="bg-green-100 text-green-600 w-8 h-8 rounded-full flex items-center justify-center text-sm">2</span> Créneau de passage (à titre indicatif)</h3>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                        {groupedCreneaux.map((group) => (
                                            <div key={group.date} className="space-y-4">
                                                <div className="bg-gradient-to-r from-emerald-500 to-green-600 text-white p-4 rounded-2xl text-center shadow-md">
                                                    <h4 className="text-xl font-black uppercase tracking-wider">{group.label}</h4>
                                                    <p className="text-xs font-medium opacity-90 mt-1">{formatJour(group.date)}</p>
                                                </div>
                                                <div className="grid grid-cols-1 gap-3">
                                                    {group.slots.map((c) => {
                                                        const isFull = c.places_restantes <= 0;
                                                        const isSelected = selectedCreneau?.id === c.id;
                                                        return (
                                                            <button key={c.id} aria-pressed={isSelected} onClick={() => setSelectedCreneau(c)} disabled={isFull} className={`relative p-4 rounded-xl border-2 text-left transition-all duration-200 ${isSelected ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-500 shadow-md ring-2 ring-blue-500/20 translate-x-1' : isFull ? 'bg-slate-50 dark:bg-slate-900 border-slate-100 dark:border-slate-800 opacity-50 cursor-not-allowed grayscale' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50'}`}>
                                                                <div className="flex justify-between items-center">
                                                                    <div className="flex items-center gap-3">
                                                                        <FiClock className={`text-2xl ${isSelected ? 'text-blue-500' : isFull ? 'text-slate-400' : 'text-emerald-500'}`} />
                                                                        <div>
                                                                            <div className="font-black text-xl leading-tight">{heure(c.heure_debut)}</div>
                                                                            <div className="text-xs text-slate-500">à {heure(c.heure_fin)}</div>
                                                                        </div>
                                                                    </div>
                                                                    <div className="text-right">
                                                                        {isFull ? <span className="bg-red-500 text-white px-2 py-1 rounded text-[10px] font-black uppercase tracking-wider">Complet</span> : <div className={`text-sm font-black ${isSelected ? 'text-blue-600' : 'text-emerald-600'}`}>{c.places_restantes <= 5 ? `Plus que ${c.places_restantes}` : 'Disponible'}</div>}
                                                                    </div>
                                                                </div>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    {creneaux.length === 0 && <p className="text-center text-slate-500 py-10">Aucun créneau n'est ouvert en ligne pour le moment.</p>}
                                    <div className="flex justify-between items-center mt-10 pt-6 border-t border-slate-100 dark:border-slate-700">
                                        <button onClick={handleBack} className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold text-slate-600 hover:bg-slate-100 transition-colors"><FiArrowLeft /> Retour</button>
                                        <button onClick={handleNext} className="flex items-center gap-2 px-8 py-3 bg-green-500 hover:bg-green-600 text-white rounded-xl font-bold shadow-lg hover:scale-105 transition-all">Suivant <FiArrowRight /></button>
                                    </div>
                                </div>
                            )}
                            {step === 3 && (
                                <div className="space-y-6 animate-fade-in">
                                    <h2 className="text-2xl font-bold">Vérification de la place</h2>
                                    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-6 border border-slate-100 dark:border-slate-700 space-y-4">
                                        <div className="flex justify-between items-center pb-4 border-b border-slate-200 dark:border-slate-700">
                                            <div>
                                                <p className="font-bold text-lg">{selectedTarif.nom}, {euros(selectedTarif.prix_cents)}</p>
                                                <p className="text-sm text-slate-500">Pour : <span className="font-bold text-slate-800 dark:text-white">{form.sacrifice_name}</span></p>
                                            </div>
                                        </div>
                                        <div className="flex justify-between items-center pb-4 border-b border-slate-200 dark:border-slate-700">
                                            <div><p className="font-bold text-slate-700 dark:text-slate-200">{selectedCreneau && nomDuCreneau(jours, selectedCreneau)}</p><p className="text-sm text-slate-500">{selectedCreneau && formatJour(selectedCreneau.date)}, heure indicative</p></div>
                                        </div>
                                        <div className="flex justify-between items-center pt-2">
                                            <span className="font-bold text-slate-700 dark:text-slate-300">Acompte à payer :</span>
                                            <span className="text-2xl font-black text-green-600">{euros(acompte)}</span>
                                        </div>
                                    </div>
                                    <p className="text-sm text-slate-500 dark:text-slate-400">Le reste, {euros(selectedTarif.prix_cents - acompte)}, se règle sur place.</p>
                                    <button onClick={ajouterAuPanier} disabled={addingToCart || !selectedCreneau} className="w-full flex items-center justify-center gap-3 px-8 py-4 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl font-bold text-lg hover:scale-[1.02] shadow-xl transition-all">
                                        {addingToCart ? <FiLoader className="animate-spin" /> : <FiPlus />}
                                        {addingToCart ? "Ajout..." : "Ajouter au panier"}
                                    </button>
                                    <div className="flex justify-between items-center mt-10 pt-6 border-t border-slate-100 dark:border-slate-700">
                                        <button onClick={handleBack} className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold text-slate-600 hover:bg-slate-100 transition-colors"><FiArrowLeft /> Retour</button>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>

                <div className={`lg:col-span-1 transition-all duration-500 ${panier.length > 0 ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8 pointer-events-none hidden lg:block'}`}>
                    <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl border-4 border-green-500 dark:border-green-600 overflow-hidden sticky top-32 flex flex-col max-h-[80vh]">
                        <div className="bg-green-500 p-4 text-white flex justify-between items-center shrink-0 shadow-md">
                            <h3 className="font-black text-xl flex items-center gap-2"><FiShoppingCart /> Panier</h3>
                            <div className="bg-red-500 text-white px-3 py-1 rounded-lg font-mono font-bold text-lg flex items-center gap-2 shadow-inner border border-red-400"><FiClock /> {timeLeft}</div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50 dark:bg-slate-900/50">
                            {panier.map((item, index) => (
                                <div key={item.id} className="bg-white dark:bg-slate-800 p-4 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700 relative overflow-hidden">
                                    <div className="absolute -top-3 -left-3 w-8 h-8 bg-slate-900 text-white rounded-full flex items-center justify-center font-black border-2 border-white dark:border-slate-800 z-10">{index + 1}</div>
                                    <button onClick={() => retirerDuPanier(item.id)} aria-label={`Retirer la place ${item.ticket_num}`} className="absolute top-2 right-2 text-red-400 hover:text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 p-2 rounded-lg transition-colors z-10"><FiTrash2 /></button>
                                    <div className="flex items-center justify-between pl-3 pr-8 mb-2">
                                        <p className="font-bold text-slate-800 dark:text-white">Place #{item.ticket_num}</p>
                                        <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded text-xs font-black border border-indigo-200 shadow-sm">Cat. {item.categorie}</span>
                                    </div>
                                    <p className="text-xs text-slate-500 mt-1 pl-3 font-medium">Pour : {item.sacrifice_name}</p>
                                    <p className="text-xs text-slate-500 mt-1 pl-3 mb-3">{nomDuCreneau(jours, item.creneaux_horaires)}</p>
                                    <div className="pt-2 border-t border-slate-100 flex justify-between items-center pl-3">
                                        <span className="text-xs font-bold text-slate-400 uppercase">Acompte:</span>
                                        <span className="font-black text-green-600">{euros(item.acompte_cents)}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="p-4 bg-white dark:bg-slate-800 border-t border-slate-200 shrink-0">
                            <div className="flex justify-between items-end mb-4">
                                <span className="font-bold text-slate-500">Total :</span>
                                <span className="text-3xl font-black text-green-600">{euros(panier.reduce((total, item) => total + item.acompte_cents, 0))}</span>
                            </div>
                            <button onClick={validerPanierEtPayer} disabled={paying} className="w-full flex items-center justify-center gap-2 py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-xl font-bold text-lg shadow-lg hover:scale-[1.02] transition-all">
                                {paying ? <FiLoader className="animate-spin" /> : <FiCreditCard />} Payer {panier.length} place(s)
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
      </main>
    </div>
  );
}