import { useCallback, useEffect, useRef, useState } from "react";
import { exiger, rpc, supabase, toutCharger } from "../lib/supabase";
import { useNotification } from "../contexts/NotificationContext";
import { useSession } from "../contexts/SessionContext";
import { appelerApi } from "../lib/api";
import { contenuQr } from "../lib/billet";
import { calculerFinances, enCentimes, estLibre, euros, filtreRecherche, heure, lireQrCode, montant as formatMontant, nomDuJour, statutMetier, telechargerCsv } from "../lib/outils";
import { Scanner } from "@yudiel/react-qr-scanner";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { 
  FiSearch, FiCheckCircle, FiCamera, FiX, FiArrowRight, 
  FiList, FiArrowLeft, FiCreditCard, FiDollarSign, FiFileText, FiClock,
  FiTrash2, FiAlertTriangle, FiLock, FiUnlock, FiArchive, FiUser, FiPlus, FiPrinter,
  FiSmartphone, FiRefreshCw, FiCopy, FiExternalLink, FiCheck, FiTag, FiLoader,
  FiTrendingUp, FiMinusCircle, FiInfo, FiDownload, FiDatabase, FiChevronLeft
} from "react-icons/fi";

// ─── Badge moyen de paiement + type mouvement ──────────────────────────────
function MouvementBadge({ tx }) {
  const montant = Number(tx.montant_cents);
  const isNegatif = montant < 0;

  if (isNegatif) {
    return (
      <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-xs font-bold flex items-center gap-1 w-max">
        <FiTrash2 /> Annulation
      </span>
    );
  }

  switch (tx.type_mouvement) {
    case 'fond_caisse':
      return <span className="px-3 py-1 bg-slate-200 text-slate-700 rounded-full text-xs font-bold flex items-center gap-1 w-max"><FiUnlock /> Fond de Caisse</span>;
    case 'ajout_caisse':
      return <span className="px-3 py-1 bg-teal-100 text-teal-700 rounded-full text-xs font-bold flex items-center gap-1 w-max"><FiPlus /> Ajout Caisse</span>;
    default:
      break;
  }

  switch (tx.moyen_paiement) {
    case 'especes':        return <span className="px-3 py-1 bg-emerald-100 text-emerald-700 rounded-full text-xs font-bold flex items-center gap-1 w-max"><FiDollarSign /> Espèces</span>;
    case 'cb':             return <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-bold flex items-center gap-1 w-max"><FiCreditCard /> CB</span>;
    case 'stripe_web':     return <span className="px-3 py-1 bg-indigo-100 text-indigo-700 rounded-full text-xs font-bold flex items-center gap-1 w-max"><FiFileText /> Stripe Web</span>;
    case 'stripe_guichet': return <span className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-xs font-bold flex items-center gap-1 w-max"><FiSmartphone /> Stripe Guichet</span>;
    default: return <span className="px-3 py-1 bg-slate-100 text-slate-700 rounded-full text-xs font-bold w-max">{tx.moyen_paiement}</span>;
  }
}

