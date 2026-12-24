import { useCallback, useEffect, useRef, useState } from "react";
import { exiger, rpc, supabase, toutCharger } from "../lib/supabase";
import { appelerApi } from "../lib/api";
import { logAction } from "../lib/journal";
import { calculerFinances, dateLocale, enCentimes, filtreRecherche, heure, montant, nomDuCreneau, nomDuJour, statutMetier, STATUTS_BASE, telecharger } from "../lib/outils";
import {
  FiList, FiSearch, FiDownload, FiCheckCircle, FiClock, FiCreditCard,
  FiAlertCircle, FiTag, FiUser, FiPhone, FiMail, FiCalendar, FiDollarSign, FiX, FiFileText, FiArrowRight, FiLink,
  FiMessageSquare, FiSend, FiLoader, FiTrash2, FiFilter, FiEdit, FiSave, FiChevronDown, FiSmartphone,
  FiArrowUp, FiArrowDown, FiGlobe, FiSliders, FiEdit3, FiRotateCcw, FiRepeat
} from "react-icons/fi";
import { useNotification } from "../contexts/NotificationContext";

// ─── Constantes de statut ─────────────────────────────────────────────────────
const STATUT_OPTIONS = [
  { value: "",        label: "Tous les statuts", color: "text-slate-500"   },
  { value: "attente", label: "En attente",       color: "text-slate-600"   },
  { value: "reserve", label: "Réservé",          color: "text-orange-600"  },
  { value: "paye",    label: "Payé",             color: "text-blue-600"    },
  { value: "bouclee", label: "Bouclée",          color: "text-emerald-600" },
  { value: "annule",  label: "Annulé",           color: "text-red-600"     },
];

// ─── Sources de paiement ─────────────────────────────────────────────────────
const PAYMENT_SOURCES = [
  { value: "",               label: "Toutes les sources", icon: null,           color: "text-slate-500",  bg: "bg-slate-100",   border: "border-slate-200"   },
  { value: "stripe_web",     label: "Stripe Web",         icon: FiGlobe,        color: "text-indigo-600", bg: "bg-indigo-50",   border: "border-indigo-200"  },
  { value: "stripe_guichet", label: "Stripe Guichet",     icon: FiSmartphone,   color: "text-purple-600", bg: "bg-purple-50",   border: "border-purple-200"  },
  { value: "cb",             label: "Carte Bancaire",     icon: FiCreditCard,   color: "text-blue-600",   bg: "bg-blue-50",     border: "border-blue-200"    },
  { value: "especes",        label: "Espèces",            icon: FiDollarSign,   color: "text-emerald-600",bg: "bg-emerald-50",  border: "border-emerald-200" },
];

// ─── Options de tri ───────────────────────────────────────────────────────────
const SORT_OPTIONS = [
  { value: "created_at", label: "Date d'ajout"  },
  { value: "ticket_num", label: "N° Ticket"     },
  { value: "contact_last_name", label: "Nom client" },
];

const getMoyenLabel = (moyen) => PAYMENT_SOURCES.find((p) => p.value === moyen)?.label ?? moyen ?? "Inconnu";

const SELECTION = "*, creneaux_horaires(date, heure_debut)";
const COLONNES_RECHERCHE = ["contact_last_name", "contact_first_name", "contact_phone", "contact_email", "sacrifice_name", "numero_boucle", "note_interne", "stripe_ref"];
const COORDONNEES = ["contact_last_name", "contact_first_name", "contact_phone", "contact_email", "sacrifice_name", "note_interne"];
const LIBELLES_STATUT = Object.fromEntries(STATUT_OPTIONS.map((s) => [s.value, s.label]));
const COULEURS_EXPORT = { annule: "FFFEE2E2", bouclee: "FFDBEAFE", paye: "FFD1FAE5", reserve: "FFFFEDD5" };