export default function PriseEnCharge({ changeTab, cible }) {
  const { showNotification } = useNotification();
  const [loading, setLoading]       = useState(false);
  const { utilisateur, parametres } = useSession();
  const userEmail = utilisateur.email;
  
  const [activeCaisse, setActiveCaisse]           = useState(null);
  const [showOuvertureModal, setShowOuvertureModal] = useState(false);
  const [showClotureModal, setShowClotureModal]     = useState(false);
  const [fondDeCaisse, setFondDeCaisse]             = useState("");
  const [reelEspeces, setReelEspeces]               = useState("");
  const [reelCb, setReelCb]                         = useState("");
  const [justification, setJustification]           = useState("");
  const [theoriqueCaisse, setTheoriqueCaisse]       = useState({ especes: 0, cb: 0 });

  const [searchInput, setSearchInput]   = useState("");
  const [showScanner, setShowScanner]   = useState(false);
  const [commande, setCommande]         = useState(null);
  const [searchResults, setSearchResults] = useState([]);
  const [historique, setHistorique]     = useState([]);


  const [categorieChoisie, setCategorieChoisie]     = useState("");
  const [loadingCategorie, setLoadingCategorie]     = useState(false);
  
  const [joursConfig, setJoursConfig] = useState([]);
  const [tarifs, setTarifs]           = useState([]);

  const [montantEncaisse, setMontantEncaisse]   = useState("");
  const [modePaiement, setModePaiement]         = useState("especes");
  const [loadingPaiement, setLoadingPaiement]   = useState(false);

  const [stripeModal, setStripeModal]       = useState(null);
  const [checkingStripe, setCheckingStripe] = useState(false);
  const [copiedLink, setCopiedLink]         = useState(false);

  const [showCancelModal, setShowCancelModal]           = useState(false);
  const [transactionToCancel, setTransactionToCancel]   = useState(null);
  const [cancelReason, setCancelReason]                 = useState("");
  const [loadingCancel, setLoadingCancel]               = useState(false);

  const [mouvement, setMouvement] = useState(null); // { type, montant, motif }

  // ── Historique des caisses du vendeur ─────────────────────────────────────
  const [showHistoCaisse, setShowHistoCaisse]       = useState(false);
  const [histoCaisses, setHistoCaisses]             = useState([]);
  const [loadingHistoCaisse, setLoadingHistoCaisse] = useState(false);
  const [histoDetailSession, setHistoDetailSession] = useState(null);
  const [histoDetailTx, setHistoDetailTx]           = useState([]);
  const [loadingHistoDetail, setLoadingHistoDetail] = useState(false);

  // ── Transactions affichées dans la modal de clôture ───────────────────────
  const [clotureTransactions, setClotureTransactions] = useState([]);

  const [showCreateModal, setShowCreateModal]   = useState(false);
  const [creneauxDispo, setCreneauxDispo]       = useState([]);
  const [loadingCreate, setLoadingCreate]       = useState(false);
  const [newResaForm, setNewResaForm] = useState({
    first_name: "", last_name: "", phone: "", email: "",
    sacrifice_name: "", creneau_id: "", tarif_categorie: "", prix_cents: 0
  });
  const [autoFillSacrifice, setAutoFillSacrifice] = useState(true);

  const chargerCaisse = useCallback(async () => {
    const [caisse] = await exiger(supabase.from("caisses_vendeurs").select("*")
      .eq("vendeur_email", userEmail).eq("statut", "ouverte").limit(1));
    setActiveCaisse(caisse ?? null);
  }, [userEmail]);

  const chargerConfiguration = useCallback(async () => {
    const [listeTarifs, listeJours] = await Promise.all([
      exiger(supabase.from("tarifs").select("*").order("prix_cents")),
      exiger(supabase.from("jours_fete").select("*")),
    ]);
    setTarifs(listeTarifs);
    setJoursConfig(listeJours);
  }, []);

  useEffect(() => {
    Promise.all([chargerCaisse(), chargerConfiguration()])
      .catch(() => showNotification("Le guichet n'a pas pu être chargé. Rechargez la page.", "error"));
  }, [chargerCaisse, chargerConfiguration, showNotification]);

  // ── Dossier affiché, avec son historique de paiement ─────────────────────
  const ouvrirDossier = useCallback(async (id) => {
    setLoading(true);
    setShowScanner(false);
    try {
      const [cmd, lignes] = await Promise.all([
        exiger(supabase.from("commandes").select("*, creneaux_horaires(*)").eq("id", id).maybeSingle()),
        exiger(supabase.from("comptabilite").select("*").eq("commande_id", id).order("created_at", { ascending: false })),
      ]);
      if (!cmd) return showNotification("Dossier introuvable.", "error");
      setCommande(cmd);
      setHistorique(lignes);
      setCategorieChoisie(cmd.categorie || "");
      setMontantEncaisse("");
      setSearchInput(cmd.ticket_num?.toString() || "");
    } catch {
      showNotification("Le dossier n'a pas pu être chargé.", "error");
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  const caisseId = activeCaisse?.id;
  const cibleTraitee = useRef(null);
  useEffect(() => {
    // Dossier envoyé par le registre : ouvert dès que la caisse l'est
    if (!cible || !caisseId || cibleTraitee.current === cible) return;
    cibleTraitee.current = cible;
    ouvrirDossier(cible.id);
  }, [cible, caisseId, ouvrirDossier]);

  const chercher = async ({ id, ticket, texte }) => {
    if (id) return ouvrirDossier(id);
    setLoading(true); setCommande(null); setSearchResults([]); setShowScanner(false);
    try {
      let requete = supabase.from("commandes").select("*, creneaux_horaires(*)");
      if (ticket) requete = requete.eq("ticket_num", ticket);
      else requete = requete.or(filtreRecherche(texte, ["contact_last_name", "contact_first_name", "contact_phone", "contact_email", "sacrifice_name"]));
      const resultats = await exiger(requete.order("ticket_num").limit(100));
      // Un dossier annulé garde son numéro : le dossier actif passe devant
      const actifs = resultats.filter((c) => statutMetier(c) !== "annule");
      const liste = actifs.length === 1 && ticket ? actifs : resultats;
      if (liste.length === 0) showNotification("Aucun résultat.", "error");
      else if (liste.length === 1) await ouvrirDossier(liste[0].id);
      else setSearchResults(liste);
    } catch {
      showNotification("La recherche a échoué. Réessayez.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    const texte = searchInput.trim();
    if (!texte) return;
    // Jusqu'à 5 chiffres : un numéro de ticket. Au-delà, ou avec un 0 devant : un téléphone.
    chercher(/^[1-9]\d{0,4}$/.test(texte) ? { ticket: Number(texte) } : { texte });
  };

  const handleScan = (resultat) => {
    const billet = lireQrCode(resultat);
    if (billet) chercher(billet);
    else if (resultat?.length) showNotification("Ce QR code n'est pas un billet.", "error");
  };

  const handleBackToList = () => {
    setCommande(null);
    setSearchInput("");
    setMontantEncaisse("");
    setHistorique([]);
  };

  /** Lance une action, affiche son erreur telle que la base l'explique, et indique si elle a réussi. */
  const agir = async (action, setEnCours) => {
    setEnCours?.(true);
    try {
      await action();
      return true;
    } catch (erreur) {
      showNotification(erreur.message, "error");
      return false;
    } finally {
      setEnCours?.(false);
    }
  };

  // ── Caisse : ouverture, mouvements, clôture ──────────────────────────────
  const handleOuvrirCaisse = async (e) => {
    e.preventDefault();
    const fond = enCentimes(fondDeCaisse || "0");
    if (fond === null) return showNotification("Montant du fond de caisse invalide.", "error");
    await agir(async () => {
      await rpc("ouvrir_caisse", { p_fond_cents: fond });
      await chargerCaisse();
      setShowOuvertureModal(false);
      setFondDeCaisse("");
      showNotification("Caisse ouverte.", "success");
    });
  };

  const enregistrerMouvement = async (e) => {
    e.preventDefault();
    const centimes = enCentimes(mouvement.montant);
    if (!centimes) return showNotification("Saisissez un montant valide.", "error");
    await agir(async () => {
      await rpc("mouvement_caisse", { p_type: mouvement.type, p_montant_cents: centimes, p_motif: mouvement.motif });
      setMouvement(null);
      showNotification("Mouvement de caisse enregistré.", "success");
    });
  };

  const transactionsDe = (id) => toutCharger(() => supabase.from("comptabilite").select("*").eq("caisse_id", id).order("created_at").order("id"));

  const preparerCloture = () => agir(async () => {
    const [[theorique], transactions] = await Promise.all([
      rpc("theorique_caisse", { p_caisse_id: activeCaisse.id }),
      transactionsDe(activeCaisse.id),
    ]);
    setTheoriqueCaisse(theorique);
    setClotureTransactions(transactions);
    setReelEspeces(""); setReelCb(""); setJustification("");
    setShowClotureModal(true);
  });

  const reelEspecesCents = enCentimes(reelEspeces);
  const reelCbCents = enCentimes(reelCb);
  const ecartDetecte = (reelEspecesCents !== null && reelEspecesCents !== theoriqueCaisse.especes)
    || (reelCbCents !== null && reelCbCents !== theoriqueCaisse.cb);

  const handleCloturerCaisse = async (e) => {
    e.preventDefault();
    if (reelEspecesCents === null || reelCbCents === null) return showNotification("Saisissez les montants comptés.", "error");
    await agir(async () => {
      await rpc("cloturer_caisse", { p_reel_especes_cents: reelEspecesCents, p_reel_cb_cents: reelCbCents, p_justification: justification });
      setActiveCaisse(null);
      setShowClotureModal(false);
      handleBackToList();
      showNotification("Caisse clôturée.", "success");
    });
  };

  // ── Création d'une réservation au guichet ────────────────────────────────
  const openCreateModal = () => agir(async () => {
    const [slots, occupation] = await Promise.all([
      exiger(supabase.from("creneaux_horaires").select("*").order("date").order("heure_debut")),
      rpc("occupation_creneaux"),
      chargerConfiguration(),
    ]);
    const stock = new Map(occupation.map((o) => [o.creneau_id, o.en_stock]));
    setCreneauxDispo(slots.map((s) => ({ ...s, places_restantes: stock.get(s.id) ?? 0 })));
    setNewResaForm({ first_name: "", last_name: "", phone: "", email: "", sacrifice_name: "", creneau_id: "", tarif_categorie: "", prix_cents: 0 });
    setAutoFillSacrifice(true);
    setShowCreateModal(true);
  }, setLoading);

  const handleNameChange = (field, value) => {
    setNewResaForm((prev) => {
      const updated = { ...prev, [field]: value };
      if (autoFillSacrifice) updated.sacrifice_name = `${updated.last_name} ${updated.first_name}`.trim();
      return updated;
    });
  };

  const handleCreateReservation = async (e) => {
    e.preventDefault();
    await agir(async () => {
      const f = newResaForm;
      const id = await rpc("guichet_reserver", {
        p_creneau_id: f.creneau_id, p_categorie: f.tarif_categorie, p_prenom: f.first_name, p_nom: f.last_name,
        p_tel: f.phone, p_email: f.email, p_sacrifice_name: f.sacrifice_name,
      });
      setShowCreateModal(false);
      showNotification("Réservation enregistrée.", "success");
      await ouvrirDossier(id);
    }, setLoadingCreate);
  };

  // ── Encaissement ─────────────────────────────────────────────────────────
  const validerPaiement = async (e) => {
    e.preventDefault();
    const centimes = enCentimes(montantEncaisse);
    if (!centimes) return showNotification("Saisissez un montant valide.", "error");
    await agir(async () => {
      if (modePaiement === "stripe") {
        const { url, sessionId } = await appelerApi("create-checkout-session", { type: "guichet", commandeId: commande.id, montantCents: centimes });
        setStripeModal({ url, sessionId, montantCents: centimes });
        return;
      }
      await rpc("encaisser", { p_commande_id: commande.id, p_montant_cents: centimes, p_moyen: modePaiement });
      showNotification("Paiement encaissé.", "success");
      await ouvrirDossier(commande.id);
    }, setLoadingPaiement);
  };

  // Seul Stripe peut confirmer : tant qu'il ne l'a pas fait, rien n'est enregistré
  const verifierPaiementStripe = () => agir(async () => {
    const { statut } = await appelerApi(`verify-session?session_id=${encodeURIComponent(stripeModal.sessionId)}`);
    if (statut === "en_attente") return showNotification("Le client n'a pas encore payé.", "info");
    if (statut === "expire") {
      setStripeModal(null);
      return showNotification("Le lien a expiré sans paiement. Générez-en un nouveau.", "error");
    }
    showNotification(statut === "paye" ? "Paiement Stripe confirmé et enregistré." : "Paiement reçu mais le dossier a changé : à vérifier dans Comptabilité.", statut === "paye" ? "success" : "error");
    setStripeModal(null);
    await ouvrirDossier(commande.id);
  }, setCheckingStripe);

  const copierLien = () => agir(async () => {
    await navigator.clipboard.writeText(stripeModal.url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  });

  const appliquerCategorie = () => agir(async () => {
    await rpc("changer_tarif", { p_commande_id: commande.id, p_categorie: categorieChoisie });
    showNotification("Catégorie appliquée, le reste à payer est recalculé.", "success");
    await ouvrirDossier(commande.id);
  }, setLoadingCategorie);

  const promptAnnulerTransaction = (transaction) => {
    setTransactionToCancel(transaction);
    setCancelReason("");
    setShowCancelModal(true);
  };

  const confirmAnnulerTransaction = async (e) => {
    e.preventDefault();
    await agir(async () => {
      await rpc("annuler_encaissement", { p_mouvement_id: transactionToCancel.id, p_motif: cancelReason });
      setShowCancelModal(false);
      setTransactionToCancel(null);
      showNotification("Encaissement annulé, l'opération est tracée.", "success");
      await ouvrirDossier(commande.id);
    }, setLoadingCancel);
  };

  // ── Impression et historique ─────────────────────────────────────────────
  const getJourLabel = (date) => nomDuJour(joursConfig, date).toUpperCase();
  const formatHeure = (h) => heure(h).replace(":", "H").replace(/H00$/, "H");
  const handlePrint = () => window.print();

  const handleOpenHistoCaisse = async () => {
    setShowHistoCaisse(true);
    setHistoDetailSession(null);
    setHistoDetailTx([]);
    await agir(async () => {
      setHistoCaisses(await exiger(supabase.from("caisses_vendeurs").select("*").eq("vendeur_email", userEmail).order("created_at", { ascending: false })));
    }, setLoadingHistoCaisse);
  };

  const handleOpenHistoDetail = async (session) => {
    setHistoDetailSession(session);
    await agir(async () => setHistoDetailTx(await transactionsDe(session.id)), setLoadingHistoDetail);
  };

  const exportSession = (session, transactions) => telechargerCsv(
    `caisse_${session.vendeur_email.split("@")[0]}_${session.created_at.slice(0, 10)}.csv`,
    ["Date et heure", "Type", "Moyen", "N° ticket", "Montant (€)", "Motif", "Notes", "Opérateur"],
    transactions.map((tx) => [
      new Date(tx.created_at).toLocaleString("fr-FR"), tx.type_mouvement, tx.moyen_paiement, tx.ticket_num,
      formatMontant(tx.montant_cents).replace(".", ","), tx.motif, tx.notes, tx.operateur_email,
    ]),
  );

  const computedFinances = commande && calculerFinances(historique, commande.montant_total_cents);
  const statut = commande && statutMetier(commande);
  const libre = estLibre(commande);
  const encaissable = commande && !["libre", "annule"].includes(statut);
  const isPaye = Boolean(computedFinances?.estSolde);

  const MODES_PAIEMENT = [
    { key: 'especes', label: 'Espèces',       icon: <FiDollarSign />, color: 'emerald' },
    { key: 'cb',      label: 'Carte Bancaire', icon: <FiCreditCard />, color: 'blue'    },
    { key: 'stripe',  label: 'Lien Stripe',    icon: <FiSmartphone />, color: 'purple'  },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-8 min-h-screen relative">

      {/* CSS impression — Zebra ZD421 — étiquette 104mm × 76.2mm */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          @page {
            size: 104mm 76.2mm;
            margin: 0;
          }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          html, body { width: 104mm; height: 76.2mm; margin: 0; padding: 0; }
          body * { visibility: hidden; }
          #ticket-zebra, #ticket-zebra * { visibility: visible; }
          #ticket-zebra {
            position: fixed;
            left: 0; top: 0;
            width: 104mm; height: 76.2mm;
            padding: 0;
            display: flex !important;
            flex-direction: column;
            background: white !important;
            color: black !important;
            font-family: Arial, Helvetica, sans-serif;
            box-sizing: border-box;
            overflow: hidden;
          }
          .no-print { display: none !important; }
        }
      `}} />

      {/* ═══════════ INTERFACE NORMALE ═══════════ */}
      <div className="print:hidden">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white flex items-center gap-3 tracking-tight">
              <div className="p-3 bg-indigo-600 rounded-xl text-white shadow-lg shadow-indigo-500/30"><FiCreditCard className="text-2xl" /></div>
              Caisse & Encaissement
            </h1>
            <p className="text-slate-500 dark:text-slate-400 mt-2 font-medium">Recherchez un billet, encaissez, imprimez.</p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleOpenHistoCaisse}
              className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl font-bold text-sm hover:bg-slate-200 dark:hover:bg-slate-600 transition-all border border-slate-200 dark:border-slate-600"
            >
              <FiDatabase size={14} /> Historique caisse
            </button>
            {activeCaisse ? (
              <div className="flex items-center gap-3 bg-emerald-50 dark:bg-emerald-900/30 p-2 pr-4 rounded-full border border-emerald-100 dark:border-emerald-800 shadow-sm">
                <div className="w-10 h-10 bg-emerald-500 rounded-full flex items-center justify-center text-white"><FiUnlock className="text-lg" /></div>
                <div>
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-400 uppercase">Caisse Ouverte</p>
                  <p className="text-xs text-emerald-600 dark:text-emerald-500">Depuis {new Date(activeCaisse.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
                <button onClick={() => setMouvement({ type: "retrait_caisse", montant: "", motif: "" })} className="ml-2 px-4 py-1.5 bg-white text-slate-700 text-xs font-bold rounded-full shadow-sm hover:bg-slate-100 transition-colors">Ajout / retrait</button>
                <button onClick={preparerCloture} className="ml-2 px-4 py-1.5 bg-white text-emerald-700 text-xs font-bold rounded-full shadow-sm hover:bg-emerald-100 transition-colors">Clôturer</button>
              </div>
            ) : (
              <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-800 p-2 pr-4 rounded-full border border-slate-200 dark:border-slate-700">
                <div className="w-10 h-10 bg-slate-400 rounded-full flex items-center justify-center text-white"><FiLock className="text-lg" /></div>
                <div>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase">Caisse Fermée</p>
                  <p className="text-xs text-slate-500">Encaissement bloqué</p>
                </div>
                <button onClick={() => setShowOuvertureModal(true)} className="ml-2 px-4 py-1.5 bg-indigo-600 text-white text-xs font-bold rounded-full shadow-sm hover:bg-indigo-700 transition-colors">Ouvrir</button>
              </div>
            )}
          </div>
        </div>

        {!activeCaisse ? (
          <div className="flex flex-col items-center justify-center py-20 bg-white dark:bg-slate-800 rounded-3xl shadow-xl border border-slate-100 dark:border-slate-700 animate-fade-in mt-8">
            <div className="w-24 h-24 bg-slate-100 dark:bg-slate-700 rounded-full flex items-center justify-center mb-6"><FiLock className="text-5xl text-slate-400" /></div>
            <h2 className="text-2xl font-black text-slate-800 dark:text-white">Votre caisse est fermée</h2>
            <p className="text-slate-500 mt-2 max-w-md text-center">Déclarez votre fond de caisse pour commencer à encaisser.</p>
            <button onClick={() => setShowOuvertureModal(true)} className="mt-8 px-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl shadow-lg shadow-indigo-500/30 flex items-center gap-2 transition-all"><FiUnlock /> Ouvrir ma caisse</button>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-8 animate-fade-in mt-8">

            {/* ── Colonne gauche : recherche ───────────────────────────────── */}
            <div className="xl:col-span-1 space-y-6">
              <div className="bg-white dark:bg-slate-800 p-1 rounded-3xl shadow-xl border border-slate-100 dark:border-slate-700">
                <div className="p-5 space-y-5">
                  <div className="grid grid-cols-2 gap-3">
                    <button onClick={() => setShowScanner(true)} className="group w-full py-4 bg-gradient-to-br from-indigo-500 to-indigo-700 hover:from-indigo-600 hover:to-indigo-800 text-white rounded-2xl shadow-lg shadow-indigo-500/25 flex flex-col items-center justify-center gap-2 transition-all transform hover:-translate-y-0.5 active:scale-95">
                      <div className="bg-white/20 p-2.5 rounded-full"><FiCamera className="text-xl" /></div>
                      <span className="font-bold text-sm tracking-wide">Scanner</span>
                    </button>
                    <button onClick={openCreateModal} className="group w-full py-4 bg-gradient-to-br from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white rounded-2xl shadow-lg shadow-emerald-500/25 flex flex-col items-center justify-center gap-2 transition-all transform hover:-translate-y-0.5 active:scale-95">
                      <div className="bg-white/20 p-2.5 rounded-full"><FiPlus className="text-xl" /></div>
                      <span className="font-bold text-sm tracking-wide">Nouvelle Résa</span>
                    </button>
                  </div>
                  <div className="relative group">
                    <form onSubmit={(e) => handleSearch(e)} className="relative">
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none"><FiSearch className="text-slate-400 text-xl" /></div>
                      <input type="text" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="N° Ticket, Nom, Tél..." className="block w-full pl-12 pr-16 py-4 bg-slate-50 dark:bg-slate-900 border-2 border-slate-100 dark:border-slate-700 rounded-2xl text-base font-bold outline-none focus:border-indigo-500 transition-all dark:text-white" />
                      <button type="submit" disabled={loading || !searchInput} className="absolute right-2 top-2 bottom-2 aspect-square bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl flex items-center justify-center"><FiSearch className="text-xl" /></button>
                    </form>
                  </div>
                </div>
              </div>

              {!commande && searchResults.length > 0 && (
                <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-xl border border-slate-100 dark:border-slate-700 overflow-hidden">
                  <div className="p-4 bg-indigo-50 dark:bg-indigo-900/30 border-b border-indigo-100 dark:border-indigo-800">
                    <h3 className="font-bold text-indigo-800 dark:text-indigo-200 flex items-center gap-2"><FiList /> Résultats ({searchResults.length})</h3>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
                    {searchResults.map(res => (
                      <button key={res.id} onClick={() => ouvrirDossier(res.id)} className="w-full text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors flex justify-between items-center group">
                        <div>
                          <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded text-sm font-bold">#{res.ticket_num}</span>
                          {statutMetier(res) === "annule" && <span className="ml-2 text-xs font-bold text-red-600">Annulé</span>}
                          <div className="text-sm font-medium text-slate-800 dark:text-white mt-1">{res.contact_last_name} {res.contact_first_name}</div>
                        </div>
                        <FiArrowRight className="text-slate-300 group-hover:text-indigo-500 text-xl" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* ── Colonne droite : dossier + encaissement ──────────────────── */}
            <div className="xl:col-span-2">
              {commande ? (
                <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-xl border border-slate-100 dark:border-slate-700 overflow-hidden animate-fade-in-up">

                  <div className="bg-slate-50 dark:bg-slate-900/50 px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <button onClick={handleBackToList} className="p-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-600 rounded-lg shadow-sm border border-slate-200 transition-all"><FiArrowLeft className="text-lg" /></button>
                      <h3 className="font-bold text-slate-700 dark:text-slate-200 text-xl">Dossier N°{commande.ticket_num}</h3>
                    </div>
                    <div className="flex items-center gap-3">
                      {!encaissable ? (
                        <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${libre ? "bg-slate-100 text-slate-600" : "bg-red-100 text-red-700"}`}>{libre ? "Ticket libre" : "Réservation annulée"}</span>
                      ) : isPaye ? (
                        <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1"><FiCheckCircle /> Totalement Payé</span>
                      ) : (
                        <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-orange-100 text-orange-700 border border-orange-200 flex items-center gap-1"><FiClock /> Paiement en attente</span>
                      )}
                      {changeTab && (
                        <button
                          onClick={() => {
                            changeTab("tableau", { id: commande.id });
                          }}
                          className="hidden sm:flex items-center gap-1.5 px-4 py-2 bg-teal-50 dark:bg-teal-900/20 hover:bg-teal-100 text-teal-700 dark:text-teal-400 font-bold text-sm rounded-xl border border-teal-200 dark:border-teal-800 transition-colors"
                        >
                          <FiArrowRight className="text-sm" /> Voir au registre
                        </button>
                      )}
                      <button onClick={handleBackToList} className="hidden sm:flex px-4 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold text-sm rounded-xl transition-colors">
                        Client Suivant
                      </button>
                    </div>
                  </div>

                  <div className="p-6 md:p-8 flex flex-col lg:flex-row gap-8">
                    
                    {/* ── Info client + résumé financier ──────────────────── */}
                    <div className="lg:w-1/3 space-y-6">
                      <div className="text-center lg:text-left">
                        <div className="w-16 h-16 bg-slate-100 dark:bg-slate-700 rounded-full flex items-center justify-center mx-auto lg:mx-0 mb-3 text-2xl text-slate-400"><FiUser /></div>
                        <h2 className="text-xl font-bold text-slate-800 dark:text-white">{commande.contact_last_name} {commande.contact_first_name}</h2>
                        <p className="text-slate-500 text-sm mt-1">{commande.contact_phone}</p>
                        <span className="mt-3 inline-block px-3 py-1 rounded-lg text-xs font-bold uppercase bg-indigo-50 text-indigo-600 border border-indigo-100">Sacrifice: {commande.sacrifice_name}</span>
                      </div>

                      <div className="mt-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-700 space-y-3">
                          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-[0.14em]">Catégorie</p>
                          <select value={categorieChoisie} onChange={(e) => setCategorieChoisie(e.target.value)} className="w-full p-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm font-semibold outline-none focus:border-indigo-500 transition-all">
                            <option value="">Choisir une catégorie</option>
                            {tarifs.map(t => (<option key={t.categorie} value={t.categorie}>Cat. {t.categorie} — {(t.prix_cents / 100).toFixed(0)} €</option>))}
                          </select>
                          <button type="button" onClick={appliquerCategorie} disabled={loadingCategorie || !encaissable || !categorieChoisie || categorieChoisie === commande.categorie} className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold uppercase tracking-[0.16em] hover:bg-indigo-700 disabled:opacity-50 shadow-sm transition-all">
                            {loadingCategorie ? "Application..." : "Changer la catégorie"}
                          </button>
                          <button type="button" onClick={handlePrint} disabled={!encaissable} className="w-full py-2 disabled:opacity-50 rounded-xl bg-slate-800 text-white text-xs font-bold uppercase tracking-[0.16em] hover:bg-black flex items-center justify-center gap-2 transition-all">
                            <FiPrinter /> Imprimer le ticket
                          </button>
                        </div>

                      {/* ── Résumé financier ── */}
                      <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
                        <div className="bg-slate-50 dark:bg-slate-900/50 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                            <FiTrendingUp className="text-teal-500" /> Résumé Financier
                          </p>
                        </div>

                        {computedFinances ? (
                          <div className="p-4 space-y-2.5">
                            {/* Prix de vente */}
                            <div className="flex justify-between items-center text-sm">
                              <span className="text-slate-500">Prix de vente</span>
                              <span className="font-bold text-slate-700 dark:text-slate-200">{computedFinances.prixVente.toFixed(2)} €</span>
                            </div>

                            {/* Encaissements bruts */}
                            {computedFinances.totalEncaisseCents > 0 && (
                              <div className="flex justify-between items-center text-sm">
                                <span className="text-slate-500 flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>
                                  Encaissements bruts
                                </span>
                                <span className="font-bold text-emerald-600">+{computedFinances.totalEncaisse.toFixed(2)} €</span>
                              </div>
                            )}

                            {/* Annulations */}
                            {computedFinances.totalAnnuleCents > 0 && (
                              <div className="flex justify-between items-center text-sm">
                                <span className="text-slate-500 flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-red-400 inline-block"></span>
                                  Annulations
                                </span>
                                <span className="font-bold text-red-500">-{computedFinances.totalAnnule.toFixed(2)} €</span>
                              </div>
                            )}

                            {/* Net encaissé */}
                            <div className="flex justify-between items-center text-sm pt-2 border-t border-slate-100 dark:border-slate-700">
                              <span className="font-semibold text-slate-600 dark:text-slate-300">Net encaissé</span>
                              <span className="font-black text-teal-600 dark:text-teal-400">{computedFinances.netEncaisse.toFixed(2)} €</span>
                            </div>

                            {/* Reste à payer */}
                            <div className={`flex justify-between items-center px-3 py-3 rounded-xl mt-1 ${
                              computedFinances.estSolde
                                ? 'bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800'
                                : 'bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800'
                            }`}>
                              <span className={`text-sm font-bold ${computedFinances.estSolde ? 'text-emerald-700 dark:text-emerald-400' : 'text-orange-700 dark:text-orange-400'}`}>
                                {computedFinances.estSolde ? '✅ Soldé' : '⏳ Reste à payer'}
                              </span>
                              <span className={`text-xl font-black ${computedFinances.estSolde ? 'text-emerald-600' : 'text-orange-600 dark:text-orange-400'}`}>
                                {computedFinances.estSolde ? '0.00 €' : `${computedFinances.resteAPayer.toFixed(2)} €`}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="p-4 text-center">
                            <p className="text-xs text-slate-400 italic">Aucune transaction enregistrée</p>
                            <p className="text-sm font-black text-orange-600 mt-1">{computedFinances ? euros(computedFinances.resteAPayerCents) : ""} à encaisser</p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* ── Formulaire encaissement + historique ─────────────── */}
                    <div className="lg:w-2/3 flex flex-col gap-6">

                      {!encaissable ? (
                        <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-8 text-center border border-slate-100 dark:border-slate-700">
                          <h3 className="text-xl font-bold text-slate-700 dark:text-slate-200">{libre ? "Ce ticket n'est pas encore réservé" : "Cette réservation est annulée"}</h3>
                          <p className="text-slate-500 mt-2">{libre ? "Pour l'attribuer à un client, cliquez sur « Nouvelle Résa » et choisissez son créneau." : "Aucun paiement ne peut être encaissé sur ce dossier."}</p>
                        </div>
                      ) : !isPaye ? (
                        <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-6 border border-slate-100 dark:border-slate-700">
                          <form onSubmit={validerPaiement} className="space-y-4">
                            <label className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider"><FiCreditCard className="text-indigo-500" /> Nouvel Encaissement</label>

                            <div className="grid grid-cols-3 gap-3 mb-4">
                              {MODES_PAIEMENT.map(mode => (
                                <button key={mode.key} type="button" onClick={() => setModePaiement(mode.key)}
                                  className={`py-4 px-2 rounded-xl border-2 transition-all flex flex-col items-center justify-center gap-2 ${modePaiement === mode.key ? mode.key === 'stripe' ? "border-purple-600 bg-purple-50 text-purple-700 ring-2 ring-purple-200 dark:bg-purple-900/20 dark:text-purple-400" : mode.key === 'cb' ? "border-blue-600 bg-blue-50 text-blue-700 ring-2 ring-blue-200" : "border-indigo-600 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-200" : "border-slate-200 bg-white dark:bg-slate-800 text-slate-500 hover:bg-slate-50"}`}
                                >
                                  <div className="text-2xl">{mode.icon}</div>
                                  <span className="text-xs font-bold leading-tight text-center">{mode.label}</span>
                                </button>
                              ))}
                            </div>

                            {modePaiement === 'stripe' && (
                              <div className="bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 rounded-xl px-4 py-3 flex items-center gap-3 text-sm">
                                <FiSmartphone className="text-purple-500 text-xl shrink-0" />
                                <p className="text-purple-700 dark:text-purple-300 font-medium">
                                  Un lien de paiement sera généré. Le client paie via son téléphone.
                                </p>
                              </div>
                            )}

                            <div className="relative">
                              <div className="absolute inset-y-0 left-0 pl-5 flex items-center pointer-events-none"><span className="text-slate-400 text-xl font-bold">€</span></div>
                              <input type="text" inputMode="decimal" aria-label="Montant à encaisser en euros" value={montantEncaisse} onChange={(e) => setMontantEncaisse(e.target.value)} className="block w-full pl-12 pr-28 py-5 bg-white dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-600 rounded-xl text-2xl font-bold outline-none focus:border-indigo-500 dark:text-white shadow-sm" placeholder="0.00" />
                              <button type="button" onClick={() => setMontantEncaisse(formatMontant(computedFinances.resteAPayerCents))} className="absolute right-3 top-3 bottom-3 px-4 bg-indigo-50 text-indigo-600 rounded-lg text-sm font-bold uppercase tracking-wider hover:bg-indigo-100 transition-colors">Le Solde</button>
                            </div>

                            <button type="submit" disabled={loadingPaiement || !montantEncaisse}
                              className={`w-full py-5 mt-2 font-bold text-lg rounded-xl shadow-lg flex justify-center items-center gap-2 transition-all disabled:opacity-50 text-white ${modePaiement === 'stripe' ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-500/30' : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/30'}`}
                            >
                              {loadingPaiement ? "Traitement..." : modePaiement === 'stripe' ? <><FiSmartphone /> Générer le lien Stripe</> : <><FiCheckCircle /> Encaisser ce montant</>}
                            </button>
                          </form>
                        </div>
                      ) : (
                        <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-8 flex flex-col items-center justify-center text-center animate-fade-in shadow-inner">
                          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-4"><FiCheckCircle className="text-3xl" /></div>
                          <h3 className="text-2xl font-bold text-emerald-800 dark:text-emerald-400">Paiement Terminé</h3>
                          <p className="text-emerald-600 dark:text-emerald-500 mt-1 mb-6 font-medium">Le client a réglé la totalité de sa commande.</p>
                          <button onClick={handlePrint} className="w-full py-4 bg-slate-900 hover:bg-black text-white rounded-xl font-black text-lg shadow-xl flex items-center justify-center gap-3 transition-all">
                            <FiPrinter className="text-2xl" /> IMPRIMER LE TICKET ZEBRA
                          </button>
                          <p className="text-[10px] text-red-500 uppercase tracking-wider mt-4 font-bold bg-red-100 p-2 rounded-lg inline-block">IMPORTANT : Vérifier que l'imprimante Zebra ZD421 est sélectionnée (format 104×76mm).</p>
                        </div>
                      )}

                      {/* ── Historique comptable du ticket  ── */}
                      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden shadow-sm">
                        <div className="bg-slate-50 dark:bg-slate-900/50 px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                          <h4 className="font-bold text-sm text-slate-700 dark:text-slate-300 flex items-center gap-2">
                            <FiClock className="text-indigo-500" /> Paiements du dossier
                          </h4>
                          {historique.length > 0 && (
                            <span className="text-xs bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400 px-2 py-0.5 rounded-full font-bold">
                              {historique.length} ligne{historique.length > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                        <div className="p-4 max-h-72 overflow-y-auto">
                          {historique.length === 0 ? (
                            <div className="flex flex-col items-center py-6 text-slate-400">
                              <FiInfo className="text-3xl mb-2 opacity-40" />
                              <p className="text-sm font-medium">Aucune transaction enregistrée.</p>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {historique.map(tx => (
                                <div key={tx.id} className={`flex justify-between items-start p-3 rounded-xl border transition-all ${Number(tx.montant_cents) < 0 ? 'bg-red-50 border-red-100 dark:bg-red-900/10 dark:border-red-900/50' : 'bg-white border-slate-100 dark:bg-slate-800 dark:border-slate-700'} shadow-sm`}>
                                  <div className="space-y-1 flex-1">
                                    <MouvementBadge tx={tx} />
                                    <p className="text-[11px] text-slate-500 mt-1 font-mono">
                                      {new Date(tx.created_at).toLocaleString('fr-FR')}
                                    </p>
                                    <p className="text-[11px] text-slate-400">par <strong className="text-slate-600 dark:text-slate-300">{tx.operateur_email}</strong></p>
                                    {tx.reference_externe && (
                                      <p className="text-[10px] text-indigo-400 font-mono truncate max-w-[200px]" title={tx.reference_externe}>
                                        Ref: {tx.reference_externe.slice(0, 20)}…
                                      </p>
                                    )}
                                    {tx.motif && (
                                      <p className="text-[11px] text-red-600 font-bold bg-red-50 dark:bg-red-900/20 px-2 py-1 rounded mt-1">
                                        Motif: {tx.motif}
                                      </p>
                                    )}
                                  </div>
                                  <div className="text-right flex flex-col items-end gap-2 ml-3">
                                    <span className={`font-black text-lg ${Number(tx.montant_cents) < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                                      {Number(tx.montant_cents) >= 0 ? '+' : ''}{(Number(tx.montant_cents) / 100).toFixed(2)} €
                                    </span>
                                    {Number(tx.montant_cents) > 0 && tx.moyen_paiement !== 'stripe_web' && tx.moyen_paiement !== 'stripe_guichet' && tx.type_mouvement === 'encaissement' && !historique.some(h => h.reference_externe === `cancel_${tx.id}`) && (
                                      <button onClick={() => promptAnnulerTransaction(tx)} aria-label="Annuler cet encaissement" className="p-1.5 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white rounded-lg transition-colors">
                                        <FiTrash2 className="text-sm" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-full min-h-[400px] flex flex-col items-center justify-center bg-white dark:bg-slate-800 rounded-3xl shadow-xl border border-slate-100 dark:border-slate-700 p-12 text-center opacity-70 animate-fade-in">
                  <div className="w-24 h-24 bg-indigo-50 dark:bg-slate-700 rounded-full flex items-center justify-center mb-6 text-indigo-300 dark:text-slate-500"><FiCreditCard className="text-5xl" /></div>
                  <h3 className="text-xl font-bold text-slate-400">Guichet Caisse Prêt</h3>
                  <p className="text-slate-400 mt-2 max-w-sm mx-auto">Scannez un ticket ou créez une réservation pour encaisser.</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ═══════════ TICKET ZEBRA (impression) — 104mm × 76.2mm ═══════════ */}
      {commande && (
        <div id="ticket-zebra" style={{ display: 'none' }}>

          {/* ── Corps principal ── */}
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            padding: '3mm 3mm 2mm',
            gap: '3mm',
            position: 'relative',
          }}>

            {/* QR code — gauche — encodé { id, ticket_num } pour scan bouclage */}
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <QRCodeSVG
                value={contenuQr(commande)}
                size={62}
                level="M"
                style={{ display: 'block' }}
              />
            </div>

            {/* Centre — info principale */}
            <div style={{
              flex: 1,
              display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              textAlign: 'center',
            }}>
              {/* Titre */}
              <p style={{
                fontSize: '9pt', fontWeight: '900', margin: '0 0 0.5mm 0',
                letterSpacing: '1px', textTransform: 'uppercase',
              }}>
                {parametres?.titre_evenement}
              </p>

              {/* Numéro de ticket — info principale */}
              <div style={{
                fontSize: '52pt', fontWeight: '900', lineHeight: 1,
                letterSpacing: '-1px',
              }}>
                {commande.ticket_num}
              </div>

              {/* Nom du sacrifice */}
              <p style={{
                fontSize: '9pt', fontWeight: '800', margin: '1mm 0 0',
                textTransform: 'uppercase', letterSpacing: '0.3px', lineHeight: 1.2,
              }}>
                {commande.sacrifice_name}
              </p>

              {/* Créneau */}
              <p style={{
                fontSize: '8pt', fontWeight: '700', margin: '1mm 0 0',
                textTransform: 'uppercase',
              }}>
                {commande.creneaux_horaires
                  ? `${getJourLabel(commande.creneaux_horaires.date)} — ${formatHeure(commande.creneaux_horaires.heure_debut)}`
                  : 'SANS CRÉNEAU'}
              </p>
            </div>

            {/* Catégorie — badge droite */}
            <div style={{
              flexShrink: 0,
              border: '2.5px solid black', borderRadius: '3mm',
              padding: '2mm 3mm', textAlign: 'center',
              alignSelf: 'center',
            }}>
              <span style={{ fontSize: '7pt', fontWeight: '700', textTransform: 'uppercase', display: 'block', lineHeight: 1 }}>Cat.</span>
              <span style={{ fontSize: '22pt', fontWeight: '900', lineHeight: 1 }}>{commande.categorie}</span>
            </div>

          </div>

          {/* ── Pied de page ── */}
          <div style={{
            borderTop: '1.5px dashed black',
            padding: '1.5mm 4mm 2mm',
            flexShrink: 0,
          }}>
            <p style={{ fontSize: '6pt', fontWeight: '700', margin: '0 0 0.8mm 0', lineHeight: 1.3 }}>
              Aucun remboursement en cas de retard, après la livraison ou en cas de saisie partielle par la DDPP.
            </p>
            <p style={{ fontSize: '6pt', fontWeight: '700', margin: 0, lineHeight: 1 }}>
              {[parametres?.telephone, parametres?.email_contact].filter(Boolean).join(" · ")}
            </p>
          </div>

        </div>
      )}

      {/* ═══════════ MODALE STRIPE GUICHET ═══════════ */}
      {stripeModal && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden animate-fade-in">
          <div className="bg-white dark:bg-slate-800 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-purple-200 dark:border-purple-800">
            <div className="bg-gradient-to-r from-purple-600 to-indigo-600 p-6 text-white">
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center"><FiSmartphone className="text-xl" /></div>
                  <div>
                    <h3 className="text-xl font-black">Lien Stripe Généré</h3>
                    <p className="text-purple-200 text-xs font-medium">Le client doit scanner ou cliquer le lien</p>
                  </div>
                </div>
                <button onClick={() => setStripeModal(null)} className="bg-white/10 hover:bg-white/20 p-2 rounded-full transition-colors"><FiX /></button>
              </div>
              <div className="bg-white/10 rounded-xl px-4 py-2 mt-2 text-center">
                <span className="text-2xl font-black">{(stripeModal.montantCents / 100).toFixed(2)} €</span>
                <span className="text-purple-200 text-sm ml-2">à encaisser</span>
              </div>
            </div>
            <div className="p-6 space-y-5">
              <div className="flex flex-col items-center">
                <p className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-4">Le client scanne ce QR code</p>
                <div className="bg-white p-4 rounded-2xl shadow-inner border-2 border-slate-100">
                  <QRCodeCanvas value={stripeModal.url} size={180} level="H" />
                </div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex items-center gap-3">
                <p className="text-xs font-mono text-slate-500 truncate flex-1">{stripeModal.url}</p>
                <div className="flex gap-2 shrink-0">
                  <button onClick={copierLien} className={`p-2 rounded-lg transition-all text-sm font-bold flex items-center gap-1 ${copiedLink ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}>
                    {copiedLink ? <><FiCheck /> Copié !</> : <><FiCopy /> Copier</>}
                  </button>
                  <a href={stripeModal.url} target="_blank" rel="noreferrer" className="p-2 rounded-lg bg-slate-200 text-slate-600 hover:bg-slate-300 transition-colors"><FiExternalLink /></a>
                </div>
              </div>
              <div className="space-y-3 pt-2">
                <button onClick={verifierPaiementStripe} disabled={checkingStripe} className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg shadow-emerald-500/30 flex items-center justify-center gap-2 transition-all disabled:opacity-50">
                  {checkingStripe ? <><FiRefreshCw className="animate-spin" /> Vérification…</> : <><FiCheckCircle className="text-xl" /> Vérifier le paiement</>}
                </button>
                <button onClick={() => setStripeModal(null)} className="w-full py-3 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-200 transition-colors text-sm">
                  Fermer (le paiement sera enregistré tout seul)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════ MODAL CRÉATION RÉSERVATION ═══════════ */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 max-w-2xl w-full shadow-2xl overflow-y-auto max-h-[90vh]">
            <div className="flex justify-between items-center mb-6 border-b border-slate-100 dark:border-slate-700 pb-4">
              <h3 className="text-2xl font-black text-slate-800 dark:text-white flex items-center gap-2"><FiPlus className="text-indigo-500" /> Créer une réservation</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-red-500 bg-slate-100 dark:bg-slate-700 p-2 rounded-full"><FiX /></button>
            </div>
            <form onSubmit={handleCreateReservation} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Créneau <span className="text-red-500">*</span></label>
                  <select required value={newResaForm.creneau_id} onChange={e => setNewResaForm({ ...newResaForm, creneau_id: e.target.value })} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-indigo-500 dark:text-white">
                    <option value="">-- Choisir un créneau --</option>
                    {creneauxDispo.map(c => (
                      <option key={c.id} value={c.id} disabled={c.places_restantes <= 0}>
                        {getJourLabel(c.date)} à {c.heure_debut.slice(0, 5)}{!c.is_online && ' 🔒'} ({c.places_restantes} tickets)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Catégorie <span className="text-red-500">*</span></label>
                  <select required value={newResaForm.tarif_categorie} onChange={e => { const t = tarifs.find(tar => tar.categorie === e.target.value); setNewResaForm({ ...newResaForm, tarif_categorie: e.target.value, prix_cents: t ? t.prix_cents : 0 }); }} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-indigo-500 dark:text-white">
                    <option value="">-- Choisir une catégorie --</option>
                    {tarifs.map(t => (<option key={t.categorie} value={t.categorie}>Cat. {t.categorie} - {t.nom} ({(t.prix_cents / 100).toFixed(2)}€)</option>))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Prénom <span className="text-red-500">*</span></label>
                  <input required type="text" value={newResaForm.first_name} onChange={e => handleNameChange('first_name', e.target.value)} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-indigo-500 dark:text-white" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Nom <span className="text-red-500">*</span></label>
                  <input required type="text" value={newResaForm.last_name} onChange={e => handleNameChange('last_name', e.target.value)} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-indigo-500 dark:text-white" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Téléphone <span className="text-red-500">*</span></label>
                  <input required type="tel" value={newResaForm.phone} onChange={e => setNewResaForm({ ...newResaForm, phone: e.target.value })} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-indigo-500 dark:text-white" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Email (Optionnel)</label>
                  <input type="email" value={newResaForm.email} onChange={e => setNewResaForm({ ...newResaForm, email: e.target.value })} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-indigo-500 dark:text-white" />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Nom pour le sacrifice <span className="text-red-500">*</span></label>
                  <input required type="text" value={newResaForm.sacrifice_name} onChange={e => { setAutoFillSacrifice(false); setNewResaForm({ ...newResaForm, sacrifice_name: e.target.value }); }} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-indigo-500 dark:text-white" />
                </div>
              </div>
              <div className="mt-6 p-4 bg-indigo-50 dark:bg-indigo-900/30 rounded-xl border border-indigo-100 dark:border-indigo-800 flex justify-between items-center">
                <span className="text-indigo-800 dark:text-indigo-300 font-bold">Total à encaisser ensuite :</span>
                <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400">{(newResaForm.prix_cents / 100).toFixed(2)} €</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <button type="button" onClick={() => setShowCreateModal(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200 transition-colors">Annuler</button>
                <button type="submit" disabled={loadingCreate} className="flex-1 py-4 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 shadow-lg shadow-emerald-500/30 flex justify-center items-center gap-2 transition-all disabled:opacity-50">
                  {loadingCreate ? "Création..." : <>Enregistrer la réservation <FiCheck /></>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════ MODAL ANNULATION TRANSACTION ═══════════ */}
      {showCancelModal && transactionToCancel && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-8 max-w-md w-full shadow-2xl">
            <div className="flex items-center gap-4 mb-4">
              <div className="w-12 h-12 bg-red-100 text-red-600 rounded-full flex items-center justify-center shrink-0"><FiAlertTriangle className="text-2xl" /></div>
              <h3 className="text-xl font-black text-slate-800 dark:text-white">Annuler l'encaissement</h3>
            </div>
            <div className="bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-800 rounded-xl p-4 mb-6">
              <p className="text-slate-600 dark:text-slate-400 text-sm">
                Vous annulez <strong className="text-slate-900 dark:text-white">{(transactionToCancel.montant_cents / 100).toFixed(2)} €</strong> en <strong className="uppercase">{transactionToCancel.moyen_paiement}</strong> du {new Date(transactionToCancel.created_at).toLocaleString('fr-FR')}.
              </p>
              <p className="text-xs text-red-600 font-bold mt-2">Cette annulation restera visible dans la comptabilité.</p>
            </div>
            <form onSubmit={confirmAnnulerTransaction} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Motif de l'annulation <span className="text-red-500">*</span></label>
                <textarea required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Ex: Erreur de frappe, trop perçu..." className="w-full p-4 bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium outline-none focus:border-red-500 dark:text-white resize-none" rows="3"></textarea>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowCancelModal(false)} disabled={loadingCancel} className="flex-1 py-4 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200 disabled:opacity-50 transition-colors">Retour</button>
                <button type="submit" disabled={loadingCancel || !cancelReason.trim()} className="flex-1 py-4 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 shadow-lg shadow-red-500/30 flex justify-center items-center gap-2 disabled:opacity-50 transition-all">
                  {loadingCancel ? "Traitement..." : <>Confirmer <FiTrash2 /></>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════ MODAL AJOUT / RETRAIT DE CAISSE ═══════════ */}
      {mouvement && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <form onSubmit={enregistrerMouvement} className="bg-white dark:bg-slate-800 rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="text-2xl font-black text-slate-800 dark:text-white">Ajout ou retrait d'espèces</h3>
            <div className="grid grid-cols-2 gap-2">
              {[["retrait_caisse", "Retrait"], ["ajout_caisse", "Ajout"]].map(([type, label]) => (
                <button key={type} type="button" aria-pressed={mouvement.type === type} onClick={() => setMouvement({ ...mouvement, type })} className={`py-3 rounded-xl font-bold border-2 ${mouvement.type === type ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500"}`}>{label}</button>
              ))}
            </div>
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">Montant en euros
              <input autoFocus required type="text" inputMode="decimal" value={mouvement.montant} onChange={(e) => setMouvement({ ...mouvement, montant: e.target.value })} className="mt-1 w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 dark:text-white" />
            </label>
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">Motif
              <input required type="text" value={mouvement.motif} onChange={(e) => setMouvement({ ...mouvement, motif: e.target.value })} placeholder="Ex : dépôt au coffre" className="mt-1 w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 dark:text-white" />
            </label>
            <div className="flex gap-3">
              <button type="button" onClick={() => setMouvement(null)} className="flex-1 py-4 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200">Annuler</button>
              <button type="submit" className="flex-1 py-4 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700">Enregistrer</button>
            </div>
          </form>
        </div>
      )}

      {/* ═══════════ MODAL OUVERTURE CAISSE ═══════════ */}
      {showOuvertureModal && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-8 max-w-md w-full shadow-2xl">
            <h3 className="text-2xl font-black text-slate-800 dark:text-white mb-2">Ouverture de Caisse</h3>
            <p className="text-slate-500 mb-6 text-sm">Déclarez la monnaie en espèces présente dans votre tiroir-caisse. Ce montant sera enregistré dans la comptabilité.</p>
            <form onSubmit={handleOuvrirCaisse}>
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Fond de caisse (Espèces)</label>
              <div className="relative mb-6">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none"><span className="text-slate-400 font-bold">€</span></div>
                <input type="text" inputMode="decimal" value={fondDeCaisse} onChange={(e) => setFondDeCaisse(e.target.value)} required className="w-full pl-10 pr-4 py-4 bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 rounded-xl text-xl font-bold outline-none focus:border-indigo-500 dark:text-white" placeholder="Ex: 50.00" />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setShowOuvertureModal(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200">Annuler</button>
                <button type="submit" className="flex-1 py-4 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700">Ouvrir la caisse</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════ MODAL CLÔTURE CAISSE ═══════════ */}
      {showClotureModal && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-lg w-full shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
            {/* Header clôture */}
            <div className="p-6 border-b border-slate-100 dark:border-slate-700 shrink-0">
              <h3 className="text-2xl font-black text-slate-800 dark:text-white mb-1 flex items-center gap-2"><FiArchive /> Clôture de Caisse</h3>
              <p className="text-slate-500 text-sm">Fin de journée. Vérifiez les transactions puis comptez physiquement.</p>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">

            {/* Récap transactions du jour */}
            {clotureTransactions.length > 0 && (
              <div>
                <p className="text-xs font-black text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <FiList size={11} /> Transactions de la session ({clotureTransactions.filter(t => t.type_mouvement === 'encaissement').length} encaissements)
                </p>
                <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700/50">
                  {clotureTransactions.filter(t => t.type_mouvement !== 'fond_caisse').map((tx) => {
                    const m = Number(tx.montant_cents) / 100;
                    const isNeg = m < 0;
                    return (
                      <div key={tx.id} className={`flex items-center justify-between px-3 py-2 text-xs ${isNeg ? "bg-red-50 dark:bg-red-900/10" : "bg-white dark:bg-slate-800"}`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-slate-400 font-mono shrink-0">
                            {new Date(tx.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                          </span>
                          <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-black ${
                            isNeg ? "bg-red-100 text-red-600"
                            : tx.moyen_paiement === 'especes' ? "bg-emerald-100 text-emerald-700"
                            : tx.moyen_paiement === 'cb' ? "bg-blue-100 text-blue-700"
                            : "bg-purple-100 text-purple-700"
                          }`}>
                            {isNeg ? "Annul." : tx.moyen_paiement === 'especes' ? "Esp." : tx.moyen_paiement === 'cb' ? "CB" : "Stripe"}
                          </span>
                          {tx.ticket_num && (
                            <span className="bg-indigo-50 text-indigo-600 px-1 py-0.5 rounded font-black shrink-0">#{tx.ticket_num}</span>
                          )}
                        </div>
                        <span className={`font-black shrink-0 ml-2 ${isNeg ? "text-red-500" : "text-emerald-600"}`}>
                          {m >= 0 ? "+" : ""}{m.toFixed(2)} €
                        </span>
                      </div>
                    );
                  })}
                </div>
                {/* Total net */}
                <div className="flex justify-between items-center mt-1 px-3 py-2 bg-slate-100 dark:bg-slate-700 rounded-xl">
                  <span className="text-xs font-black text-slate-500 uppercase">Net encaissé</span>
                  <span className="font-black text-sm text-teal-600">
                    {(clotureTransactions.filter(t => t.type_mouvement !== 'fond_caisse').reduce((s, t) => s + Number(t.montant_cents), 0) / 100).toFixed(2)} €
                  </span>
                </div>
              </div>
            )}

            <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl space-y-2 border border-slate-200 dark:border-slate-700">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Attendu par le système (comptabilité)</p>
              <div className="flex justify-between font-bold"><span className="text-slate-600 dark:text-slate-300">Espèces (inclut fond initial)</span><span className="text-slate-900 dark:text-white">{(theoriqueCaisse.especes / 100).toFixed(2)} €</span></div>
              <div className="flex justify-between font-bold"><span className="text-slate-600 dark:text-slate-300">Carte Bancaire (TPE)</span><span className="text-slate-900 dark:text-white">{(theoriqueCaisse.cb / 100).toFixed(2)} €</span></div>
            </div>
            <form onSubmit={handleCloturerCaisse} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Espèces réelles</label>
                  <div className="relative"><input type="text" inputMode="decimal" value={reelEspeces} onChange={(e) => setReelEspeces(e.target.value)} required className="w-full pl-4 pr-8 py-3 bg-white dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-600 rounded-xl font-bold outline-none focus:border-indigo-500 dark:text-white" placeholder="0.00" /><span className="absolute right-3 top-3 text-slate-400 font-bold">€</span></div>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Total CB réel</label>
                  <div className="relative"><input type="text" inputMode="decimal" value={reelCb} onChange={(e) => setReelCb(e.target.value)} required className="w-full pl-4 pr-8 py-3 bg-white dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-600 rounded-xl font-bold outline-none focus:border-indigo-500 dark:text-white" placeholder="0.00" /><span className="absolute right-3 top-3 text-slate-400 font-bold">€</span></div>
                </div>
              </div>
              {ecartDetecte && (
                <div className="p-4 bg-orange-50 border border-orange-200 rounded-xl mt-4">
                  <p className="text-orange-800 font-bold flex items-center gap-2 mb-2"><FiAlertTriangle /> Un écart a été détecté</p>
                  <textarea value={justification} onChange={(e) => setJustification(e.target.value)} required placeholder="Justifiez cet écart pour la comptabilité..." className="w-full p-3 border border-orange-200 rounded-lg text-sm outline-none focus:border-orange-500 bg-white" rows="2"></textarea>
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowClotureModal(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200">Annuler</button>
                <button type="submit" className="flex-1 py-4 bg-slate-900 text-white font-bold rounded-xl hover:bg-black">Valider Clôture</button>
              </div>
            </form>
            </div>{/* fin flex-1 overflow */}
          </div>
        </div>
      )}

      {/* ═══════════ MODAL HISTORIQUE CAISSE ═══════════ */}
      {showHistoCaisse && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden animate-fade-in">
          <div className="bg-white dark:bg-slate-800 w-full max-w-3xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden">

            {/* Header */}
            <div className="p-6 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/20 flex justify-between items-center shrink-0">
              <div className="flex items-center gap-3">
                {histoDetailSession && (
                  <button onClick={() => { setHistoDetailSession(null); setHistoDetailTx([]); }} className="p-1.5 bg-white dark:bg-slate-700 rounded-lg shadow-sm hover:bg-slate-100 transition-all">
                    <FiChevronLeft />
                  </button>
                )}
                <div>
                  <h3 className="font-black text-xl text-slate-800 dark:text-white flex items-center gap-2">
                    <FiDatabase className="text-indigo-500" />
                    {histoDetailSession ? `Session du ${new Date(histoDetailSession.created_at).toLocaleDateString("fr-FR")}` : "Historique de mes caisses"}
                  </h3>
                  <p className="text-slate-500 text-sm mt-0.5">
                    {histoDetailSession
                      ? `${histoDetailSession.vendeur_email} — ${histoDetailTx.length} transaction(s)`
                      : `${histoCaisses.length} session(s) — ${userEmail}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {histoDetailSession && histoDetailTx.length > 0 && (
                  <button
                    onClick={() => exportSession(histoDetailSession, histoDetailTx)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded-xl text-xs font-bold hover:bg-emerald-200 transition-all"
                  >
                    <FiDownload size={13} /> Exporter (CSV)
                  </button>
                )}
                <button onClick={() => { setShowHistoCaisse(false); setHistoDetailSession(null); setHistoDetailTx([]); }} className="p-2 bg-white dark:bg-slate-700 rounded-full shadow-sm hover:rotate-90 transition-all">
                  <FiX />
                </button>
              </div>
            </div>

            {/* Contenu */}
            <div className="flex-1 overflow-y-auto">
              {!histoDetailSession ? (
                // ── Liste des sessions ──
                loadingHistoCaisse ? (
                  <div className="p-12 text-center text-slate-400 animate-pulse font-bold">Chargement…</div>
                ) : histoCaisses.length === 0 ? (
                  <div className="p-12 text-center text-slate-400 font-bold">Aucune session de caisse trouvée.</div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-700/50">
                    {histoCaisses.map((session) => {
                      const ecartTotal = Math.abs(session.ecart_especes_cents || 0) + Math.abs(session.ecart_cb_cents || 0);
                      const hasEcart = session.statut === "cloturee" && ecartTotal > 0;
                      return (
                        <div key={session.id} className="p-4 hover:bg-slate-50 dark:hover:bg-slate-700/20 transition-colors">
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3 min-w-0">
                              {/* Statut */}
                              {session.statut === "ouverte" ? (
                                <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded-full text-[11px] font-black">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Ouverte
                                </span>
                              ) : (
                                <span className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black ${hasEcart ? "bg-orange-100 text-orange-700" : "bg-slate-100 text-slate-600"}`}>
                                  <FiLock size={9} /> {hasEcart ? "Écart" : "OK"}
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800 dark:text-white text-sm">
                                  {new Date(session.created_at).toLocaleDateString("fr-FR", { weekday: "long", day: "2-digit", month: "long" })}
                                </p>
                                <p className="text-xs text-slate-400">
                                  {new Date(session.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                                  {session.heure_cloture && ` → ${new Date(session.heure_cloture).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`}
                                  {" · Fond : "}{(session.fond_caisse_initial_cents || 0) / 100} €
                                </p>
                              </div>
                            </div>

                            {/* Montants clôture */}
                            {session.statut === "cloturee" && (
                              <div className="flex items-center gap-4 shrink-0 text-right">
                                <div>
                                  <p className="text-[10px] font-bold text-slate-400 uppercase">Espèces réelles</p>
                                  <p className="font-black text-emerald-600 text-sm">{session.total_reel_especes_cents != null ? (session.total_reel_especes_cents / 100).toFixed(2) + " €" : "—"}</p>
                                  {(session.ecart_especes_cents || 0) !== 0 && (
                                    <p className={`text-[10px] font-bold ${session.ecart_especes_cents > 0 ? "text-blue-500" : "text-red-500"}`}>
                                      {session.ecart_especes_cents > 0 ? "+" : ""}{(session.ecart_especes_cents / 100).toFixed(2)} €
                                    </p>
                                  )}
                                </div>
                                <div>
                                  <p className="text-[10px] font-bold text-slate-400 uppercase">CB réel</p>
                                  <p className="font-black text-blue-600 text-sm">{session.total_reel_cb_cents != null ? (session.total_reel_cb_cents / 100).toFixed(2) + " €" : "—"}</p>
                                  {(session.ecart_cb_cents || 0) !== 0 && (
                                    <p className={`text-[10px] font-bold ${session.ecart_cb_cents > 0 ? "text-blue-500" : "text-red-500"}`}>
                                      {session.ecart_cb_cents > 0 ? "+" : ""}{(session.ecart_cb_cents / 100).toFixed(2)} €
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}

                            <button
                              onClick={() => handleOpenHistoDetail(session)}
                              className="shrink-0 flex items-center gap-1.5 px-3 py-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-all"
                            >
                              <FiList size={12} /> Transactions
                            </button>
                          </div>
                          {session.justification_ecart && (
                            <p className="text-xs text-orange-600 dark:text-orange-400 mt-2 ml-1 italic">
                              Justif. écart : {session.justification_ecart}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                // ── Détail des transactions d'une session ──
                loadingHistoDetail ? (
                  <div className="p-12 text-center text-slate-400 animate-pulse font-bold">Chargement…</div>
                ) : histoDetailTx.length === 0 ? (
                  <div className="p-12 text-center text-slate-400 font-bold">Aucune transaction dans cette session.</div>
                ) : (
                  <>
                    {/* Résumé rapide */}
                    <div className="grid grid-cols-3 gap-3 p-4 border-b border-slate-100 dark:border-slate-700">
                      {[
                        { label: "Espèces", val: histoDetailTx.filter(t => t.moyen_paiement === 'especes').reduce((s, t) => s + Number(t.montant_cents), 0), color: "text-emerald-600" },
                        { label: "CB", val: histoDetailTx.filter(t => t.moyen_paiement === 'cb').reduce((s, t) => s + Number(t.montant_cents), 0), color: "text-blue-600" },
                        { label: "Stripe", val: histoDetailTx.filter(t => t.moyen_paiement?.startsWith('stripe')).reduce((s, t) => s + Number(t.montant_cents), 0), color: "text-purple-600" },
                      ].map(({ label, val, color }) => (
                        <div key={label} className="bg-slate-50 dark:bg-slate-900/30 rounded-xl p-3 text-center">
                          <p className="text-[10px] font-bold text-slate-400 uppercase">{label}</p>
                          <p className={`font-black text-base ${color}`}>{(val / 100).toFixed(2)} €</p>
                        </div>
                      ))}
                    </div>
                    {/* Liste */}
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-900/30 sticky top-0">
                        <tr>
                          <th className="p-3 text-xs font-black text-slate-400 uppercase">Heure</th>
                          <th className="p-3 text-xs font-black text-slate-400 uppercase">Type</th>
                          <th className="p-3 text-xs font-black text-slate-400 uppercase">Moyen</th>
                          <th className="p-3 text-xs font-black text-slate-400 uppercase">Ticket</th>
                          <th className="p-3 text-xs font-black text-slate-400 uppercase text-right">Montant</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                        {histoDetailTx.map((tx) => {
                          const m = Number(tx.montant_cents) / 100;
                          return (
                            <tr key={tx.id} className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-700/20 ${m < 0 ? "bg-red-50/50 dark:bg-red-900/5" : ""}`}>
                              <td className="p-3 text-xs text-slate-500 whitespace-nowrap">
                                {new Date(tx.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                              </td>
                              <td className="p-3 text-xs font-bold text-slate-700 dark:text-slate-300 capitalize">{tx.type_mouvement}</td>
                              <td className="p-3">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                  tx.moyen_paiement === 'especes' ? "bg-emerald-100 text-emerald-700"
                                  : tx.moyen_paiement === 'cb' ? "bg-blue-100 text-blue-700"
                                  : "bg-purple-100 text-purple-700"
                                }`}>{tx.moyen_paiement}</span>
                              </td>
                              <td className="p-3 text-xs font-mono">
                                {tx.ticket_num ? (
                                  <span className="bg-indigo-50 text-indigo-600 px-1.5 py-0.5 rounded font-black">#{tx.ticket_num}</span>
                                ) : "—"}
                              </td>
                              <td className={`p-3 text-right text-sm font-black ${m < 0 ? "text-red-500" : "text-emerald-600"}`}>
                                {m >= 0 ? "+" : ""}{m.toFixed(2)} €
                                {tx.motif && <p className="text-[10px] text-red-400 font-normal">{tx.motif}</p>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-slate-50 dark:bg-slate-900/30 border-t-2 border-slate-200 dark:border-slate-700">
                        <tr>
                          <td colSpan={4} className="p-3 text-xs font-black text-slate-500 uppercase">Net total</td>
                          <td className={`p-3 text-right font-black text-base ${histoDetailTx.reduce((s, t) => s + Number(t.montant_cents), 0) >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                            {(histoDetailTx.reduce((s, t) => s + Number(t.montant_cents), 0) / 100).toFixed(2)} €
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════ MODALE SCANNER ═══════════ */}
      {showScanner && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex flex-col items-center justify-center p-4 print:hidden">
          <button onClick={() => setShowScanner(false)} className="absolute top-6 right-6 text-white bg-white/10 p-3 rounded-full hover:bg-white/20"><FiX className="text-3xl" /></button>
          <div className="w-full max-w-md bg-black rounded-3xl overflow-hidden border-4 border-indigo-500 shadow-2xl relative aspect-square"><Scanner onScan={handleScan} /></div>
        </div>
      )}
    </div>
  );
}