function BoutonTri({ champ, libelle, sortField, sortDir, onTri }) {
  const actif = sortField === champ;
  const Fleche = actif && sortDir === "asc" ? FiArrowUp : FiArrowDown;
  return (
    <button onClick={() => onTri(champ)} className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border ${actif ? "bg-teal-600 text-white border-teal-600" : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:bg-slate-200"}`}>
      {libelle} <Fleche className={actif ? "" : "opacity-30"} />
    </button>
  );
}

export default function Tableau({ changeTab, userRole, cible }) {
  const { showNotification } = useNotification();
  const estAdmin = userRole === "admin_global" || userRole === "admin_site";
  const [commandes, setCommandes]           = useState([]);
  const [total, setTotal]                   = useState(0);
  const [compteurs, setCompteurs]           = useState({ statuts: {}, categories: {} });
  const [joursConfig, setJoursConfig]       = useState([]);
  const [creneauxConfig, setCreneauxConfig] = useState([]);
  const [tarifs, setTarifs]                 = useState([]);
  const [loading, setLoading]               = useState(true);

  // ── Filtres, tous appliqués par la base ──────────────────────────────────
  const [searchTerm, setSearchTerm]           = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterDate, setFilterDate]           = useState("");
  const [filterCreneauId, setFilterCreneauId] = useState("");
  const [filterStatut, setFilterStatut]       = useState("");
  const [filterSource, setFilterSource]       = useState("");
  const [filterCategorie, setFilterCategorie] = useState("");
  const [sortField, setSortField]             = useState("ticket_num");
  const [sortDir, setSortDir]                 = useState("desc");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [limit, setLimit] = useState(50);
  const hasMore = total > commandes.length;

  // ── Dossier ouvert ───────────────────────────────────────────────────────
  const [selectedOrder, setSelectedOrder]   = useState(null);
  const [orderHistory, setOrderHistory]     = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sendingMail, setSendingMail]       = useState(false);
  const [isEditing, setIsEditing]           = useState(false);
  const [editFormData, setEditFormData]     = useState({});
  const [isSaving, setIsSaving]             = useState(false);
  const [noteDraft, setNoteDraft]           = useState("");
  const [editingNote, setEditingNote]       = useState(false);
  const [savingNote, setSavingNote]         = useState(false);
  const [annulation, setAnnulation]         = useState(null); // { motif, stock }
  const [isDeleting, setIsDeleting]         = useState(false);
  const [isUnbouclaging, setIsUnbouclaging] = useState(false);
  const computedFinances = selectedOrder && calculerFinances(orderHistory, selectedOrder.montant_total_cents);

  const [showMailModal, setShowMailModal]         = useState(false);
  const [customMailSubject, setCustomMailSubject] = useState("");
  const [customMailBody, setCustomMailBody]       = useState("");
  const [sendingCustomMail, setSendingCustomMail] = useState(false);
  const [showSmsModal, setShowSmsModal]           = useState(false);
  const [customSmsBody, setCustomSmsBody]         = useState("");
  const [sendingCustomSms, setSendingCustomSms]   = useState(false);

  // ── Changement de place ──────────────────────────────────────────────────
  const [switchMode, setSwitchMode]                   = useState(false);
  const [switchStep, setSwitchStep]                   = useState(0); // 0=choix du ticket 1=vérification 2=destination 3=confirmation
  const [switchSource, setSwitchSource]               = useState(null);
  const [switchSourceHistory, setSwitchSourceHistory] = useState([]);
  const [switchDestNum, setSwitchDestNum]             = useState("");
  const [switchDest, setSwitchDest]                   = useState(null);
  const [switchLoading, setSwitchLoading]             = useState(false);

  /** Lance une action, affiche l'erreur expliquée par le serveur, et indique si elle a réussi. */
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

  useEffect(() => {
    Promise.all([
      exiger(supabase.from("jours_fete").select("*").order("numero")),
      exiger(supabase.from("creneaux_horaires").select("*").order("date").order("heure_debut")),
      exiger(supabase.from("tarifs").select("*").order("categorie")),
    ]).then(([jours, creneaux, listeTarifs]) => {
      setJoursConfig(jours);
      setCreneauxConfig(creneaux);
      setTarifs(listeTarifs);
    }).catch(() => showNotification("Les créneaux n'ont pas pu être chargés.", "error"));
  }, [showNotification]);

  useEffect(() => {
    const attente = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 400);
    return () => clearTimeout(attente);
  }, [searchTerm]);

  // ── Requête du registre ──────────────────────────────────────────────────
  const requeteRegistre = useCallback((colonnes, options, sauf) => {
    let requete = supabase.from("commandes").select(colonnes, options).not("statut", "in", "(disponible,brouillon)");
    if (filterCreneauId) requete = requete.eq("creneau_id", filterCreneauId);
    else if (filterDate) requete = requete.in("creneau_id", creneauxConfig.filter((c) => c.date === filterDate).map((c) => c.id));
    if (debouncedSearch) {
      const numero = /^#?(\d{1,6})$/.exec(debouncedSearch)?.[1];
      requete = requete.or(`${filtreRecherche(debouncedSearch, COLONNES_RECHERCHE)}${numero ? `,ticket_num.eq.${numero}` : ""}`);
    }
    if (filterSource) requete = requete.contains("sources_paiement", [filterSource]);
    if (filterStatut && sauf !== "statut") requete = requete.in("statut", STATUTS_BASE[filterStatut]);
    if (filterCategorie && sauf !== "categorie") requete = requete.eq("categorie", filterCategorie);
    return requete;
  }, [creneauxConfig, debouncedSearch, filterCategorie, filterCreneauId, filterDate, filterSource, filterStatut]);

  const requeteTriee = useCallback(
    () => requeteRegistre(SELECTION).order(sortField, { ascending: sortDir === "asc" }).order("id"),
    [requeteRegistre, sortField, sortDir],
  );

  // Une réponse en retard ne doit pas remplacer celle d'une recherche plus récente
  const demande = useRef(0);
  const fetchData = useCallback(async () => {
    const numero = ++demande.current;
    setLoading(true);
    const compter = async (requete) => {
      const { count, error } = await requete;
      if (error) throw error;
      return count;
    };
    const tete = { count: "exact", head: true };
    const statuts = Object.keys(STATUTS_BASE);
    try {
      const [lignes, nombre, parStatut, parCategorie] = await Promise.all([
        toutCharger(requeteTriee, limit),
        compter(requeteRegistre("id", tete)),
        Promise.all(statuts.map((s) => compter(requeteRegistre("id", tete, "statut").in("statut", STATUTS_BASE[s])))),
        Promise.all(tarifs.map((t) => compter(requeteRegistre("id", tete, "categorie").eq("categorie", t.categorie)))),
      ]);
      if (numero !== demande.current) return;
      setCommandes(lignes);
      setTotal(nombre);
      setCompteurs({
        statuts: Object.fromEntries(statuts.map((s, i) => [s, parStatut[i]])),
        categories: Object.fromEntries(tarifs.map((t, i) => [t.categorie, parCategorie[i]])),
      });
    } catch {
      if (numero === demande.current) showNotification("Le registre n'a pas pu être chargé.", "error");
    } finally {
      if (numero === demande.current) setLoading(false);
    }
  }, [limit, requeteRegistre, requeteTriee, showNotification, tarifs]);

  const recharger = useRef(fetchData);
  useEffect(() => {
    recharger.current = fetchData;
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    let attente;
    // Plusieurs changements rapprochés ne déclenchent qu'un seul rechargement
    const canal = supabase.channel("registre")
      .on("postgres_changes", { event: "*", schema: "public", table: "commandes" }, () => {
        clearTimeout(attente);
        attente = setTimeout(() => recharger.current(), 1500);
      })
      .subscribe();
    return () => {
      clearTimeout(attente);
      supabase.removeChannel(canal);
    };
  }, []);

  // ── Dossier ──────────────────────────────────────────────────────────────
  const ouvrirDossier = useCallback(async (id) => {
    setLoadingHistory(true);
    setIsEditing(false);
    setEditingNote(false);
    setAnnulation(null);
    try {
      const [cmd, historique] = await Promise.all([
        exiger(supabase.from("commandes").select(SELECTION).eq("id", id).maybeSingle()),
        exiger(supabase.from("comptabilite").select("*").eq("commande_id", id).order("created_at", { ascending: false })),
      ]);
      if (!cmd) return showNotification("Dossier introuvable.", "error");
      setSelectedOrder(cmd);
      setOrderHistory(historique);
      setNoteDraft(cmd.note_interne || "");
    } catch {
      showNotification("Le dossier n'a pas pu être chargé.", "error");
    } finally {
      setLoadingHistory(false);
    }
  }, [showNotification]);

  useEffect(() => {
    if (!cible) return;
    async function ouvrirCible() {
      if (cible.id) return ouvrirDossier(cible.id);
      try {
        const trouves = await exiger(supabase.from("commandes").select("id, statut").eq("ticket_num", cible.ticket).not("statut", "in", "(disponible,brouillon)"));
        const actif = trouves.find((c) => statutMetier(c) !== "annule") ?? trouves[0];
        if (actif) ouvrirDossier(actif.id);
        else showNotification(`Le ticket #${cible.ticket} n'a pas de réservation.`, "info");
      } catch {
        showNotification("Le dossier n'a pas pu être ouvert.", "error");
      }
    }
    ouvrirCible();
  }, [cible, ouvrirDossier, showNotification]);

  const handleCloseModal = () => {
    setSelectedOrder(null);
    setIsEditing(false);
    setEditingNote(false);
    setAnnulation(null);
  };

  const startEditing = () => {
    setEditFormData({ ...selectedOrder, montant_total_euros: montant(selectedOrder.montant_total_cents) });
    setIsEditing(true);
  };
  const cancelEditing = () => setIsEditing(false);

  const handleSaveEdit = async () => {
    const f = editFormData;
    const prix = enCentimes(f.montant_total_euros);
    if (prix === null) return showNotification("Le prix de vente est invalide.", "error");
    let id = selectedOrder.id;
    await agir(async () => {
      const modifications = Object.fromEntries(COORDONNEES
        .map((champ) => [champ, f[champ]?.trim() || null])
        .filter(([champ, valeur]) => valeur !== (selectedOrder[champ] || null)));
      if (Object.keys(modifications).length) {
        await exiger(supabase.from("commandes").update(modifications).eq("id", id).select("id").single());
        logAction("MODIFICATION", "COMMANDE", { action: "Modification du dossier", ticket: selectedOrder.ticket_num, champs: Object.keys(modifications) });
      }
      if (prix !== selectedOrder.montant_total_cents || f.categorie !== selectedOrder.categorie) {
        await rpc("changer_tarif", { p_commande_id: id, p_categorie: f.categorie, p_prix_cents: estAdmin ? prix : null });
      }
      if (f.creneau_id && f.creneau_id !== selectedOrder.creneau_id) {
        const place = await rpc("changer_place", { p_source_id: id, p_dest_creneau: f.creneau_id });
        id = place.id;
        showNotification(`Créneau changé. Le nouveau numéro de ticket est ${place.ticket_num} : renvoyez le billet au client.`, "success");
      } else {
        showNotification("Modifications enregistrées.", "success");
      }
    }, setIsSaving);
    // Même après une erreur, on affiche ce qui est réellement enregistré
    await Promise.all([ouvrirDossier(id), fetchData()]);
  };

  const handleSaveNote = () => agir(async () => {
    const note = noteDraft.trim() || null;
    await exiger(supabase.from("commandes").update({ note_interne: note }).eq("id", selectedOrder.id).select("id").single());
    logAction("MODIFICATION", "COMMANDE", { action: note ? "Note interne modifiée" : "Note interne supprimée", ticket: selectedOrder.ticket_num });
    showNotification(note ? "Note enregistrée." : "Note supprimée.", "success");
    await ouvrirDossier(selectedOrder.id);
  }, setSavingNote);

  const handleCancelNote = () => {
    setNoteDraft(selectedOrder?.note_interne || "");
    setEditingNote(false);
  };

  const handlePrendreEnCharge = () => changeTab("prise_en_charge", { id: selectedOrder.id });

  // ── Messages au client ───────────────────────────────────────────────────
  const renvoyerBillet = (cmd) => agir(async () => {
    await appelerApi("send-ticket-email", { commandeId: cmd.id });
    showNotification("Billet envoyé par email.", "success");
  }, setSendingMail);

  const envoyerConfirmationSms = (cmd) => agir(async () => {
    await appelerApi("send-sms", { commandeId: cmd.id, type: "confirmation" });
    showNotification("SMS de confirmation envoyé.", "success");
  }, setSendingCustomSms);

  const handleSendCustomMail = (e) => {
    e.preventDefault();
    return agir(async () => {
      await appelerApi("send-custom-email", { commandeId: selectedOrder.id, subject: customMailSubject, message: customMailBody, type: "libre" });
      showNotification("Email envoyé.", "success");
      setShowMailModal(false); setCustomMailSubject(""); setCustomMailBody("");
    }, setSendingCustomMail);
  };

  const handleSendCustomSms = (e) => {
    e.preventDefault();
    return agir(async () => {
      await appelerApi("send-sms", { commandeId: selectedOrder.id, message: customSmsBody, type: "libre" });
      showNotification("SMS envoyé.", "success");
      setShowSmsModal(false); setCustomSmsBody("");
    }, setSendingCustomSms);
  };

  // ── Annulations (administrateurs) ────────────────────────────────────────
  const handleAnnulerDossier = (e) => {
    e.preventDefault();
    return agir(async () => {
      await rpc("annuler_commande", { p_commande_id: selectedOrder.id, p_motif: annulation.motif, p_remettre_en_stock: annulation.stock });
      showNotification("Réservation annulée.", "success");
      await Promise.all([ouvrirDossier(selectedOrder.id), fetchData()]);
    }, setIsDeleting);
  };

  const handleAnnulerBouclage = async () => {
    if (!window.confirm(`Annuler le bouclage du ticket #${selectedOrder.ticket_num} ?`)) return;
    await agir(async () => {
      await rpc("annuler_bouclage", { p_commande_id: selectedOrder.id });
      showNotification("Bouclage annulé.", "success");
      await Promise.all([ouvrirDossier(selectedOrder.id), fetchData()]);
    }, setIsUnbouclaging);
  };

  // ── Changement de place ──────────────────────────────────────────────────
  const handleCancelSwitch = () => {
    setSwitchMode(false);
    setSwitchStep(0);
    setSwitchSource(null);
    setSwitchDest(null);
    setSwitchDestNum("");
    setSwitchSourceHistory([]);
  };

  const handleStartSwitch = () => {
    handleCancelSwitch();
    setSelectedOrder(null);
    setSwitchMode(true);
  };

  const handleSelectSwitchSource = (cmd) => {
    if (["bouclee", "annule"].includes(statutMetier(cmd))) return showNotification("Ce ticket ne peut pas être déplacé.", "error");
    return agir(async () => {
      setSwitchSourceHistory(await exiger(supabase.from("comptabilite").select("*").eq("commande_id", cmd.id).order("created_at")));
      setSwitchSource(cmd);
      setSwitchStep(1);
    }, setSwitchLoading);
  };

  const handleLookupSwitchDest = () => {
    const numero = Number(switchDestNum);
    if (!Number.isInteger(numero) || numero <= 0) return showNotification("Entrez un numéro de ticket valide.", "error");
    return agir(async () => {
      const [libre] = await exiger(supabase.from("commandes").select(SELECTION).eq("ticket_num", numero).eq("statut", "disponible").limit(1));
      if (!libre) throw new Error(`Le ticket #${numero} n'est pas libre.`);
      setSwitchDest(libre);
      setSwitchStep(3);
    }, setSwitchLoading);
  };

  const handleConfirmSwitch = () => agir(async () => {
    await rpc("changer_place", { p_source_id: switchSource.id, p_dest_ticket: switchDest.ticket_num });
    showNotification(`Place changée : ticket #${switchSource.ticket_num} vers #${switchDest.ticket_num}. Renvoyez le billet au client.`, "success");
    handleCancelSwitch();
    await fetchData();
  }, setSwitchLoading);

  // ── Affichage ────────────────────────────────────────────────────────────
  const getJourLabel = (date) => nomDuJour(joursConfig, date);
  const uniqueDates = [...new Set(creneauxConfig.map((c) => c.date))];

  const handleSortToggle = (champ) => {
    if (sortField === champ) setSortDir((sens) => (sens === "asc" ? "desc" : "asc"));
    else {
      setSortField(champ);
      setSortDir("desc");
    }
    setLimit(50);
  };

  // ── Export : exactement les filtres affichés, sans limite de lignes ──────
  const [exportEnCours, setExportEnCours] = useState(false);
  const exportToExcel = () => agir(async () => {
    const [{ default: ExcelJS }, lignes] = await Promise.all([import("exceljs"), toutCharger(requeteTriee)]);
    const classeur = new ExcelJS.Workbook();
    const feuille = classeur.addWorksheet("Registre", { views: [{ state: "frozen", ySplit: 1 }] });
    const argent = { numFmt: '#,##0.00 "€"' };
    feuille.columns = [
      { header: "Ticket", key: "ticket", width: 10 },
      { header: "Client", key: "client", width: 25 },
      { header: "Téléphone", key: "phone", width: 15 },
      { header: "Email", key: "email", width: 30 },
      { header: "Sacrifice", key: "sacrifice", width: 22 },
      { header: "Catégorie", key: "categorie", width: 11 },
      { header: "Boucle", key: "boucle", width: 15 },
      { header: "Créneau", key: "retrait", width: 22 },
      { header: "Prix", key: "prix", width: 12, style: argent },
      { header: "Payé", key: "paye", width: 12, style: argent },
      { header: "Reste à payer", key: "reste", width: 14, style: argent },
      { header: "Statut", key: "statut", width: 14 },
      { header: "Moyens de paiement", key: "source", width: 24 },
      { header: "Note interne", key: "note", width: 40 },
      { header: "Réservé le", key: "date_resa", width: 20 },
      { header: "Réf. Stripe", key: "stripe", width: 35 },
    ];
    feuille.getRow(1).font = { bold: true };
    feuille.autoFilter = "A1:P1";
    for (const c of lignes) {
      const statut = statutMetier(c);
      const reste = statut === "annule" ? 0 : Math.max(0, c.montant_total_cents - c.montant_paye_cents);
      const ligne = feuille.addRow({
        ticket: c.ticket_num, client: `${c.contact_last_name ?? ""} ${c.contact_first_name ?? ""}`.trim(), phone: c.contact_phone,
        email: c.contact_email, sacrifice: c.sacrifice_name, categorie: c.categorie, boucle: c.numero_boucle,
        retrait: nomDuCreneau(joursConfig, c.creneaux_horaires), prix: c.montant_total_cents / 100, paye: c.montant_paye_cents / 100,
        reste: reste / 100, statut: LIBELLES_STATUT[statut], source: c.sources_paiement.map(getMoyenLabel).join(", "), note: c.note_interne,
        date_resa: new Date(c.reserve_le ?? c.created_at).toLocaleString("fr-FR"), stripe: c.stripe_ref,
      });
      const couleur = COULEURS_EXPORT[statut];
      if (couleur) ligne.eachCell({ includeEmpty: true }, (cellule) => { cellule.fill = { type: "pattern", pattern: "solid", fgColor: { argb: couleur } }; });
    }
    telecharger("Registre_Abattoir.xlsx", new Blob([await classeur.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    logAction("EXPORT", "COMMANDE", { action: `Export Excel du registre (${lignes.length} lignes)` });
    showNotification(`${lignes.length} dossiers exportés.`, "success");
  }, setExportEnCours);

  // ── Rendus ─────────────────────────────────────────────────────────────────
  const renderStatut = (cmd) => {
    switch (statutMetier(cmd)) {
      case "annule":  return <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700 bg-red-100 px-2.5 py-1 rounded-lg border border-red-200"><FiAlertCircle /> Annulé</span>;
      case "bouclee": return <span className="inline-flex items-center gap-1 text-xs font-bold text-white bg-emerald-600 px-2.5 py-1 rounded-lg shadow-sm"><FiTag /> Bouclée</span>;
      case "paye":    return <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 bg-blue-100 px-2.5 py-1 rounded-lg border border-blue-200"><FiCheckCircle /> Payé</span>;
      case "reserve": return <span className="inline-flex items-center gap-1 text-xs font-bold text-orange-700 bg-orange-100 px-2.5 py-1 rounded-lg border border-orange-200"><FiCreditCard /> Réservé</span>;
      default:        return <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200"><FiClock /> Attente</span>;
    }
  };

  const renderSourcesBadges = ({ sources_paiement: sources }) => {
    if (sources.length === 0) return <span className="text-slate-300 text-xs">—</span>;
    return (
      <div className="flex flex-wrap gap-1">
        {sources.map(src => {
          const conf = PAYMENT_SOURCES.find(p => p.value === src);
          if (!conf || !conf.value) return null;
          const Icon = conf.icon;
          return (
            <span key={src} className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${conf.bg} ${conf.color} ${conf.border}`}>
              {Icon && <Icon className="text-[10px]" />}
              {conf.label}
            </span>
          );
        })}
      </div>
    );
  };

  const getPaymentIcon = (moyen) => {
    switch (moyen) {
      case 'especes':         return <FiDollarSign />;
      case 'cb':              return <FiCreditCard />;
      case 'stripe_web':      return <FiFileText />;
      case 'stripe_guichet':  return <FiSmartphone />;
      default:                return <FiFileText />;
    }
  };

  const getRowClassName = (cmd) => {
    const base = "transition-all cursor-pointer group ";
    const statut = statutMetier(cmd);
    if (switchMode && switchStep === 0) {
      return base + (["bouclee", "annule"].includes(statut) ? "opacity-40 cursor-not-allowed bg-slate-50 dark:bg-slate-800"
        : "ring-2 ring-inset ring-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20");
    }
    const couleurs = {
      annule: "bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40",
      bouclee: "bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/40",
      paye: "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:hover:bg-emerald-900/40",
      reserve: "bg-orange-50 hover:bg-orange-100 dark:bg-orange-900/20 dark:hover:bg-orange-900/40",
    };
    return base + (couleurs[statut] ?? "hover:bg-slate-50 dark:hover:bg-slate-700/30");
  };

  const hasActiveFilters = filterDate || filterCreneauId || filterStatut || debouncedSearch || filterSource || filterCategorie;
  const resetFilters = () => {
    setDebouncedSearch(""); setFilterDate(""); setFilterCreneauId(""); setFilterStatut(""); setSearchTerm(""); setFilterSource(""); setFilterCategorie(""); setLimit(50);
  };

  // Détection s'il y a déjà une note sur la commande (pour afficher un indicateur dans la liste)
  const hasNote = (cmd) => cmd.note_interne && cmd.note_interne.trim().length > 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 animate-fade-in">

      {/* ── En-tête ── */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
        <div>
          <h2 className="text-3xl font-extrabold text-slate-800 dark:text-white flex items-center gap-3">
            <div className="p-3 bg-teal-500 rounded-2xl text-white shadow-lg shadow-teal-500/30"><FiList className="text-2xl" /></div>
            Registre des Commandes
          </h2>
          <p className="text-slate-500 text-sm mt-2 ml-1 font-medium">Toutes les réservations, y compris celles en attente d'encaissement, sont affichées.</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {estAdmin && (
            <button onClick={handleStartSwitch} className="flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-5 py-3 rounded-2xl transition-colors font-bold shadow-lg shadow-orange-500/20">
              <FiRepeat /> Changer de place
            </button>
          )}
          {userRole !== 'vendeur' && (
            <button onClick={exportToExcel} disabled={exportEnCours} className="flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-6 py-3 rounded-2xl transition-colors font-bold shadow-lg shadow-slate-900/20">
              <FiDownload /> {exportEnCours ? "Export…" : "Excel"}
            </button>
          )}
        </div>
      </div>

      {/* ── Bannière mode switch ── */}
      {switchMode && (
        <div className="bg-orange-50 dark:bg-orange-900/20 border-2 border-orange-400 rounded-2xl p-4 flex items-center justify-between gap-4 animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-orange-500 rounded-xl text-white shrink-0">
              <FiRepeat size={18} />
            </div>
            <div>
              <p className="font-black text-orange-700 dark:text-orange-400 text-sm">Changement de place</p>
              <p className="text-xs text-orange-600 dark:text-orange-500 mt-0.5">
                {switchStep === 0 && "Cliquez sur le ticket source à déplacer (les tickets bouclés sont bloqués)"}
              </p>
            </div>
          </div>
          <button onClick={handleCancelSwitch} className="shrink-0 flex items-center gap-2 px-4 py-2 bg-orange-200 dark:bg-orange-800/40 text-orange-800 dark:text-orange-300 rounded-xl font-bold text-sm hover:bg-orange-300 transition-colors">
            <FiX size={14} /> Annuler
          </button>
        </div>
      )}

      {/* ── Barre de filtres principale ── */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-4 space-y-4">

        <div className="flex flex-wrap gap-3 items-center">
          <div className="flex items-center gap-2 text-slate-500 font-bold text-sm shrink-0">
            <FiFilter /> Filtres
          </div>

          <div className="relative">
            <select value={filterDate} onChange={e => { setFilterDate(e.target.value); setFilterCreneauId(""); setLimit(50); }} className="appearance-none pl-3 pr-8 py-2.5 text-sm font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl border-2 border-transparent focus:border-teal-500 outline-none cursor-pointer transition-all">
              <option value="">📅 Tous les jours</option>
              {uniqueDates.map(date => (
                <option key={date} value={date}>{getJourLabel(date)} — {dateLocale(date).toLocaleDateString("fr-FR")}</option>
              ))}
            </select>
            <FiChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
          </div>

          <div className="relative">
            <select value={filterCreneauId} onChange={e => { setFilterCreneauId(e.target.value); setLimit(50); }} className="appearance-none pl-3 pr-8 py-2.5 text-sm font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl border-2 border-transparent focus:border-teal-500 outline-none cursor-pointer transition-all">
              <option value="">🕐 Tous les créneaux</option>
              {creneauxConfig.filter(c => !filterDate || c.date === filterDate).map(c => (
                <option key={c.id} value={c.id}>
                  {heure(c.heure_debut)}{filterDate ? '' : ` (${getJourLabel(c.date)})`}
                </option>
              ))}
            </select>
            <FiChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
          </div>

          <div className="relative">
            <select value={filterStatut} onChange={e => { setFilterStatut(e.target.value); setLimit(50); }} className="appearance-none pl-3 pr-8 py-2.5 text-sm font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl border-2 border-transparent focus:border-teal-500 outline-none cursor-pointer transition-all">
              {STATUT_OPTIONS.map(opt => (<option key={opt.value} value={opt.value}>{opt.label}</option>))}
            </select>
            <FiChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
          </div>

          <button
            onClick={() => setSortDir(prev => prev === 'asc' ? 'desc' : 'asc')}
            title={sortDir === 'asc' ? 'Ordre croissant (cliquer pour décroissant)' : 'Ordre décroissant (cliquer pour croissant)'}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-900/20 text-teal-700 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-900/40 transition-all"
          >
            {sortDir === 'asc' ? <><FiArrowUp className="text-sm" /> Croissant</> : <><FiArrowDown className="text-sm" /> Décroissant</>}
          </button>

          <button
            onClick={() => setShowAdvancedFilters(prev => !prev)}
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all ${
              showAdvancedFilters || filterSource
                ? 'bg-teal-50 dark:bg-teal-900/20 text-teal-700 dark:text-teal-400 border-teal-300 dark:border-teal-700'
                : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:bg-slate-200'
            }`}
          >
            <FiSliders className="text-sm" />
            Filtres avancés
            {filterSource && <span className="w-2 h-2 bg-teal-500 rounded-full"></span>}
          </button>

          <div className="relative flex-1 min-w-[200px] group">
            <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-teal-500 transition-colors" />
            <input type="text" placeholder="Nom, email, tél, #ticket, note..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full pl-10 pr-4 py-2.5 text-sm border-2 border-slate-200 dark:border-slate-600 rounded-xl dark:bg-slate-700 dark:text-white outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 transition-all font-medium" />
            {searchTerm && (
              <button onClick={() => setSearchTerm("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><FiX /></button>
            )}
          </div>

          {hasActiveFilters && (
            <button onClick={resetFilters} className="shrink-0 flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-red-600 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 rounded-xl border border-red-200 dark:border-red-800 transition-colors">
              <FiX className="text-sm" /> Réinitialiser
            </button>
          )}
        </div>

        {showAdvancedFilters && (
          <div className="border-t border-slate-100 dark:border-slate-700 pt-4 space-y-4 animate-fade-in">
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                <FiCreditCard className="text-teal-500" /> Source de paiement
              </p>
              <div className="flex flex-wrap gap-2">
                {PAYMENT_SOURCES.map(src => {
                  const Icon = src.icon;
                  const isActive = filterSource === src.value;
                  return (
                    <button
                      key={src.value}
                      onClick={() => { setFilterSource(src.value); setLimit(50); }}
                      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border-2 transition-all ${
                        isActive
                          ? `${src.bg} ${src.color} ${src.border} ring-2 ring-offset-1 ring-current shadow-sm`
                          : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      {Icon && <Icon className="text-base" />}
                      <span>{src.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                <FiArrowDown className="text-teal-500" /> Trier par
              </p>
              <div className="flex flex-wrap gap-2 items-center">
                {SORT_OPTIONS.map(opt => (
                  <BoutonTri key={opt.value} champ={opt.value} libelle={opt.label} sortField={sortField} sortDir={sortDir} onTri={handleSortToggle} />
                ))}
                <div className="ml-2 h-6 w-px bg-slate-200 dark:bg-slate-700"></div>
                <button
                  onClick={() => setSortDir(prev => prev === 'asc' ? 'desc' : 'asc')}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-600 hover:bg-slate-200 transition-all"
                >
                  {sortDir === 'asc' ? (
                    <><FiArrowUp className="text-teal-500" /> Croissant</>
                  ) : (
                    <><FiArrowDown className="text-teal-500" /> Décroissant</>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 dark:border-slate-700 flex flex-wrap gap-2 items-center">
          {[
            { key: "attente", label: "Attente",  bg: "bg-slate-100 dark:bg-slate-700",         text: "text-slate-700 dark:text-slate-300",    border: "border-slate-300 dark:border-slate-600"    },
            { key: "reserve", label: "Réservé",  bg: "bg-orange-50 dark:bg-orange-900/20",      text: "text-orange-700 dark:text-orange-300",  border: "border-orange-200 dark:border-orange-800"  },
            { key: "paye",    label: "Payé",     bg: "bg-blue-50 dark:bg-blue-900/20",          text: "text-blue-700 dark:text-blue-300",      border: "border-blue-200 dark:border-blue-800"      },
            { key: "bouclee", label: "Bouclée",  bg: "bg-emerald-50 dark:bg-emerald-900/20",    text: "text-emerald-700 dark:text-emerald-300",border: "border-emerald-200 dark:border-emerald-800"},
            { key: "annule",  label: "Annulé",   bg: "bg-red-50 dark:bg-red-900/20",            text: "text-red-700 dark:text-red-300",        border: "border-red-200 dark:border-red-800"        },
          ].map(({ key, label, bg, text, border }) => (
            <button key={key} onClick={() => setFilterStatut(filterStatut === key ? "" : key)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border transition-all ${bg} ${text} ${border} ${filterStatut === key ? 'ring-2 ring-offset-1 ring-current' : 'opacity-70 hover:opacity-100'}`}
            >
              <span>{compteurs.statuts[key] ?? "…"}</span>
              <span>{label}</span>
            </button>
          ))}
          {/* ── Filtre catégorie ── */}
          <div className="flex items-center gap-1.5 ml-2 border-l border-slate-200 dark:border-slate-700 pl-3">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">Cat.</span>
            {tarifs.map(({ categorie: cat }) => (
              <button key={cat} onClick={() => setFilterCategorie(filterCategorie === cat ? "" : cat)}
                className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-black border transition-all
                  ${filterCategorie === cat
                    ? 'bg-indigo-600 text-white border-indigo-600 ring-2 ring-indigo-300'
                    : 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 opacity-70 hover:opacity-100'}`}
              >
                <span>{compteurs.categories[cat] ?? "…"}</span>
                <span>{cat}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
            <span className="text-xs text-slate-400 font-medium self-center">
              {total} dossier{total !== 1 ? "s" : ""}
              {hasMore && <span className="text-orange-500 font-bold ml-1">({commandes.length} affichés)</span>}
            </span>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-600 self-center"></div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider self-center">Afficher</span>
            {[50, 200, 500, 2000].map(n => (
              <button
                key={n}
                onClick={() => setLimit(n)}
                className={`px-2.5 py-1 rounded-lg text-xs font-black transition-all ${
                  limit === n
                    ? 'bg-teal-600 text-white shadow-sm shadow-teal-500/30'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-teal-50 hover:text-teal-600 dark:hover:bg-teal-900/20'
                }`}
              >
                {n}
              </button>
            ))}
            <button
              onClick={() => setLimit(Infinity)}
              className={`px-2.5 py-1 rounded-lg text-xs font-black transition-all ${
                limit === Infinity
                  ? 'bg-teal-600 text-white shadow-sm shadow-teal-500/30'
                  : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-teal-50 hover:text-teal-600 dark:hover:bg-teal-900/20'
              }`}
            >
              Tous
            </button>
          </div>
        </div>
      </div>

      {/* ── Tableau principal ── */}
      <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-xl border border-slate-100 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-xs">
              <tr>
                <th className="p-5">
                  <button onClick={() => handleSortToggle('ticket_num')} className="flex items-center gap-1 hover:text-teal-600 transition-colors group">
                    Ticket
                    {sortField === 'ticket_num'
                      ? sortDir === 'asc' ? <FiArrowUp className="text-teal-500" /> : <FiArrowDown className="text-teal-500" />
                      : <FiArrowDown className="opacity-0 group-hover:opacity-30" />}
                  </button>
                </th>
                <th className="p-5">
                  <button onClick={() => handleSortToggle('contact_last_name')} className="flex items-center gap-1 hover:text-teal-600 transition-colors group">
                    Client
                    {sortField === 'contact_last_name'
                      ? sortDir === 'asc' ? <FiArrowUp className="text-teal-500" /> : <FiArrowDown className="text-teal-500" />
                      : <FiArrowDown className="opacity-0 group-hover:opacity-30" />}
                  </button>
                </th>
                <th className="p-5 hidden sm:table-cell">Contact</th>
                <th className="p-5 hidden md:table-cell">Retrait Prévu</th>
                <th className="p-5 hidden lg:table-cell">Source Paiement</th>
                <th className="p-5 text-center">Cat.</th>
                <th className="p-5">Boucle</th>
                <th className="p-5 text-right">Reste / Payé</th>
                <th className="p-5 text-center">Statut</th>
                <th className="p-5 hidden xl:table-cell">
                  <button onClick={() => handleSortToggle('created_at')} className="flex items-center gap-1 hover:text-teal-600 transition-colors group">
                    Ajouté le
                    {sortField === 'created_at'
                      ? sortDir === 'asc' ? <FiArrowUp className="text-teal-500" /> : <FiArrowDown className="text-teal-500" />
                      : <FiArrowDown className="opacity-0 group-hover:opacity-30" />}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
              {loading && commandes.length === 0 ? (
                <tr><td colSpan="10" className="p-12 text-center text-slate-400 font-bold animate-pulse">Chargement en cours...</td></tr>
              ) : commandes.length === 0 ? (
                <tr>
                  <td colSpan="10" className="p-12 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <FiFilter className="text-4xl text-slate-300" />
                      <p className="text-slate-400 font-medium">Aucune réservation pour ces critères.</p>
                      {hasActiveFilters && (
                        <button onClick={resetFilters} className="text-teal-600 text-sm font-bold hover:underline">
                          Effacer les filtres
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                commandes.map(cmd => {
                  const dejaPaye = (Number(cmd.montant_paye_cents) || 0) / 100;
                  const total    = (Number(cmd.montant_total_cents) || 0) / 100;
                  const reste    = Math.max(0, total - dejaPaye);
                  return (
                    <tr key={cmd.id} onClick={() => switchMode && switchStep === 0 ? handleSelectSwitchSource(cmd) : ouvrirDossier(cmd.id)} className={getRowClassName(cmd)}>
                      <td className="p-5 font-black text-teal-600 dark:text-teal-400 text-base">
                        <div className="flex items-center gap-2">
                          #{cmd.ticket_num}
                          {hasNote(cmd) && (
                            <span title="Note interne présente" className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-400 text-white text-[10px] shadow-sm">
                              <FiEdit3 className="text-[10px]" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-5">
                        <p className="font-bold text-slate-800 dark:text-white">{cmd.contact_last_name} {cmd.contact_first_name}</p>
                        <p className="text-xs text-slate-500 mt-1">Pour : <span className="font-medium">{cmd.sacrifice_name}</span></p>
                      </td>
                      <td className="p-5 hidden sm:table-cell">
                        <p className="text-slate-700 dark:text-slate-300 font-medium">{cmd.contact_phone}</p>
                        <p className="text-xs text-slate-400 truncate max-w-[150px]">{cmd.contact_email}</p>
                      </td>
                      <td className="p-5 hidden md:table-cell">
                        <p className="font-bold text-slate-700 dark:text-slate-200">{cmd.creneaux_horaires ? getJourLabel(cmd.creneaux_horaires.date) : "-"}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{cmd.creneaux_horaires ? heure(cmd.creneaux_horaires.heure_debut) : ""}</p>
                      </td>
                      <td className="p-5 hidden lg:table-cell">
                        {renderSourcesBadges(cmd)}
                      </td>
                      <td className="p-5 text-center">
                        {cmd.categorie ? (
                          <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-sm font-black border-2 shadow-sm
                            ${cmd.categorie === 'A' ? 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-700' :
                              cmd.categorie === 'B' ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700' :
                              'bg-orange-50 text-orange-700 border-orange-300 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-700'}`}>
                            {cmd.categorie}
                          </span>
                        ) : (
                          <span className="text-slate-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="p-5">
                        {cmd.numero_boucle ? (
                          <span className="bg-emerald-100 text-emerald-800 px-3 py-1.5 rounded-lg text-xs font-black border border-emerald-200 shadow-sm inline-block">
                            {cmd.numero_boucle}
                          </span>
                        ) : (
                          <span className="bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 border-dashed inline-block">
                            À poser
                          </span>
                        )}
                      </td>
                      <td className="p-5 text-right font-black text-slate-800 dark:text-white text-base">
                        {dejaPaye > 0 && reste > 0 && (
                          <div className="text-[10px] text-emerald-600 font-black uppercase mb-1">Payé: {dejaPaye.toFixed(2)}€</div>
                        )}
                        {reste > 0.05
                          ? <span className="text-slate-800 dark:text-white">{reste.toFixed(2)} €</span>
                          : <span className="text-emerald-500">0.00 €</span>}
                      </td>
                      <td className="p-5 text-center">{renderStatut(cmd)}</td>
                      <td className="p-5 hidden xl:table-cell">
                        <p className="text-xs text-slate-500 font-medium">
                          {new Date(cmd.reserve_le ?? cmd.created_at).toLocaleDateString('fr-FR')}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(cmd.reserve_le ?? cmd.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {hasMore && !loading && (
        <p className="text-center text-xs text-slate-400 font-medium py-2">
          Des résultats supplémentaires existent — augmentez le nombre d'affichage ou choisissez "Tous" dans la barre de filtres.
        </p>
      )}

      {/* ═══════════ MODALE DÉTAIL COMMANDE ═══════════ */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-800 w-full max-w-4xl max-h-[90vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">

            {/* Header */}
            <div className="bg-slate-900 p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 text-white shrink-0">
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <h3 className="text-3xl font-black tracking-tight">Dossier N°{selectedOrder.ticket_num}</h3>
                  {renderStatut(selectedOrder)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-slate-400 text-sm font-medium">Réservé le {new Date(selectedOrder.reserve_le ?? selectedOrder.created_at).toLocaleString('fr-FR')}</p>
                  {(selectedOrder.sources_paiement).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {(selectedOrder.sources_paiement).map(src => {
                        const conf = PAYMENT_SOURCES.find(p => p.value === src);
                        if (!conf || !conf.value) return null;
                        const Icon = conf.icon;
                        return (
                          <span key={src} className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${conf.bg} ${conf.color} ${conf.border}`}>
                            {Icon && <Icon className="text-[10px]" />}
                            {conf.label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center flex-wrap gap-3">
                {!isEditing ? (
                  <button onClick={startEditing} className="bg-amber-500 hover:bg-amber-600 text-white px-4 py-2.5 rounded-xl font-bold shadow-lg shadow-amber-500/30 transition-all flex items-center gap-2">
                    <FiEdit className="text-lg" /><span className="hidden sm:inline">Modifier</span>
                  </button>
                ) : (
                  <>
                    <button onClick={cancelEditing} className="bg-slate-600 hover:bg-slate-500 text-white px-4 py-2.5 rounded-xl font-bold transition-all">Annuler</button>
                    <button onClick={handleSaveEdit} disabled={isSaving} className="bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2.5 rounded-xl font-bold shadow-lg shadow-emerald-500/30 transition-all flex items-center gap-2">
                      {isSaving ? <FiLoader className="animate-spin text-lg" /> : <FiSave className="text-lg" />}
                      <span className="hidden sm:inline">Enregistrer</span>
                    </button>
                  </>
                )}
                {estAdmin && !isEditing && selectedOrder.statut === 'bouclee' && (
                  <button
                    onClick={handleAnnulerBouclage}
                    disabled={isUnbouclaging}
                    className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2.5 rounded-xl font-bold shadow-lg shadow-orange-500/30 transition-all flex items-center gap-2"
                    title="Remettre en Payé (non bouclé)"
                  >
                    {isUnbouclaging ? <FiLoader className="animate-spin text-lg" /> : <FiRotateCcw className="text-lg" />}
                    <span className="hidden sm:inline">Annuler bouclage</span>
                  </button>
                )}
                {estAdmin && !isEditing && !["annule", "bouclee"].includes(statutMetier(selectedOrder)) && (
                  <button onClick={() => setAnnulation({ motif: "", stock: true })} disabled={isDeleting} className="bg-red-500 hover:bg-red-600 text-white px-4 py-2.5 rounded-xl font-bold shadow-lg shadow-red-500/30 transition-all flex items-center gap-2">
                    {isDeleting ? <FiLoader className="animate-spin text-lg" /> : <FiTrash2 className="text-lg" />}
                    <span className="hidden sm:inline">Annuler la réservation</span>
                  </button>
                )}
                {!isEditing && statutMetier(selectedOrder) !== "annule" && (
                  <button onClick={handlePrendreEnCharge} className="bg-indigo-500 hover:bg-indigo-600 text-white px-5 py-2.5 rounded-xl font-bold shadow-lg shadow-indigo-500/30 transition-all flex items-center gap-2 hover:scale-105">
                    Aller en caisse <FiArrowRight />
                  </button>
                )}
                <button onClick={handleCloseModal} className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition-colors"><FiX className="text-xl" /></button>
              </div>
            </div>

            {/* Corps */}
            <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-slate-50 dark:bg-slate-900/50">

              {annulation && (
                <form onSubmit={handleAnnulerDossier} className="mb-6 p-5 rounded-2xl border-2 border-red-200 bg-red-50 dark:bg-red-900/10 dark:border-red-800 space-y-3">
                  <h4 className="font-black text-red-700 dark:text-red-300">Annuler cette réservation</h4>
                  {computedFinances.netEncaisseCents > 0 && (
                    <p className="text-sm text-red-700 dark:text-red-300">
                      Ce client a payé {computedFinances.netEncaisse.toFixed(2)} €. L'annulation ne le rembourse pas : annulez l'encaissement au guichet, ou remboursez depuis Stripe pour un paiement en ligne.
                    </p>
                  )}
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">Motif
                    <input autoFocus required type="text" value={annulation.motif} onChange={(e) => setAnnulation({ ...annulation, motif: e.target.value })} className="mt-1 w-full p-3 rounded-xl border-2 border-red-200 bg-white dark:bg-slate-900 dark:text-white" />
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <input type="checkbox" checked={annulation.stock} onChange={(e) => setAnnulation({ ...annulation, stock: e.target.checked })} /> Remettre le numéro {selectedOrder.ticket_num} en vente
                  </label>
                  <div className="flex gap-3">
                    <button type="button" onClick={() => setAnnulation(null)} className="px-5 py-2.5 rounded-xl font-bold bg-white border border-slate-200 text-slate-600">Retour</button>
                    <button type="submit" disabled={isDeleting || !annulation.motif.trim()} className="px-5 py-2.5 rounded-xl font-bold bg-red-600 text-white disabled:opacity-50">Confirmer l'annulation</button>
                  </div>
                </form>
              )}

              {/* ═════════════ NOTE INTERNE (rapide, indépendante du mode édition) ═════════════ */}
              {!isEditing && (
                <div className="mb-6 bg-amber-50 dark:bg-amber-900/10 border-2 border-amber-200 dark:border-amber-800/50 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <h4 className="font-bold text-amber-800 dark:text-amber-300 uppercase text-xs tracking-wider flex items-center gap-2">
                      <FiEdit3 /> Note interne
                      <span className="text-[9px] font-bold bg-amber-200 dark:bg-amber-800 text-amber-800 dark:text-amber-200 px-1.5 py-0.5 rounded normal-case tracking-normal">
                        Privée staff
                      </span>
                    </h4>
                    {!editingNote && (
                      <button
                        onClick={() => setEditingNote(true)}
                        className="text-xs font-bold text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/30 hover:bg-amber-200 dark:hover:bg-amber-900/50 transition-colors"
                      >
                        <FiEdit3 /> {selectedOrder.note_interne ? "Modifier" : "Ajouter"}
                      </button>
                    )}
                  </div>

                  {editingNote ? (
                    <div className="space-y-3 animate-fade-in">
                      <textarea
                        autoFocus
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="Ex: Client arrivera en retard — prévenir avec appel — mouton à séparer du lot du matin..."
                        rows="4"
                        className="w-full p-3 rounded-xl border-2 border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 resize-none text-sm font-medium"
                      />
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                          {noteDraft.length} caractère{noteDraft.length > 1 ? 's' : ''}
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={handleCancelNote}
                            disabled={savingNote}
                            className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                          >
                            Annuler
                          </button>
                          <button
                            onClick={handleSaveNote}
                            disabled={savingNote}
                            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm shadow-md shadow-amber-500/30 transition-all flex items-center gap-2 disabled:opacity-50"
                          >
                            {savingNote ? <FiLoader className="animate-spin" /> : <FiSave />}
                            Enregistrer
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      {selectedOrder.note_interne ? (
                        <p className="text-sm text-amber-900 dark:text-amber-100 whitespace-pre-wrap leading-relaxed font-medium bg-white/60 dark:bg-slate-900/40 p-3 rounded-xl border border-amber-100 dark:border-amber-900/50">
                          {selectedOrder.note_interne}
                        </p>
                      ) : (
                        <p className="text-sm text-amber-600 dark:text-amber-500 italic">
                          Aucune note pour le moment. Cliquez sur <strong>Ajouter</strong> pour laisser un commentaire interne.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">

                {/* Bloc Client */}
                <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 space-y-4">
                  <h4 className="font-bold text-slate-400 uppercase text-xs tracking-wider flex items-center gap-2"><FiUser /> Client</h4>
                  {isEditing ? (
                    <div className="space-y-3">
                      <div>
                        <label className="text-xs text-slate-500 mb-1 block">Nom & Prénom</label>
                        <div className="flex gap-2">
                          <input type="text" value={editFormData.contact_last_name ?? ""} onChange={e => setEditFormData({ ...editFormData, contact_last_name: e.target.value })} className="w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white outline-none focus:border-amber-500" placeholder="Nom" />
                          <input type="text" value={editFormData.contact_first_name ?? ""} onChange={e => setEditFormData({ ...editFormData, contact_first_name: e.target.value })} className="w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white outline-none focus:border-amber-500" placeholder="Prénom" />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs text-slate-500 mb-1 block">Téléphone</label>
                        <input type="text" value={editFormData.contact_phone ?? ""} onChange={e => setEditFormData({ ...editFormData, contact_phone: e.target.value })} className="w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white outline-none focus:border-amber-500" />
                      </div>
                      <div>
                        <label className="text-xs text-slate-500 mb-1 block">Email</label>
                        <input type="email" value={editFormData.contact_email ?? ""} onChange={e => setEditFormData({ ...editFormData, contact_email: e.target.value })} className="w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white outline-none focus:border-amber-500" />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="text-lg font-black text-slate-800 dark:text-white mb-1">{selectedOrder.contact_last_name} {selectedOrder.contact_first_name}</p>
                      <p className="text-slate-600 dark:text-slate-300 flex items-center gap-2 text-sm"><FiPhone className="text-slate-400" /> {selectedOrder.contact_phone}</p>
                      <p className="text-slate-600 dark:text-slate-300 flex items-center gap-2 text-sm mt-1 truncate" title={selectedOrder.contact_email}><FiMail className="text-slate-400 shrink-0" /> {selectedOrder.contact_email || "Non renseigné"}</p>
                    </div>
                  )}
                  {!isEditing && (
                    <div className="flex flex-wrap gap-2 pt-4 mt-2 border-t border-slate-100 dark:border-slate-700">
                      {selectedOrder.contact_email && (
                        <button onClick={() => setShowMailModal(true)} className="flex-1 py-2 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors">
                          <FiMail className="text-sm" /> Écrire
                        </button>
                      )}
                      {selectedOrder.contact_phone && (
                        <button onClick={() => setShowSmsModal(true)} className="flex-1 py-2 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors">
                          <FiMessageSquare className="text-sm" /> SMS Libre
                        </button>
                      )}
                      {selectedOrder.contact_phone && !["attente", "annule"].includes(statutMetier(selectedOrder)) && (
                        <button onClick={() => envoyerConfirmationSms(selectedOrder)} disabled={sendingCustomSms} className="w-full py-2 mt-1 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors">
                          {sendingCustomSms ? <FiLoader className="animate-spin text-sm" /> : <FiMessageSquare className="text-sm" />}
                          {sendingCustomSms ? "Envoi en cours..." : "SMS de Confirmation"}
                        </button>
                      )}
                      {selectedOrder.contact_email && !["attente", "annule"].includes(statutMetier(selectedOrder)) && (
                        <button onClick={() => renvoyerBillet(selectedOrder)} disabled={sendingMail} className="w-full py-2 mt-1 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors">
                          {sendingMail ? <FiLoader className="animate-spin text-sm" /> : <FiSend className="text-sm" />}
                          {sendingMail ? "Envoi en cours..." : "Renvoyer le Billet"}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Bloc Agneau & Retrait */}
                <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 space-y-4">
                  <h4 className="font-bold text-slate-400 uppercase text-xs tracking-wider flex items-center gap-2"><FiTag /> Agneau & Retrait</h4>
                  {isEditing ? (
                    <div className="space-y-3">
                      <div>
                        <label className="text-xs text-slate-500 mb-1 block">Nom pour le sacrifice</label>
                        <input type="text" value={editFormData.sacrifice_name ?? ""} onChange={e => setEditFormData({ ...editFormData, sacrifice_name: e.target.value })} className="w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white outline-none focus:border-amber-500" />
                      </div>
                      <p className="text-sm text-slate-500">Boucle : <strong className="text-emerald-600 font-black">{selectedOrder.numero_boucle || "En attente"}</strong></p>
                      <div>
                        <label className="text-xs text-slate-500 mb-1 block">Créneau de retrait (attribue un autre numéro de ticket)</label>
                        <select disabled={!estAdmin || ["bouclee", "annule"].includes(statutMetier(selectedOrder))} value={editFormData.creneau_id || ""} onChange={e => setEditFormData({ ...editFormData, creneau_id: e.target.value })} className="w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white outline-none focus:border-amber-500">
                          {!selectedOrder.creneau_id && <option value="">Sans créneau</option>}
                          {creneauxConfig.map(c => (
                            <option key={c.id} value={c.id}>{getJourLabel(c.date)} à {heure(c.heure_debut)}</option>
                          ))}
                        </select>
                      </div>
                      {/* Champ note interne aussi disponible dans le mode édition complet */}
                      <div>
                        <label className="text-xs text-slate-500 mb-1 block flex items-center gap-1">
                          <FiEdit3 className="text-amber-500" /> Note interne
                        </label>
                        <textarea
                          value={editFormData.note_interne || ""}
                          onChange={e => setEditFormData({ ...editFormData, note_interne: e.target.value })}
                          rows="3"
                          placeholder="Note privée staff..."
                          className="w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white outline-none focus:border-amber-500 resize-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm text-slate-500 mb-1">Pour : <strong className="text-slate-800 dark:text-white">{selectedOrder.sacrifice_name}</strong></p>
                      <p className="text-sm text-slate-500 mb-2">Boucle : <strong className="text-emerald-600 font-black">{selectedOrder.numero_boucle || "En attente"}</strong></p>
                      <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700 mt-3">
                        <p className="text-xs font-bold text-slate-400 flex items-center gap-1 mb-1"><FiCalendar /> Créneau</p>
                        {selectedOrder.creneaux_horaires ? (
                          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                            {getJourLabel(selectedOrder.creneaux_horaires.date)} <span className="text-slate-400 mx-1">à</span> {heure(selectedOrder.creneaux_horaires.heure_debut)}
                          </p>
                        ) : <p className="text-sm text-slate-400">Non défini</p>}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bloc Finances */}
                <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 space-y-4">
                  <h4 className="font-bold text-slate-400 uppercase text-xs tracking-wider flex items-center gap-2">
                    <FiDollarSign /> État Financier
                  </h4>

                  {isEditing ? (
                    <div>
                      <label className="text-xs text-slate-500 mb-1 block">Prix de vente total (€)</label>
                      <select aria-label="Catégorie" value={editFormData.categorie ?? ""} onChange={(e) => { const tarif = tarifs.find((t) => t.categorie === e.target.value); setEditFormData({ ...editFormData, categorie: tarif.categorie, montant_total_euros: montant(tarif.prix_cents) }); }} className="mb-2 w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white">
                        {!editFormData.categorie && <option value="">Choisir une catégorie</option>}
                        {tarifs.map((t) => <option key={t.categorie} value={t.categorie}>Catégorie {t.categorie} ({montant(t.prix_cents)} €)</option>)}
                      </select>
                      <input disabled={!estAdmin} type="text" inputMode="decimal" value={editFormData.montant_total_euros} onChange={e => setEditFormData({ ...editFormData, montant_total_euros: e.target.value })} className="w-full p-2.5 text-sm border-2 rounded-xl dark:bg-slate-900 dark:border-slate-700 dark:text-white outline-none focus:border-amber-500" />
                      <p className="text-[10px] text-amber-600 mt-1.5 font-medium leading-tight">Attention : changer ce prix recalculera le "Reste à payer".</p>
                    </div>
                  ) : loadingHistory ? (
                    <div className="flex items-center justify-center py-6">
                      <FiLoader className="animate-spin text-teal-500 text-2xl" />
                    </div>
                  ) : computedFinances ? (
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-sm py-1.5 border-b border-slate-100 dark:border-slate-700">
                        <span className="text-slate-500">Prix de vente</span>
                        <span className="font-bold dark:text-white">{computedFinances.prixVente.toFixed(2)} €</span>
                      </div>
                      <div className="flex justify-between items-center text-sm py-1.5">
                        <span className="text-slate-500 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>
                          Encaissements
                        </span>
                        <span className="font-bold text-emerald-600">+{computedFinances.totalEncaisse.toFixed(2)} €</span>
                      </div>
                      {computedFinances.totalAnnule > 0 && (
                        <div className="flex justify-between items-center text-sm py-1.5">
                          <span className="text-slate-500 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-red-400 inline-block"></span>
                            Annulations
                          </span>
                          <span className="font-bold text-red-500">-{computedFinances.totalAnnule.toFixed(2)} €</span>
                        </div>
                      )}
                      <div className="flex justify-between items-center text-sm py-1.5 border-t border-slate-100 dark:border-slate-700">
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">Net encaissé</span>
                        <span className="font-black text-teal-600 dark:text-teal-400">{computedFinances.netEncaisse.toFixed(2)} €</span>
                      </div>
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
                      {selectedOrder.stripe_ref && (
                        <div className="pt-3 mt-1 border-t border-slate-100 dark:border-slate-700">
                          <p className="text-[10px] font-bold text-slate-400 uppercase mb-1.5 flex items-center gap-1"><FiLink /> Réf. Paiement Stripe</p>
                          <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700 break-all select-all">{selectedOrder.stripe_ref}</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-sm py-1.5 border-b border-slate-100 dark:border-slate-700">
                        <span className="text-slate-500">Prix de vente</span>
                        <span className="font-bold dark:text-white">{(selectedOrder.montant_total_cents / 100).toFixed(2)} €</span>
                      </div>
                      <div className="flex justify-between items-center px-3 py-3 rounded-xl bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 mt-2">
                        <span className="text-sm font-bold text-orange-700 dark:text-orange-400">⏳ Reste à payer</span>
                        <span className="text-xl font-black text-orange-600">{(selectedOrder.montant_total_cents / 100).toFixed(2)} €</span>
                      </div>
                      <p className="text-[10px] text-slate-400 text-center italic mt-1">Aucune transaction enregistrée</p>
                    </div>
                  )}
                </div>

              </div>

              {/* Historique paiements */}
              {!isEditing && (
                <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div className="bg-slate-50 dark:bg-slate-900/50 p-4 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
                    <h4 className="font-bold text-slate-800 dark:text-white flex items-center gap-2">
                      <FiClock className="text-indigo-500" /> Historique des transactions
                    </h4>
                    {orderHistory.length > 0 && (
                      <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-1 rounded-lg font-bold">
                        {orderHistory.length} ligne{orderHistory.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <div className="p-4">
                    {loadingHistory ? (
                      <p className="text-center text-slate-400 text-sm py-4 animate-pulse">Chargement de la comptabilité...</p>
                    ) : orderHistory.length === 0 ? (
                      <p className="text-center text-slate-400 text-sm py-4">Aucune trace de paiement pour ce dossier.</p>
                    ) : (
                      <div className="space-y-3">
                        {orderHistory.map(tx => (
                          <div key={tx.id} className={`flex flex-col sm:flex-row sm:items-start justify-between p-3 rounded-xl border gap-3 ${Number(tx.montant_cents) < 0 ? 'bg-red-50 border-red-100 dark:bg-red-900/10 dark:border-red-900/50' : 'bg-slate-50 border-slate-100 dark:bg-slate-800 dark:border-slate-700'}`}>
                            <div className="flex-1">
                              <p className="font-bold text-slate-800 dark:text-white flex items-center gap-2 text-sm">
                                {getPaymentIcon(tx.moyen_paiement)}
                                <span className="uppercase">{getMoyenLabel(tx.moyen_paiement)}</span>
                                <span className={`text-[10px] px-1.5 py-0.5 rounded font-black ml-1 ${
                                  tx.type_mouvement === 'encaissement' ? 'bg-emerald-100 text-emerald-700' :
                                  tx.type_mouvement === 'annulation'   ? 'bg-red-100 text-red-700' :
                                  'bg-slate-200 text-slate-600'
                                }`}>
                                  {tx.type_mouvement}
                                </span>
                              </p>
                              <p className="text-xs text-slate-500 mt-1">Le {new Date(tx.created_at).toLocaleString('fr-FR')}</p>
                              <p className="text-xs text-slate-400 mt-0.5">par <strong className="text-slate-600 dark:text-slate-300">{tx.operateur_email}</strong></p>
                              {tx.motif && <p className="text-xs text-red-600 font-bold bg-red-50 dark:bg-red-900/20 inline-block px-2 py-1 rounded mt-1.5">Motif : {tx.motif}</p>}
                              {tx.notes && !tx.motif && <p className="text-[11px] text-slate-400 italic mt-1">{tx.notes}</p>}
                              {tx.reference_externe && <p className="text-[10px] text-indigo-400 font-mono mt-1 truncate max-w-[200px]" title={tx.reference_externe}>Ref : {tx.reference_externe}</p>}
                            </div>
                            <div className={`text-right font-black text-lg mt-2 sm:mt-0 shrink-0 ${Number(tx.montant_cents) < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                              {Number(tx.montant_cents) >= 0 ? '+' : ''}{(Number(tx.montant_cents) / 100).toFixed(2)} €
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════ MODAL SWITCH — ÉTAPE 1 : Confirmation source ══════════════ */}
      {switchStep === 1 && switchSource && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-800 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 bg-orange-50 dark:bg-orange-900/20 border-b border-orange-200 dark:border-orange-800 flex justify-between items-center">
              <h3 className="font-black text-orange-700 dark:text-orange-400 flex items-center gap-2">
                <FiRepeat /> Étape 1 / 3 — Ticket source
              </h3>
              <button onClick={handleCancelSwitch} className="p-2 bg-white dark:bg-slate-700 rounded-full hover:rotate-90 transition-all"><FiX /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-500 dark:text-slate-400">Vérifiez que c'est bien le ticket à déplacer :</p>
              <div className="bg-slate-50 dark:bg-slate-900 rounded-2xl p-4 space-y-2 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-black text-orange-600">#{switchSource.ticket_num}</span>
                  <span className="px-3 py-1 bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 rounded-full text-xs font-black">{LIBELLES_STATUT[statutMetier(switchSource)]}</span>
                </div>
                <p className="font-bold text-slate-800 dark:text-white">{switchSource.contact_first_name} {switchSource.contact_last_name}</p>
                <p className="text-sm text-slate-500">{switchSource.contact_phone}</p>
                {switchSource.categorie && <p className="text-sm text-slate-500">Catégorie <strong className="text-slate-700 dark:text-slate-200">{switchSource.categorie}</strong> — {((switchSource.montant_total_cents || 0) / 100).toFixed(0)} €</p>}
                {switchSource.sacrifice_name && <p className="text-sm text-slate-500">Mouton : <strong>{switchSource.sacrifice_name}</strong></p>}
                {switchSourceHistory.length > 0 && (
                  <p className="text-xs text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-700 mt-2">
                    {switchSourceHistory.length} transaction(s) comptable(s) à transférer
                  </p>
                )}
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={handleCancelSwitch} className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-200 transition-colors text-sm">Annuler</button>
                <button onClick={() => setSwitchStep(2)} className="flex-1 py-3 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl transition-colors text-sm flex items-center justify-center gap-2">
                  <FiArrowRight /> Choisir la destination
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════ MODAL SWITCH — ÉTAPE 2 : Saisie ticket destination ══════════════ */}
      {switchStep === 2 && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-800 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 bg-orange-50 dark:bg-orange-900/20 border-b border-orange-200 dark:border-orange-800 flex justify-between items-center">
              <h3 className="font-black text-orange-700 dark:text-orange-400 flex items-center gap-2">
                <FiRepeat /> Étape 2 / 3 — Ticket destination
              </h3>
              <button onClick={handleCancelSwitch} className="p-2 bg-white dark:bg-slate-700 rounded-full hover:rotate-90 transition-all"><FiX /></button>
            </div>
            <div className="p-6 space-y-5">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Le ticket <strong className="text-orange-600">#{switchSource?.ticket_num}</strong> de <strong className="text-slate-800 dark:text-white">{switchSource?.contact_first_name} {switchSource?.contact_last_name}</strong> sera déplacé vers :
              </p>
              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">Numéro du ticket libre *</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={switchDestNum}
                    onChange={e => setSwitchDestNum(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleLookupSwitchDest()}
                    placeholder="Ex: 75"
                    className="flex-1 p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-orange-500 dark:text-white font-bold text-lg"
                  />
                  <button onClick={handleLookupSwitchDest} disabled={switchLoading} className="px-5 py-3 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-bold rounded-xl flex items-center gap-2 transition-colors">
                    {switchLoading ? <FiLoader className="animate-spin" /> : <FiSearch />} Vérifier
                  </button>
                </div>
                <p className="text-xs text-slate-400 mt-2">Le ticket doit être libre (statut "disponible")</p>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setSwitchStep(1)} className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-200 transition-colors text-sm">Retour</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════ MODAL SWITCH — ÉTAPE 3 : Confirmation finale ══════════════ */}
      {switchStep === 3 && switchSource && switchDest && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-800 w-full max-w-2xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden">
            <div className="p-5 bg-orange-50 dark:bg-orange-900/20 border-b border-orange-200 dark:border-orange-800 flex justify-between items-center shrink-0">
              <h3 className="font-black text-orange-700 dark:text-orange-400 flex items-center gap-2">
                <FiRepeat /> Étape 3 / 3 — Confirmation
              </h3>
              <button onClick={handleCancelSwitch} className="p-2 bg-white dark:bg-slate-700 rounded-full hover:rotate-90 transition-all"><FiX /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">

              {/* Résumé de l'opération */}
              <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-300 dark:border-orange-700 rounded-2xl p-4 text-center">
                <p className="text-sm font-black text-orange-800 dark:text-orange-300">
                  {switchSource.contact_first_name} {switchSource.contact_last_name} sera déplacé(e) de
                </p>
                <p className="text-base font-black text-red-600 mt-1">
                  Ticket #{switchSource.ticket_num} — {switchSource.creneaux_horaires ? `${getJourLabel(switchSource.creneaux_horaires.date)} à ${heure(switchSource.creneaux_horaires.heure_debut)}` : 'Créneau inconnu'}
                </p>
                <p className="text-orange-500 font-black my-1">↓</p>
                <p className="text-base font-black text-emerald-600">
                  Ticket #{switchDest.ticket_num} — {switchDest.creneaux_horaires ? `${getJourLabel(switchDest.creneaux_horaires.date)} à ${heure(switchDest.creneaux_horaires.heure_debut)}` : 'Créneau inconnu'}
                </p>
              </div>

              {/* Comparaison côte à côte */}
              <div className="grid grid-cols-2 gap-4">
                {/* Ticket source */}
                <div className="bg-red-50 dark:bg-red-900/20 rounded-2xl p-4 border-2 border-red-300 dark:border-red-700">
                  <p className="text-xs font-black text-red-600 dark:text-red-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-500" /> Ticket source → stock
                  </p>
                  <p className="text-2xl font-black text-red-600">#{switchSource.ticket_num}</p>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-1 flex items-center gap-1">
                    <FiCalendar size={10} />
                    {switchSource.creneaux_horaires ? `${getJourLabel(switchSource.creneaux_horaires.date)} à ${heure(switchSource.creneaux_horaires.heure_debut)}` : '—'}
                  </p>
                  <p className="font-bold text-slate-800 dark:text-white text-sm mt-2">{switchSource.contact_first_name} {switchSource.contact_last_name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{switchSource.contact_phone}</p>
                  {switchSource.categorie && <p className="text-xs text-slate-500 mt-1">Cat. <strong>{switchSource.categorie}</strong> — {((switchSource.montant_total_cents || 0) / 100).toFixed(0)} €</p>}
                  <p className="text-xs text-red-600 dark:text-red-400 font-bold mt-3 pt-2 border-t border-red-200 dark:border-red-800">Remis en stock</p>
                </div>

                {/* Ticket destination */}
                <div className="bg-emerald-50 dark:bg-emerald-900/20 rounded-2xl p-4 border-2 border-emerald-300 dark:border-emerald-700">
                  <p className="text-xs font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> Ticket destination
                  </p>
                  <p className="text-2xl font-black text-emerald-600">#{switchDest.ticket_num}</p>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-1 flex items-center gap-1">
                    <FiCalendar size={10} />
                    {switchDest.creneaux_horaires ? `${getJourLabel(switchDest.creneaux_horaires.date)} à ${heure(switchDest.creneaux_horaires.heure_debut)}` : '—'}
                  </p>
                  <p className="text-xs text-slate-400 mt-2">Actuellement libre</p>
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-3 pt-2 border-t border-emerald-200 dark:border-emerald-800">
                    ← Reçoit les infos + l'historique de paiement
                  </p>
                </div>
              </div>

              {/* Transactions à transférer */}
              {switchSourceHistory.length > 0 ? (
                <div className="bg-slate-50 dark:bg-slate-900/30 rounded-2xl p-4 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs font-black text-slate-500 uppercase tracking-wider mb-3">
                    {switchSourceHistory.length} transaction(s) financière(s) à transférer
                  </p>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {switchSourceHistory.map(tx => (
                      <div key={tx.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                        <span className="text-slate-500">{new Date(tx.created_at).toLocaleString('fr-FR')} — {tx.type_mouvement} ({tx.moyen_paiement})</span>
                        <span className={`font-black ${Number(tx.montant_cents) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {Number(tx.montant_cents) >= 0 ? '+' : ''}{(Number(tx.montant_cents) / 100).toFixed(2)} €
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400 text-center">Aucune transaction financière sur ce ticket.</p>
              )}

              <p className="text-xs text-slate-400 dark:text-slate-500 text-center">
                Le numéro de ticket change : le client devra recevoir un nouveau billet. L'opération est tracée.
              </p>
            </div>

            <div className="p-5 border-t border-slate-200 dark:border-slate-700 flex gap-3 shrink-0">
              <button onClick={() => setSwitchStep(2)} disabled={switchLoading} className="flex-1 py-3 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-200 transition-colors text-sm">Retour</button>
              <button onClick={handleConfirmSwitch} disabled={switchLoading} className="flex-2 px-8 py-3 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-black rounded-xl flex items-center justify-center gap-2 transition-colors shadow-lg shadow-orange-500/20">
                {switchLoading ? <FiLoader className="animate-spin" /> : <FiRepeat />}
                Confirmer : #{switchSource.ticket_num} → #{switchDest.ticket_num}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modale Email libre ── */}
      {showMailModal && selectedOrder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/90 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-800 w-full max-w-lg rounded-3xl shadow-2xl p-6 md:p-8">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-2xl font-black text-slate-800 dark:text-white flex items-center gap-2"><FiMail className="text-blue-500" /> Écrire au client</h3>
              <button onClick={() => setShowMailModal(false)} className="text-slate-400 hover:text-red-500 bg-slate-100 dark:bg-slate-700 p-2 rounded-full"><FiX /></button>
            </div>
            <div className="mb-6 p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-700">
              <p className="text-sm text-slate-500">Destinataire :</p>
              <p className="font-bold text-slate-800 dark:text-white">{selectedOrder.contact_first_name} {selectedOrder.contact_last_name} ({selectedOrder.contact_email})</p>
            </div>
            <form onSubmit={handleSendCustomMail} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Sujet *</label>
                <input required type="text" value={customMailSubject} onChange={e => setCustomMailSubject(e.target.value)} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-blue-500 dark:text-white" />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">Message *</label>
                <textarea required rows="6" value={customMailBody} onChange={e => setCustomMailBody(e.target.value)} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-blue-500 dark:text-white resize-none"></textarea>
              </div>
              <div className="flex gap-3 pt-4">
                <button type="button" onClick={() => setShowMailModal(false)} className="flex-1 py-3 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200 transition-colors">Annuler</button>
                <button type="submit" disabled={sendingCustomMail} className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 flex justify-center items-center gap-2 transition-all">
                  {sendingCustomMail ? <FiLoader className="animate-spin" /> : <FiSend />} Envoyer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modale SMS libre ── */}
      {showSmsModal && selectedOrder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/90 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-800 w-full max-w-lg rounded-3xl shadow-2xl p-6 md:p-8">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-2xl font-black text-slate-800 dark:text-white flex items-center gap-2"><FiMessageSquare className="text-emerald-500" /> Envoyer un SMS</h3>
              <button onClick={() => setShowSmsModal(false)} className="text-slate-400 hover:text-red-500 bg-slate-100 dark:bg-slate-700 p-2 rounded-full"><FiX /></button>
            </div>
            <div className="mb-6 p-4 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl border border-emerald-100 dark:border-emerald-800/50">
              <p className="text-sm text-emerald-700 dark:text-emerald-400">Numéro du client :</p>
              <p className="font-bold text-emerald-800 dark:text-emerald-300">{selectedOrder.contact_first_name} {selectedOrder.contact_last_name} ({selectedOrder.contact_phone})</p>
            </div>
            <form onSubmit={handleSendCustomSms} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1 flex justify-between">
                  <span>Message (SMS) *</span>
                  <span className={`text-xs ${customSmsBody.length > 160 ? 'text-red-500' : 'text-slate-400'}`}>{customSmsBody.length}/160</span>
                </label>
                <textarea required rows="4" value={customSmsBody} onChange={e => setCustomSmsBody(e.target.value)} className="w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-emerald-500 dark:text-white resize-none"></textarea>
              </div>
              <div className="flex gap-3 pt-4">
                <button type="button" onClick={() => setShowSmsModal(false)} className="flex-1 py-3 bg-slate-100 text-slate-600 font-bold rounded-xl hover:bg-slate-200 transition-colors">Annuler</button>
                <button type="submit" disabled={sendingCustomSms || !customSmsBody.trim()} className="flex-1 py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 flex justify-center items-center gap-2 transition-all">
                  {sendingCustomSms ? <FiLoader className="animate-spin" /> : <FiSend />} Envoyer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}