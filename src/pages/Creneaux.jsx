import { useCallback, useEffect, useRef, useState } from "react";
import { exiger, rpc, supabase, toutCharger } from "../lib/supabase";
import { formatJour, heure, nomDuJour, statutMetier } from "../lib/outils";
import { useNotification } from "../contexts/NotificationContext";
import {
  FiClock, FiUsers, FiEdit3, FiPlus, FiTrash2, FiPieChart, FiEye, FiSearch, FiPrinter, FiPhone, FiFileText, FiX, FiCalendar,
  FiBox, FiTag, FiXCircle, FiCheck, FiLayers, FiUser, FiInfo, FiGrid, FiSettings, FiGlobe, FiEyeOff,
  FiZap, FiAlertTriangle, FiChevronRight
} from "react-icons/fi";
import { logAction } from "../lib/journal";

const chargerJours = () => exiger(supabase.from("jours_fete").select("*").order("numero"));
const chargerCreneaux = () => exiger(supabase.from("creneaux_horaires").select("*").order("date").order("heure_debut"));
const ticketsDuCreneau = (id) => toutCharger(() => supabase.from("commandes").select("*").eq("creneau_id", id).order("ticket_num").order("id"));

/** Recharge à l'ouverture, puis à chaque changement dans la base, en regroupant les changements rapprochés. */
function useTempsReel(nom, tables, charger) {
  const dernier = useRef(charger);
  useEffect(() => { dernier.current = charger; }, [charger]);
  useEffect(() => { charger(); }, [charger]);
  const liste = tables.join(",");
  useEffect(() => {
    let attente;
    const canal = supabase.channel(nom);
    for (const table of liste.split(",")) {
      canal.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        clearTimeout(attente);
        attente = setTimeout(() => dernier.current(), 1500);
      });
    }
    canal.subscribe();
    return () => {
      clearTimeout(attente);
      supabase.removeChannel(canal);
    };
  }, [nom, liste]);
}

// =========================================================
// SOUS-COMPOSANT 1 : GESTION DES CRENEAUX
// =========================================================
function CreneauxManager({ userRole }) {
  const [creneaux, setCreneaux] = useState([]);
  const [joursConfig, setJoursConfig] = useState([]);
  const [loading, setLoading] = useState(true);
  const { showNotification } = useNotification();
  
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({ 
    date: "", heure_debut: "", heure_fin: "", capacite_max: 50, is_online: true 
  });
  
  const [showDatesModal, setShowDatesModal] = useState(false);
  const [editJours, setEditJours] = useState([]);

  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [slotOrders, setSlotOrders] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const [stats, setStats] = useState({ totalQuota: 0, totalResa: 0, percent: 0 });

  // ── États modal création urgence ──────────────────────────────────────────
  const [showUrgenceModal, setShowUrgenceModal]         = useState(false);
  const [urgenceStep, setUrgenceStep]                   = useState(0);
  const [urgenceForm, setUrgenceForm]                   = useState({ date: "", heure_debut: "", heure_fin: "", capacite_max: 10, is_online: false });
  const [urgenceTicketInput, setUrgenceTicketInput]     = useState("");
  const [urgenceTickets, setUrgenceTickets]             = useState([]);
  const [urgenceTicketsStatus, setUrgenceTicketsStatus] = useState({});
  const [urgenceLoading, setUrgenceLoading]             = useState(false);
  const [urgenceSlotExists, setUrgenceSlotExists]       = useState(false);

  const fetchCreneaux = useCallback(async () => {
    try {
      const [jours, slots, occupation] = await Promise.all([chargerJours(), chargerCreneaux(), rpc("occupation_creneaux")]);
      const parCreneau = new Map(occupation.map((o) => [o.creneau_id, o]));
      const liste = slots.map((slot) => ({
        ...slot,
        remplissage: Number(parCreneau.get(slot.id)?.vendus ?? 0),
        en_stock: Number(parCreneau.get(slot.id)?.en_stock ?? 0),
      }));
      const totalQuota = liste.reduce((somme, c) => somme + (c.capacite_max || 0), 0);
      const totalResa = liste.reduce((somme, c) => somme + c.remplissage, 0);
      setJoursConfig(jours);
      setCreneaux(liste);
      setStats({ totalQuota, totalResa, percent: totalQuota > 0 ? Math.round((totalResa / totalQuota) * 100) : 0 });
    } catch {
      showNotification("Les créneaux n'ont pas pu être chargés.", "error");
    } finally {
      setLoading(false);
    }
  }, [showNotification]);
  useTempsReel("creneaux-live", ["commandes", "creneaux_horaires", "jours_fete"], fetchCreneaux);

  const openDetails = async (slot) => {
    setSelectedSlot(slot);
    setSlotOrders([]);
    setSearchTerm("");
    setDetailLoading(true);
    setShowDetailModal(true);
    try {
      setSlotOrders((await ticketsDuCreneau(slot.id)).filter((c) => statutMetier(c) !== "annule"));
    } catch {
      showNotification("Les tickets du créneau n'ont pas pu être chargés.", "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const openModal = (creneau = null) => {
      if (creneau) {
          setEditingId(creneau.id);
          setFormData({ date: creneau.date, heure_debut: creneau.heure_debut, heure_fin: creneau.heure_fin, capacite_max: creneau.capacite_max, is_online: creneau.is_online ?? true });
      } else {
          setEditingId(null);
          const defaultDate = joursConfig.length > 0 ? joursConfig[0].date_fete : "";
          setFormData({ date: defaultDate, heure_debut: "", heure_fin: "", capacite_max: 50, is_online: true });
      }
      setShowModal(true);
  };

  const openDatesModal = () => {
      setEditJours(joursConfig.map(j => ({ ...j })));
      setShowDatesModal(true);
  };

  const toggleOnlineStatus = async (slot) => {
    const enLigne = !slot.is_online;
    try {
      await exiger(supabase.from("creneaux_horaires").update({ is_online: enLigne }).eq("id", slot.id).select("id").single());
      logAction("MODIFICATION", "CRENEAU", { creneau: slot.id, en_ligne: enLigne });
      showNotification(`Créneau de ${heure(slot.heure_debut)} ${enLigne ? "visible" : "masqué"} sur le site.`, "success");
      setSelectedSlot((actuel) => (actuel?.id === slot.id ? { ...actuel, is_online: enLigne } : actuel));
      fetchCreneaux();
    } catch {
      showNotification("Le créneau n'a pas pu être modifié.", "error");
    }
  };

  const ajouterJour = () => setEditJours((jours) => [...jours, { numero: Math.max(0, ...jours.map((j) => j.numero)) + 1, date_fete: "", nouveau: true }]);

  const retirerJour = async (jour) => {
    if (jour.nouveau) return setEditJours((jours) => jours.filter((j) => j !== jour));
    const nombre = creneaux.filter((c) => c.date === jour.date_fete).length;
    if (nombre > 0) return showNotification(`Supprimez d'abord les ${nombre} créneaux du jour ${jour.numero}.`, "error");
    if (!window.confirm(`Supprimer le jour ${jour.numero} ?`)) return;
    try {
      await exiger(supabase.from("jours_fete").delete().eq("numero", jour.numero));
      logAction("SUPPRESSION", "JOUR", { numero: jour.numero, date: jour.date_fete });
      setEditJours((jours) => jours.filter((j) => j !== jour));
      fetchCreneaux();
    } catch (err) {
      showNotification(err.message, "error");
    }
  };

  const handleSaveDates = async (e) => {
    e.preventDefault();
    if (new Set(editJours.map((j) => j.date_fete)).size < editJours.length) return showNotification("Deux jours ne peuvent pas avoir la même date.", "error");
    const lignes = (nouveau) => editJours.filter((j) => Boolean(j.nouveau) === nouveau).map(({ numero, date_fete }) => ({ numero, date_fete }));
    try {
      // Les jours existants et leurs créneaux bougent ensemble, ou pas du tout
      if (lignes(false).length) await rpc("decaler_jours", { p_jours: lignes(false) });
      if (lignes(true).length) {
        await exiger(supabase.from("jours_fete").insert(lignes(true)));
        logAction("CREATION", "JOUR", { jours: lignes(true) });
      }
      showNotification("Les dates sont à jour.", "success");
      setShowDatesModal(false);
    } catch (err) {
      showNotification(err.message, "error");
    }
    fetchCreneaux();
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formData.date) return showNotification("Choisissez un jour.", "error");
    if (formData.heure_debut >= formData.heure_fin) return showNotification("L'heure de fin doit être après l'heure de début.", "error");
    const payload = { ...formData, capacite_max: Number(formData.capacite_max) || 0 };
    const vendus = creneaux.find((c) => c.id === editingId)?.remplissage ?? 0;
    if (payload.capacite_max < vendus) return showNotification(`Ce créneau a déjà ${vendus} réservations : le quota ne peut pas être plus bas.`, "error");
    try {
      const requete = editingId
        ? supabase.from("creneaux_horaires").update(payload).eq("id", editingId)
        : supabase.from("creneaux_horaires").insert([payload]);
      await exiger(requete.select("id").single());
      logAction(editingId ? "MODIFICATION" : "CREATION", "CRENEAU", payload);
      showNotification(editingId ? "Créneau mis à jour." : "Créneau créé. Attribuez-lui maintenant des tickets.", "success");
      setShowModal(false);
      fetchCreneaux();
    } catch (err) {
      showNotification(err.code === "23505" ? "Un créneau existe déjà à cette heure." : err.message, "error");
    }
  };

  const handleDelete = async (creneau) => {
    const stock = creneau.en_stock ? ` Ses ${creneau.en_stock} tickets libres seront retirés du stock.` : "";
    if (!window.confirm(`Supprimer le créneau de ${heure(creneau.heure_debut)} ?${stock}`)) return;
    try {
      await rpc("supprimer_creneau", { p_creneau_id: creneau.id });
      showNotification("Créneau supprimé.", "success");
      fetchCreneaux();
    } catch (err) {
      showNotification(err.message, "error");
    }
  };

  const getStatusBadge = (cmd) => {
    const [texte, style] = {
      libre: ["Libre", "bg-white text-slate-400 border-slate-200"],
      bouclee: ["Bouclée", "bg-emerald-600 text-white border-emerald-600"],
      paye: ["Payé", "bg-green-100 text-green-700 border-green-200"],
      reserve: ["Acompte", "bg-orange-100 text-orange-700 border-orange-200"],
      attente: ["À payer", "bg-slate-100 text-slate-600 border-slate-200"],
    }[statutMetier(cmd)];
    return <span className={`px-2 py-1 rounded text-xs font-bold border ${style}`}>{texte}</span>;
  };

  const filteredOrders = slotOrders.filter(o => 
      (o.contact_last_name || "").toLowerCase().includes(searchTerm.toLowerCase()) || 
      (o.ticket_num || "").toString().includes(searchTerm)
  );
  
  const getJourLabel = (date) => nomDuJour(joursConfig, date);
  const handleCapacityChange = (e) => { const val = e.target.value; setFormData({ ...formData, capacite_max: val === '' ? '' : parseInt(val) }); };

  // ── Urgence : helpers ─────────────────────────────────────────────────────
  const resetUrgenceModal = () => {
    setUrgenceStep(0);
    const defaultDate = joursConfig.length > 0 ? joursConfig[0].date_fete : "";
    setUrgenceForm({ date: defaultDate, heure_debut: "", heure_fin: "", capacite_max: 10, is_online: false });
    setUrgenceTicketInput("");
    setUrgenceTickets([]);
    setUrgenceTicketsStatus({});
    setUrgenceSlotExists(false);
  };

  const openUrgenceModal = () => {
    resetUrgenceModal();
    setShowUrgenceModal(true);
  };

  const removeUrgenceTicket = (num) => {
    setUrgenceTickets(prev => prev.filter(n => n !== num));
    setUrgenceTicketsStatus(prev => { const next = { ...prev }; delete next[num]; return next; });
  };

  // Vérification du doublon de créneau + passage step 1
  const handleUrgenceNext = async () => {
    if (!urgenceForm.date || !urgenceForm.heure_debut || !urgenceForm.heure_fin) {
      showNotification("Remplissez le jour, l'heure de début et l'heure de fin.", "error"); return;
    }
    if (urgenceForm.heure_debut >= urgenceForm.heure_fin) {
      showNotification("L'heure de fin doit être après l'heure de début.", "error"); return;
    }
    setUrgenceLoading(true);
    let existants;
    try {
      existants = await exiger(supabase.from("creneaux_horaires").select("id").eq("date", urgenceForm.date).eq("heure_debut", urgenceForm.heure_debut));
    } catch {
      return showNotification("La vérification a échoué. Réessayez.", "error");
    } finally {
      setUrgenceLoading(false);
    }
    if (existants.length > 0) {
      setUrgenceSlotExists(true);
      showNotification("Un créneau avec cette date et heure de début existe déjà !", "error");
      return;
    }
    setUrgenceSlotExists(false);
    setUrgenceStep(1);
  };

  // Parsing + vérification des tickets saisis
  const handleAddUrgenceTickets = async () => {
    const saisis = urgenceTicketInput.split(/[\s,;]+/).filter((n) => /^[1-9]\d*$/.test(n)).map(Number);
    const liste = [...new Set([...urgenceTickets, ...saisis])];
    if (liste.length === urgenceTickets.length) return setUrgenceTicketInput("");
    setUrgenceLoading(true);
    try {
      const existants = await exiger(supabase.from("commandes").select("ticket_num, statut, creneau_id").in("ticket_num", liste).not("statut", "in", "(annule,annulee)"));
      setUrgenceTicketsStatus(Object.fromEntries(existants.map((t) => [t.ticket_num, t])));
      setUrgenceTickets(liste);
      setUrgenceTicketInput("");
    } catch {
      showNotification("Les tickets n'ont pas pu être vérifiés. Réessayez.", "error");
    } finally {
      setUrgenceLoading(false);
    }
  };

  // Création finale
  const handleConfirmUrgence = async () => {
    const takenNums = urgenceTickets.filter(num => {
      const s = urgenceTicketsStatus[num];
      return s && s.statut !== 'disponible';
    });
    if (takenNums.length > 0) {
      showNotification(`Retirez les ${takenNums.length} ticket(s) vendus/réservés avant de continuer.`, "error"); return;
    }
    setUrgenceLoading(true);
    try {
      const creneau = await exiger(supabase.from("creneaux_horaires")
        .insert([{ ...urgenceForm, capacite_max: Number(urgenceForm.capacite_max) }]).select().single());
      try {
        const nouveaux = urgenceTickets.filter((n) => !urgenceTicketsStatus[n]);
        const deplaces = urgenceTickets.filter((n) => urgenceTicketsStatus[n]);
        if (nouveaux.length) await rpc("assigner_liste_tickets", { p_ticket_nums: nouveaux, p_creneau_id: creneau.id });
        if (deplaces.length) await rpc("deplacer_stock", { p_ticket_nums: deplaces, p_creneau_id: creneau.id });
        logAction("CREATION_URGENCE", "CRENEAU", { date: urgenceForm.date, heure: urgenceForm.heure_debut, nouveaux: nouveaux.length, deplaces: deplaces.length });
        showNotification(`Créneau créé avec ${urgenceTickets.length} ticket(s).`, "success");
        setShowUrgenceModal(false);
        resetUrgenceModal();
      } catch (err) {
        // Un ticket a été pris entre-temps : le créneau reste, il suffit de lui attribuer d'autres tickets
        showNotification(`Le créneau est créé, mais des tickets manquent : ${err.message} Complétez-le dans l'onglet Stock.`, "error");
        setShowUrgenceModal(false);
      }
      fetchCreneaux();
    } catch (err) {
      showNotification(err.message, "error");
    } finally {
      setUrgenceLoading(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in pb-20">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:hidden">
          <div className="lg:col-span-2 flex flex-col justify-center">
                <h1 className="text-4xl font-extrabold text-slate-900 dark:text-white flex items-center gap-3 tracking-tight">
                    <div className="p-3 bg-gradient-to-br from-emerald-500 to-green-600 rounded-2xl text-white shadow-xl shadow-emerald-500/30"><FiClock className="text-3xl" /></div>
                    Configuration Horaires
                </h1>
                <p className="text-slate-500 dark:text-slate-400 mt-2 font-medium text-lg ml-1">Gérez la capacité d'accueil de l'abattoir et la visibilité en ligne.</p>
          </div>
          <div className="bg-slate-900 text-white p-6 rounded-3xl shadow-xl flex flex-col justify-between relative overflow-hidden group">
              <div className="absolute right-0 top-0 w-40 h-40 bg-white/10 rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none group-hover:bg-white/20 transition-all"></div>
              <div className="flex justify-between items-start relative z-10">
                  <div>
                      <p className="text-slate-400 font-bold uppercase text-xs tracking-wider">Capacité Globale</p>
                      <div className="flex items-baseline gap-2 mt-1"><span className="text-4xl font-black">{stats.totalResa}</span><span className="text-slate-400 font-medium">/ {stats.totalQuota}</span></div>
                  </div>
                  <div className="p-3 bg-white/10 rounded-xl backdrop-blur-sm"><FiPieChart className="text-2xl"/></div>
              </div>
              <div className="mt-4 relative z-10">
                  <div className="flex justify-between text-xs font-bold mb-1"><span>Taux d'occupation</span><span>{stats.percent}%</span></div>
                  <div className="h-2 w-full bg-slate-700 rounded-full overflow-hidden"><div className={`h-full transition-all duration-1000 ease-out ${stats.percent > 90 ? 'bg-red-500' : 'bg-emerald-500'}`} style={{width: `${stats.percent}%`}}></div></div>
              </div>
          </div>
      </div>

      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 print:hidden">
          <button onClick={openDatesModal} className="w-full sm:w-auto px-5 py-3 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-bold shadow-sm flex items-center justify-center gap-2 transition-all">
              <FiSettings className="text-xl text-slate-400" /> Jours et dates
          </button>

          <div className="flex items-center gap-3">
              {userRole === 'admin_global' && (
                <button onClick={openUrgenceModal} className="w-full sm:w-auto px-6 py-3 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white rounded-xl font-bold shadow-lg shadow-orange-500/30 flex items-center justify-center gap-2 transition-all transform hover:-translate-y-1 active:scale-95">
                    <FiZap className="text-xl" /> Création Urgence
                </button>
              )}
              <button onClick={() => openModal()} className="w-full sm:w-auto px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-lg shadow-emerald-500/30 flex items-center justify-center gap-2 transition-all transform hover:-translate-y-1 active:scale-95">
                  <FiPlus className="text-xl" /> Nouveau Créneau
              </button>
          </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 print:hidden">
        {loading ? <p className="col-span-full text-center py-10 text-slate-400 animate-pulse">Chargement...</p> : creneaux.length === 0 ? 
            <div className="col-span-full text-center py-20 bg-slate-50 dark:bg-slate-800 rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-700"><FiClock className="mx-auto text-4xl text-slate-300 mb-4"/><p className="text-slate-500 font-medium">Aucun créneau configuré.</p></div> : 
            creneaux.map((c) => {
            const percent = Math.min(100, (c.remplissage / (c.capacite_max || 1)) * 100);
            let statusColor = percent >= 100 ? "bg-slate-800" : percent > 85 ? "bg-red-500" : "bg-emerald-500";
            
            // Si le créneau est hors ligne, on grise un peu la carte pour que ce soit visuel
            const cardOpacity = c.is_online ? "opacity-100" : "opacity-80 grayscale-[20%]";

            return (
                <div key={c.id} className={`group bg-white dark:bg-slate-800 rounded-3xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden flex flex-col hover:shadow-2xl transition-all duration-300 relative ${cardOpacity}`}>
                    <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${statusColor}`}></div>
                    
                    {/* Badge visuel "Hors Ligne" directement sur la carte */}
                    {!c.is_online && (
                        <div className="absolute top-4 right-4 bg-slate-100 text-slate-500 text-[10px] font-black uppercase px-2 py-1 rounded border border-slate-200 flex items-center gap-1">
                            <FiEyeOff /> Hors ligne
                        </div>
                    )}

                    <div className="p-6 flex-1">
                        <div className="mb-2 text-xs font-bold uppercase text-slate-400 flex items-center gap-1"><FiCalendar /> {getJourLabel(c.date)}</div>
                        <div className="flex justify-between items-start mb-4"><h3 className="text-2xl font-black text-slate-800 dark:text-white tracking-tight">{heure(c.heure_debut)} <span className="text-slate-300 mx-1 font-light">à</span> {heure(c.heure_fin)}</h3></div>
                        <div className="space-y-3">
                            <div className="flex justify-between items-end">
                                <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-sm font-medium"><FiUsers className="text-lg"/> Réservés</div>
                                <div className="text-right">
                                    <span className="text-2xl font-black text-slate-900 dark:text-white">{c.remplissage}</span>
                                    <span className="text-sm text-slate-400 font-bold"> / {c.capacite_max}</span>
                                </div>
                            </div>
                            <div className="h-3 w-full bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden p-0.5"><div className={`h-full rounded-full ${statusColor} shadow-sm transition-all duration-1000 ease-out`} style={{ width: `${percent}%` }}></div></div>
                            <p className={`text-xs font-bold ${c.en_stock ? "text-slate-500" : "text-red-600"}`}>{c.en_stock ? `${c.en_stock} ticket(s) en vente` : "Aucun ticket en vente"}</p>
                        </div>
                    </div>
                    <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-700 flex justify-between items-center">
                        <div className="flex gap-2">
                            <button onClick={() => openDetails(c)} className="flex items-center gap-2 px-3 py-1.5 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 rounded-lg text-sm font-bold hover:bg-emerald-200 transition-colors">
                                <FiEye /> Détails
                            </button>
                            
                            {/* BOUTON ON/OFF SUR LA CARTE */}
                            <button onClick={() => toggleOnlineStatus(c)} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-bold transition-colors ${c.is_online ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`} title={c.is_online ? "Masquer ce créneau sur le site en ligne" : "Afficher ce créneau sur le site en ligne"}>
                                {c.is_online ? <FiGlobe /> : <FiEyeOff />} {c.is_online ? "ON" : "OFF"}
                            </button>
                        </div>
                        <div className="flex gap-2">
                            <button onClick={() => openModal(c)} className="p-2 text-slate-400 hover:text-emerald-600 transition-colors"><FiEdit3 /></button>
                            <button onClick={() => handleDelete(c)} className="p-2 text-slate-400 hover:text-red-600 transition-colors"><FiTrash2 /></button>
                        </div>
                    </div>
                </div>
            );
        })}
      </div>

      {showDatesModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in print:hidden">
            <div className="bg-white dark:bg-slate-800 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
                <div className="p-6 bg-slate-900 text-white flex justify-between items-center">
                    <h2 className="text-xl font-bold flex items-center gap-2">Dates Officielles</h2>
                    <button onClick={() => setShowDatesModal(false)} className="bg-white/10 hover:bg-white/20 p-2 rounded-full transition-colors"><FiX/></button>
                </div>
                <form onSubmit={handleSaveDates} className="p-6 space-y-6">
                    <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">Modifiez les dates. Tous les créneaux existants s'adapteront automatiquement.</p>
                    <div className="space-y-4 max-h-60 overflow-y-auto pr-2">
                        {editJours.map((jour) => (
                            <div key={jour.numero} className="space-y-2">
                                <div className="flex justify-between"><label htmlFor={`jour-${jour.numero}`} className="text-xs font-bold text-slate-500 uppercase flex items-center gap-2"><FiCalendar /> Jour {jour.numero}</label>
                                <button type="button" aria-label={`Supprimer le jour ${jour.numero}`} onClick={() => retirerJour(jour)} className="text-slate-400 hover:text-red-600"><FiTrash2 /></button></div>
                                <input id={`jour-${jour.numero}`} type="date" required value={jour.date_fete ?? ""} onChange={(e) => setEditJours(editJours.map((j) => (j === jour ? { ...j, date_fete: e.target.value } : j)))} className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500" />
                            </div>
                        ))}
                    </div>
                    <button type="button" onClick={ajouterJour} className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-300 font-bold text-slate-500 hover:text-emerald-600 flex items-center justify-center gap-2"><FiPlus /> Ajouter un jour</button>
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-700 flex gap-3">
                        <button type="button" onClick={() => setShowDatesModal(false)} className="flex-1 py-3 text-slate-500 font-bold hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl transition-colors">Annuler</button>
                        <button type="submit" className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg shadow-emerald-500/30">Mettre à jour</button>
                    </div>
                </form>
            </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in print:hidden">
            <div className="bg-white dark:bg-slate-800 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
                <div className="p-6 bg-slate-900 text-white flex justify-between items-center">
                    <h2 className="text-xl font-bold flex items-center gap-2">{editingId ? "Modifier" : "Nouveau Créneau"}</h2>
                    <button onClick={() => setShowModal(false)} className="bg-white/10 hover:bg-white/20 p-2 rounded-full transition-colors"><FiX/></button>
                </div>
                <form onSubmit={handleSave} className="p-6 space-y-6">
                    <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-500 uppercase">Sélection du Jour</label>
                        <select required value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500">
                            <option value="" disabled>Choisir un jour</option>
                            {joursConfig.map(j => (
                                <option key={j.numero} value={j.date_fete}>Jour {j.numero} ({formatJour(j.date_fete)})</option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-500 uppercase">Début</label>
                            <input type="time" required value={formData.heure_debut} onChange={e => setFormData({...formData, heure_debut: e.target.value})} className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"/>
                        </div>
                        <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-500 uppercase">Fin</label>
                            <input type="time" required value={formData.heure_fin} onChange={e => setFormData({...formData, heure_fin: e.target.value})} className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"/>
                        </div>
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-500 uppercase flex justify-between">Quota <span className="text-emerald-600">{formData.capacite_max}</span></label>
                        <div className="flex items-center gap-4">
                            <FiUsers className="text-slate-400 text-xl"/>
                            <input type="range" min="1" max="500" step="1" value={formData.capacite_max || 0} onChange={handleCapacityChange} className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-600"/>
                            <input type="number" value={formData.capacite_max} onChange={handleCapacityChange} className="w-20 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2 font-bold text-center outline-none focus:ring-2 focus:ring-emerald-500"/>
                        </div>
                    </div>
                    {/* OPTION EN LIGNE DANS LE FORMULAIRE DE MODIFICATION */}
                    <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                        <div>
                            <p className="font-bold text-slate-800 dark:text-white flex items-center gap-2"><FiGlobe /> Visible en ligne</p>
                            <p className="text-xs text-slate-500">Les clients pourront réserver ce créneau sur le site.</p>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                            <input type="checkbox" className="sr-only peer" checked={formData.is_online} onChange={(e) => setFormData({...formData, is_online: e.target.checked})} />
                            <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                        </label>
                    </div>

                    <div className="pt-4 flex gap-3">
                        <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-3 text-slate-500 font-bold hover:bg-slate-50 rounded-xl transition-colors">Annuler</button>
                        <button type="submit" className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg shadow-emerald-500/30">Enregistrer</button>
                    </div>
                </form>
            </div>
        </div>
      )}
      
      {/* ===== MODAL CRÉATION URGENCE ===== */}
      {showUrgenceModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/90 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in print:hidden">
          <div className="bg-white dark:bg-slate-800 w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden">

            {/* Header */}
            <div className="p-6 bg-gradient-to-r from-orange-500 to-red-500 text-white flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                  <FiZap className="text-xl" />
                </div>
                <div>
                  <h2 className="text-xl font-black">Création Urgence</h2>
                  <p className="text-orange-100 text-xs font-medium">
                    {urgenceStep === 0 ? "Étape 1/2 — Définir le créneau" : "Étape 2/2 — Attribuer les tickets"}
                  </p>
                </div>
              </div>
              <button onClick={() => { setShowUrgenceModal(false); resetUrgenceModal(); }} className="p-2 bg-white/10 hover:bg-white/20 rounded-xl transition-colors">
                <FiX />
              </button>
            </div>

            {/* Step indicator */}
            <div className="flex border-b border-slate-200 dark:border-slate-700">
              <div className={`flex-1 py-2.5 text-center text-xs font-black uppercase tracking-wide transition-colors ${urgenceStep === 0 ? 'bg-orange-50 dark:bg-orange-900/20 text-orange-600 border-b-2 border-orange-500' : 'text-slate-400 dark:text-slate-500'}`}>
                1. Détails Créneau
              </div>
              <div className={`flex-1 py-2.5 text-center text-xs font-black uppercase tracking-wide transition-colors ${urgenceStep === 1 ? 'bg-orange-50 dark:bg-orange-900/20 text-orange-600 border-b-2 border-orange-500' : 'text-slate-400 dark:text-slate-500'}`}>
                2. Attribution Tickets
              </div>
            </div>

            {/* ── STEP 1 : Détails créneau ── */}
            {urgenceStep === 0 && (
              <div className="p-6 space-y-5">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase">Jour</label>
                  <select value={urgenceForm.date} onChange={e => { setUrgenceForm({ ...urgenceForm, date: e.target.value }); setUrgenceSlotExists(false); }}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-orange-500">
                    <option value="" disabled>Choisir un jour</option>
                    {joursConfig.map(j => (
                      <option key={j.numero} value={j.date_fete}>
                        Jour {j.numero} — {formatJour(j.date_fete)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase">Heure début</label>
                    <input type="time" value={urgenceForm.heure_debut} onChange={e => { setUrgenceForm({ ...urgenceForm, heure_debut: e.target.value }); setUrgenceSlotExists(false); }}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-orange-500" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase">Heure fin</label>
                    <input type="time" value={urgenceForm.heure_fin} onChange={e => { setUrgenceForm({ ...urgenceForm, heure_fin: e.target.value }); setUrgenceSlotExists(false); }}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-orange-500" />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase flex justify-between">Quota <span className="text-orange-500">{urgenceForm.capacite_max}</span></label>
                  <input type="number" min="1" max="500" value={urgenceForm.capacite_max} onChange={e => setUrgenceForm({ ...urgenceForm, capacite_max: parseInt(e.target.value) || 1 })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-orange-500" />
                </div>

                <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div>
                    <p className="font-bold text-slate-800 dark:text-white text-sm flex items-center gap-2"><FiGlobe /> Visible en ligne</p>
                    <p className="text-xs text-slate-500">Désactivé par défaut pour les créneaux urgence.</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" className="sr-only peer" checked={urgenceForm.is_online} onChange={e => setUrgenceForm({ ...urgenceForm, is_online: e.target.checked })} />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                  </label>
                </div>

                {urgenceSlotExists && (
                  <div className="flex items-center gap-3 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl">
                    <FiAlertTriangle className="text-red-500 text-xl shrink-0" />
                    <p className="text-red-700 dark:text-red-400 text-sm font-bold">Un créneau avec cette date et cette heure de début existe déjà !</p>
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => { setShowUrgenceModal(false); resetUrgenceModal(); }}
                    className="flex-1 py-3 text-slate-500 font-bold hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl transition-colors">
                    Annuler
                  </button>
                  <button type="button" onClick={handleUrgenceNext} disabled={urgenceLoading || urgenceSlotExists}
                    className="flex-1 py-3 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg shadow-orange-500/30 flex items-center justify-center gap-2 transition-all">
                    {urgenceLoading
                      ? <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      : <><FiChevronRight /> Suivant</>}
                  </button>
                </div>
              </div>
            )}

            {/* ── STEP 2 : Attribution tickets ── */}
            {urgenceStep === 1 && (
              <div className="p-6 space-y-5">
                {/* Résumé créneau */}
                <div className="flex items-center gap-3 p-3 bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-xl">
                  <FiClock className="text-orange-500 shrink-0" />
                  <span className="font-black text-orange-700 dark:text-orange-400 text-sm">
                    {joursConfig.find(j => j.date_fete === urgenceForm.date)
                      ? `Jour ${joursConfig.find(j => j.date_fete === urgenceForm.date).numero}`
                      : urgenceForm.date}
                    {' '}{urgenceForm.heure_debut} → {urgenceForm.heure_fin}
                  </span>
                  <span className="ml-auto text-xs text-orange-500 font-bold shrink-0">Quota : {urgenceForm.capacite_max}</span>
                </div>

                {/* Saisie des tickets */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 uppercase">Numéros de tickets</label>
                  <p className="text-xs text-slate-400">Entrez les numéros séparés par virgule, espace ou saut de ligne. Appuyez sur Entrée pour valider.</p>
                  <div className="flex gap-2">
                    <textarea
                      value={urgenceTicketInput}
                      onChange={e => setUrgenceTicketInput(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleAddUrgenceTickets(); } }}
                      placeholder="Ex : 42, 43, 44, 45..."
                      rows={2}
                      className="flex-1 px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-sm outline-none focus:ring-2 focus:ring-orange-500 resize-none dark:text-white placeholder-slate-400"
                    />
                    <button onClick={handleAddUrgenceTickets}
                      className="px-4 bg-orange-100 hover:bg-orange-200 dark:bg-orange-900/30 dark:hover:bg-orange-900/50 text-orange-700 dark:text-orange-400 font-bold rounded-xl transition-colors">
                      <FiPlus />
                    </button>
                  </div>
                </div>

                {/* Liste des tickets saisis */}
                {urgenceTickets.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-slate-500 uppercase">{urgenceTickets.length} ticket(s) saisi(s)</span>
                      <button onClick={() => { setUrgenceTickets([]); setUrgenceTicketsStatus({}); }}
                        className="text-xs text-red-500 hover:underline font-bold">Tout effacer</button>
                    </div>
                    {urgenceLoading ? (
                      <div className="text-center py-4 text-slate-400 text-sm animate-pulse">Vérification en cours...</div>
                    ) : (
                      <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700">
                        {urgenceTickets.map(num => {
                          const s = urgenceTicketsStatus[num];
                          const isTaken = s && s.statut !== 'disponible';
                          const isStock = s && s.statut === 'disponible';
                          return (
                            <span key={num} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-mono font-bold text-xs border transition-colors
                              ${isTaken
                                ? 'bg-red-100 text-red-700 border-red-300 dark:bg-red-900/20 dark:border-red-700'
                                : isStock
                                  ? 'bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-900/20 dark:border-orange-700'
                                  : 'bg-green-100 text-green-700 border-green-300 dark:bg-green-900/20 dark:border-green-700'}`}>
                              {isTaken ? '✗' : isStock ? '⚠' : '✓'} #{num}
                              <button onClick={() => removeUrgenceTicket(num)} className="opacity-50 hover:opacity-100 ml-0.5 transition-opacity"><FiX size={10} /></button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {/* Légende */}
                    <div className="flex flex-wrap gap-4 text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-green-700 dark:text-green-400"><span className="w-3 h-3 rounded bg-green-400 inline-block" /> Libre</span>
                      <span className="flex items-center gap-1.5 text-orange-700 dark:text-orange-400"><span className="w-3 h-3 rounded bg-orange-400 inline-block" /> En stock (déplacé)</span>
                      <span className="flex items-center gap-1.5 text-red-700 dark:text-red-400"><span className="w-3 h-3 rounded bg-red-400 inline-block" /> Vendu/Réservé (bloqué)</span>
                    </div>
                    {urgenceTickets.some(num => urgenceTicketsStatus[num] && urgenceTicketsStatus[num].statut !== 'disponible') && (
                      <div className="flex items-center gap-3 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl">
                        <FiAlertTriangle className="text-red-500 shrink-0" />
                        <p className="text-red-700 dark:text-red-400 text-xs font-bold">Certains tickets sont déjà vendus ou réservés. Retirez-les (✗) pour pouvoir créer le créneau.</p>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setUrgenceStep(0)}
                    className="flex-1 py-3 text-slate-500 font-bold hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl transition-colors">
                    ← Retour
                  </button>
                  <button type="button" onClick={handleConfirmUrgence}
                    disabled={urgenceLoading || urgenceTickets.some(num => urgenceTicketsStatus[num] && urgenceTicketsStatus[num].statut !== 'disponible')}
                    className="flex-1 py-3 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg shadow-orange-500/30 flex items-center justify-center gap-2 transition-all">
                    {urgenceLoading
                      ? <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      : <><FiZap /> Créer le Créneau d'Urgence</>}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showDetailModal && selectedSlot && (
          <div className="fixed inset-0 z-50 bg-slate-900/95 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in zoom-in-95 duration-200 print:bg-white print:p-0 print:block">
              <div className="bg-white dark:bg-slate-800 w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden print:shadow-none print:w-full print:max-w-none print:rounded-none flex flex-col max-h-[90vh]">
                  <div className="p-6 bg-slate-900 text-white flex justify-between items-start print:hidden shrink-0">
                      <div className="space-y-2">
                          <h2 className="text-2xl font-bold flex items-center gap-2">
                              <FiFileText /> Liste du Créneau
                              <span className="text-sm bg-emerald-500/30 text-emerald-300 px-3 py-1 rounded-full ml-2 border border-emerald-500/50">{filteredOrders.length} tickets</span>
                          </h2>
                          <div className="flex items-center gap-4">
                              <p className="text-slate-400 font-mono text-lg">{getJourLabel(selectedSlot.date)} • {heure(selectedSlot.heure_debut)} - {heure(selectedSlot.heure_fin)}</p>
                              {/* BOUTON ON/OFF DANS LA MODALE DE DETAILS */}
                              <button onClick={() => toggleOnlineStatus(selectedSlot)} className={`text-xs px-2 py-1 rounded font-bold flex items-center gap-1 border transition-colors ${selectedSlot.is_online ? 'bg-blue-900/50 text-blue-300 border-blue-500' : 'bg-slate-800 text-slate-400 border-slate-600'}`}>
                                  {selectedSlot.is_online ? <FiGlobe /> : <FiEyeOff />} {selectedSlot.is_online ? "En ligne" : "Hors ligne"}
                              </button>
                          </div>
                      </div>
                      <div className="flex gap-3">
                          <button onClick={() => window.print()} className="bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-2 rounded-lg font-bold flex items-center gap-2 shadow-lg"><FiPrinter/> Imprimer</button>
                          <button onClick={() => setShowDetailModal(false)} className="bg-white/10 hover:bg-white/20 p-2 rounded-full transition-colors"><FiX className="text-xl"/></button>
                      </div>
                  </div>
                  <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700 print:hidden shrink-0">
                      <div className="relative">
                          <FiSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-lg" />
                          <input type="text" placeholder="Rechercher un client..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full pl-12 pr-4 py-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium outline-none focus:ring-2 focus:ring-emerald-500"/>
                      </div>
                  </div>
                  <div className="overflow-y-auto flex-1 p-0">
                      {detailLoading ? <div className="p-10 text-center">Chargement...</div> : (
                          <table className="w-full text-left text-sm">
                              <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 z-10 print:static">
                                  <tr className="text-slate-500 uppercase text-xs border-b border-slate-200 dark:border-slate-700 print:border-black"><th className="p-4 print:p-2">Ticket</th><th className="p-4 print:p-2">Client</th><th className="p-4 print:p-2">Tel</th><th className="p-4 print:p-2 text-center">Statut</th><th className="hidden print:table-cell p-4 border-l border-black">Émargement</th></tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-700 print:divide-slate-300">
                                  {filteredOrders.map(order => (
                                      <tr key={order.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 print:hover:bg-transparent">
                                          <td className="p-4 print:p-2 font-mono font-bold text-emerald-600 print:text-black">#{order.ticket_num}</td>
                                          <td className="p-4 print:p-2 font-bold text-slate-800 dark:text-white print:text-black">{order.contact_last_name || "Libre"} {order.contact_first_name || ""}</td>
                                          <td className="p-4 print:p-2 text-slate-500 flex items-center gap-2 print:text-black"><FiPhone className="print:hidden"/> {order.contact_phone || "-"}</td>
                                          <td className="p-4 print:p-2 text-center">{getStatusBadge(order)}</td>
                                          <td className="hidden print:table-cell border-l border-black"></td>
                                      </tr>
                                  ))}
                              </tbody>
                          </table>
                      )}
                  </div>
              </div>
          </div>
      )}
    </div>
  );
}

// =========================================================
// SOUS-COMPOSANT 2 : GESTION DU STOCK
// =========================================================
function StockManager() {
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(true);
  
  const [creneaux, setCreneaux] = useState([]);
  const [ticketsDispo, setTicketsDispo] = useState({});
  const [joursConfig, setJoursConfig] = useState([]);
  const [inputs, setInputs] = useState({}); 

  const [showModal, setShowModal] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState(null);
  const [isRetraitMode, setIsRetraitMode] = useState(false);

  const [gridRange, setGridRange] = useState({ start: 1, end: 500 });
  const [allTicketsStatus, setAllTicketsStatus] = useState({});
  const [selectedForAdd, setSelectedForAdd] = useState([]);
  const [selectedForRetrait, setSelectedForRetrait] = useState([]);

  const [showDetailModal, setShowDetailModal] = useState(false);
  const [detailTickets, setDetailTickets] = useState([]); 
  const [selectedTicketInfo, setSelectedTicketInfo] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [jours, slots, tickets] = await Promise.all([
        chargerJours(),
        chargerCreneaux(),
        toutCharger(() => supabase.from("commandes").select("ticket_num, creneau_id, statut").not("statut", "in", "(annule,annulee)").order("ticket_num").order("id")),
      ]);
      setJoursConfig(jours);
      setCreneaux(slots);
      setAllTicketsStatus(Object.fromEntries(tickets.map((t) => [t.ticket_num, t])));
      const stock = {};
      for (const t of tickets) if (t.statut === "disponible") (stock[t.creneau_id] ??= []).push(t.ticket_num);
      setTicketsDispo(stock);
      if (showDetailModal && selectedSlotId) setDetailTickets(await ticketsDuCreneau(selectedSlotId));
    } catch {
      showNotification("Le stock n'a pas pu être chargé.", "error");
    } finally {
      setLoading(false);
    }
  }, [selectedSlotId, showDetailModal, showNotification]);
  useTempsReel("stock-live", ["commandes"], loadData);

  function openGrid(slotId, retrait) {
    setSelectedSlotId(slotId);
    setIsRetraitMode(retrait);
    setSelectedForAdd([]);
    setSelectedForRetrait([]);
    setShowModal(true);
    loadData();
  }

  const getTicketState = (num) => {
      if (isRetraitMode && selectedForRetrait.includes(num)) return 'selected_retrait';
      if (!isRetraitMode && selectedForAdd.includes(num)) return 'selected';
      const info = allTicketsStatus[num];
      if (!info) return 'free';
      if (info.statut !== 'disponible') return 'sold';
      // En retrait, seuls les tickets du créneau choisi sont proposés
      return isRetraitMode && info.creneau_id !== selectedSlotId ? 'sold' : 'stock';
  };

  const handleTicketClick = (num) => {
      const state = getTicketState(num);
      if (isRetraitMode) {
          // En mode retrait : seuls les tickets 'stock' (disponible) sont sélectionnables
          if (state === 'selected_retrait') { setSelectedForRetrait(prev => prev.filter(n => n !== num)); }
          else if (state === 'stock') { setSelectedForRetrait(prev => [...prev, num]); }
      } else {
          if (state === 'sold' || state === 'stock') return;
          if (state === 'selected') { setSelectedForAdd(prev => prev.filter(n => n !== num)); }
          else { setSelectedForAdd(prev => [...prev, num]); }
      }
  };

  const selectionnerTout = () => {
    if (isRetraitMode) setSelectedForRetrait(gridNumbers.filter((n) => ["stock", "selected_retrait"].includes(getTicketState(n))));
    else setSelectedForAdd(gridNumbers.filter((n) => ["free", "selected"].includes(getTicketState(n))));
  };

  async function confirmGridAdd() {
    try {
      await rpc("assigner_liste_tickets", { p_ticket_nums: selectedForAdd, p_creneau_id: selectedSlotId });
      showNotification(`${selectedForAdd.length} tickets mis en vente.`, "success");
      setShowModal(false);
      loadData();
    } catch (err) {
      showNotification(err.message, "error");
    }
  }

  async function confirmGridRetrait() {
    if (!window.confirm(`Retirer ${selectedForRetrait.length} ticket(s) de la vente ?`)) return;
    let retires = 0;
    try {
      for (const numero of selectedForRetrait) {
        await rpc("retirer_ticket_stock", { p_ticket_num: numero });
        retires++;
      }
      showNotification(`${retires} ticket(s) retirés.`, "success");
      setShowModal(false);
    } catch (err) {
      showNotification(`${retires} ticket(s) retirés, puis : ${err.message}`, "error");
      setSelectedForRetrait([]);
    }
    loadData();
  }

  async function openDetailModal(slotId) {
    setSelectedSlotId(slotId);
    setSelectedTicketInfo(null);
    setDetailTickets([]);
    setShowDetailModal(true);
    setLoadingDetails(true);
    try {
      setDetailTickets(await ticketsDuCreneau(slotId));
    } catch {
      showNotification("Les tickets n'ont pas pu être chargés.", "error");
    } finally {
      setLoadingDetails(false);
    }
  }

  async function handleAddTicket(creneauId) {
    const numero = Number(inputs[creneauId]);
    if (!Number.isInteger(numero) || numero <= 0) return showNotification("Numéro de ticket invalide.", "error");
    try {
      await rpc("assigner_ticket_stock", { p_ticket_num: numero, p_creneau_id: creneauId });
      showNotification(`Ticket #${numero} mis en vente.`, "success");
      setInputs((prev) => ({ ...prev, [creneauId]: "" }));
      loadData();
    } catch (err) {
      showNotification(err.message, "error");
    }
  }

  async function removeTicket(numero) {
    if (!window.confirm(`Retirer le ticket #${numero} de la vente ?`)) return;
    try {
      await rpc("retirer_ticket_stock", { p_ticket_num: numero });
      showNotification("Ticket retiré.", "success");
      setSelectedTicketInfo(null);
      loadData();
    } catch (err) {
      showNotification(err.message, "error");
    }
  }

  const getJourLabel = (date) => nomDuJour(joursConfig, date).toUpperCase();

  const groupedCreneaux = creneaux.reduce((acc, curr) => {
    const label = getJourLabel(curr.date);
    if (!acc[label]) acc[label] = [];
    acc[label].push(curr);
    return acc;
  }, {});

  const getStatusColor = (statut) => {
      if (statut === 'disponible') return "bg-green-100 text-green-700 border-green-200";
      if (!['annule', 'annulee'].includes(statut)) return "bg-orange-100 text-orange-700 border-orange-200";
      return "bg-slate-100 text-slate-500 border-slate-200";
  };

  const gridNumbers = [];
  if (showModal) {
      for (let i = gridRange.start; i <= Math.min(gridRange.end, gridRange.start + 2999); i++) {
          gridNumbers.push(i);
      }
  }

  return (
    <div className="space-y-8 animate-fade-in pb-20">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-4xl font-extrabold text-slate-900 dark:text-white flex items-center gap-3 tracking-tight">
            <div className="p-3 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-2xl text-white shadow-xl shadow-blue-500/30"><FiBox className="text-3xl" /></div>
            Stock & Attribution
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-2 font-medium text-lg ml-1">Attribuez physiquement les numéros de tickets aux créneaux.</p>
        </div>
      </div>

      {loading ? <div className="text-center py-12 text-slate-400 font-bold">Chargement du stock...</div> : (
        <div className="space-y-8">
          {Object.entries(groupedCreneaux).map(([jourLabel, slots]) => (
            <div key={jourLabel} className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
              <div className="bg-slate-50 dark:bg-slate-900/50 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center gap-3">
                <div className="bg-blue-100 text-blue-800 p-2 rounded-lg"><FiCalendar className="text-xl" /></div>
                <h2 className="text-xl font-bold text-slate-800 dark:text-white uppercase tracking-wide">{jourLabel}</h2>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-700">
                {slots.map((slot) => {
                  const ticketsDuSlot = ticketsDispo[slot.id] || [];
                  const count = ticketsDuSlot.length;

                  return (
                    <div key={slot.id} className="p-6 flex flex-col gap-6">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <div className="bg-slate-100 dark:bg-slate-700 p-3 rounded-xl text-center min-w-[80px]">
                            <div className="text-lg font-bold text-slate-800 dark:text-white">{heure(slot.heure_debut)}</div>
                            <div className="text-xs text-slate-500">{heure(slot.heure_fin)}</div>
                          </div>
                          <div>
                            <div className="text-sm font-medium text-slate-500">Tickets disponibles (en stock libre)</div>
                            <div className="text-2xl font-bold text-blue-600">{count} <span className="text-sm text-slate-400 font-normal">tickets</span></div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative">
                            <FiTag className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input type="number" placeholder="N°" className="pl-10 pr-8 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 w-24 md:w-32 dark:text-white font-mono font-bold" value={inputs[slot.id] || ""} onChange={(e) => setInputs({...inputs, [slot.id]: e.target.value})} onKeyDown={(e) => e.key === 'Enter' && handleAddTicket(slot.id)} />
                            <button onClick={() => handleAddTicket(slot.id)} className="absolute right-1 top-1 bottom-1 px-2 bg-blue-100 text-blue-700 rounded-lg hover:bg-blue-200 flex items-center justify-center transition-colors"><FiPlus /></button>
                          </div>
                          <div className="h-8 w-px bg-slate-200 dark:bg-slate-700 mx-2"></div>
                          <button onClick={() => openGrid(slot.id, false)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl font-bold shadow-lg shadow-blue-500/20 transition-all text-sm"><FiGrid className="text-lg" /> Sélection Grille</button>
                          <button onClick={() => openGrid(slot.id, true)} className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 rounded-xl font-bold shadow-lg shadow-red-500/20 transition-all text-sm"><FiXCircle className="text-lg" /> Retrait</button>
                          <button onClick={() => openDetailModal(slot.id)} className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-5 py-2.5 rounded-xl font-bold shadow-lg transition-all text-sm"><FiEye className="text-lg" /> Détails</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/90 backdrop-blur-sm animate-fade-in">
            <div className="bg-white dark:bg-slate-800 w-full max-w-5xl h-[90vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-200 dark:border-slate-700">
                {/* Header — couleur différente selon le mode */}
                <div className={`${isRetraitMode ? 'bg-red-600' : 'bg-blue-600'} p-5 flex flex-col sm:flex-row justify-between items-center gap-4 text-white shrink-0`}>
                    <div>
                      <h3 className="text-2xl font-black flex items-center gap-2">
                        {isRetraitMode ? <><FiXCircle /> Retrait de tickets du stock</> : <><FiGrid /> Ajout de tickets au stock</>}
                      </h3>
                      {isRetraitMode && <p className="text-red-200 text-xs mt-1 font-medium">Seuls les tickets <strong>libres (en stock)</strong> sont sélectionnables — les vendus/réservés sont bloqués.</p>}
                    </div>
                    <div className={`flex items-center gap-3 ${isRetraitMode ? 'bg-red-800/50' : 'bg-blue-800/50'} p-2 rounded-xl`}>
                        <span className="text-sm font-medium">Afficher de :</span>
                        <input type="number" value={gridRange.start} onChange={(e) => setGridRange(p => ({...p, start: parseInt(e.target.value) || 1}))} className="w-20 px-2 py-1 rounded text-slate-900 font-bold outline-none" />
                        <span className="text-sm font-medium">à</span>
                        <input type="number" value={gridRange.end} onChange={(e) => setGridRange(p => ({...p, end: parseInt(e.target.value) || 500}))} className="w-20 px-2 py-1 rounded text-slate-900 font-bold outline-none" />
                    </div>
                    <button onClick={() => { setShowModal(false); setIsRetraitMode(false); setSelectedForRetrait([]); }} className="hover:bg-white/20 p-2 rounded-full transition-colors"><FiX className="text-2xl"/></button>
                </div>

                {/* Légende */}
                <div className="px-6 py-2 bg-slate-50 dark:bg-slate-900/30 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-4 text-xs font-bold shrink-0">
                  <button onClick={selectionnerTout} className="px-3 py-1.5 rounded-lg bg-slate-800 text-white">Sélectionner toute la plage</button>
                  {isRetraitMode ? (
                    <>
                      <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-green-400 border border-green-500 inline-block"></span> En vente sur ce créneau</span>
                      <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-red-500 border border-red-600 inline-block"></span> Sélectionné pour retrait</span>
                      <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-slate-300 border border-slate-400 inline-block"></span> Réservé ou autre créneau</span>
                      <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-white border border-slate-200 inline-block"></span> N° inexistant</span>
                    </>
                  ) : (
                    <>
                      <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-white border-2 border-slate-200 inline-block"></span> Libre (sélectionnable)</span>
                      <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-blue-500 inline-block"></span> Sélectionné</span>
                      <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-orange-400 inline-block"></span> Déjà en stock</span>
                      <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-red-500 inline-block"></span> Vendu / Réservé</span>
                    </>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-6 bg-slate-50 dark:bg-slate-900/50">
                    {loading ? <div className="flex h-full items-center justify-center"><div className="animate-spin text-4xl text-blue-500"><FiGrid/></div></div> : (
                        <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12 gap-3">
                            {gridNumbers.map(num => {
                                const state = getTicketState(num);
                                let btnClass = "py-3 px-1 rounded-lg text-sm font-bold font-mono transition-all border-2 shadow-sm ";
                                if (isRetraitMode) {
                                    if (state === 'sold') btnClass += "bg-slate-200 dark:bg-slate-700 text-slate-400 border-slate-300 opacity-50 cursor-not-allowed";
                                    else if (state === 'free') btnClass += "bg-white dark:bg-slate-800 text-slate-300 border-slate-100 opacity-40 cursor-not-allowed";
                                    else if (state === 'selected_retrait') btnClass += "bg-red-500 text-white border-red-600 transform scale-110 shadow-red-500/30 ring-4 ring-red-300 z-10 cursor-pointer";
                                    else /* stock */ btnClass += "bg-green-100 text-green-800 border-green-300 hover:bg-green-500 hover:text-white hover:border-green-600 hover:shadow-md cursor-pointer";
                                } else {
                                    if (state === 'sold') btnClass += "bg-red-500 text-white border-red-600 opacity-50 cursor-not-allowed";
                                    else if (state === 'stock') btnClass += "bg-orange-400 text-white border-orange-500 opacity-60 cursor-not-allowed";
                                    else if (state === 'selected') btnClass += "bg-blue-500 text-white border-blue-600 transform scale-110 shadow-blue-500/30 ring-4 ring-blue-300 z-10";
                                    else btnClass += "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:border-blue-400 hover:text-blue-600 hover:shadow-md cursor-pointer";
                                }
                                return <button key={num} onClick={() => handleTicketClick(num)} className={btnClass}>{num}</button>
                            })}
                        </div>
                    )}
                </div>
                <div className="p-4 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 shrink-0 flex justify-between items-center">
                    {isRetraitMode ? (
                      <>
                        <p className="text-slate-500 dark:text-slate-400 text-sm"><strong className="text-red-600 text-2xl">{selectedForRetrait.length}</strong> ticket(s) à retirer</p>
                        <button onClick={confirmGridRetrait} disabled={selectedForRetrait.length === 0} className="px-8 py-4 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg transition-all text-lg flex items-center gap-2"><FiXCircle /> Confirmer le retrait</button>
                      </>
                    ) : (
                      <>
                        <p className="text-slate-500 dark:text-slate-400 text-sm"><strong className="text-blue-600 dark:text-blue-400 text-2xl">{selectedForAdd.length}</strong> tickets prêts</p>
                        <button onClick={confirmGridAdd} disabled={selectedForAdd.length === 0} className="px-8 py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg transition-all text-lg">Confirmer l'ajout au stock</button>
                      </>
                    )}
                </div>
            </div>
        </div>
      )}

      {showDetailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/90 backdrop-blur-sm animate-fade-in">
            <div className="bg-white dark:bg-slate-800 w-full max-w-5xl h-[80vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col md:flex-row border border-slate-200 dark:border-slate-700">
                <div className="w-full md:w-1/3 border-r border-slate-200 dark:border-slate-700 flex flex-col bg-slate-50 dark:bg-slate-900/50">
                    <div className="p-5 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center bg-white dark:bg-slate-800">
                        <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2"><FiLayers/> Tous les tickets</h3>
                        <span className="text-xs bg-slate-200 dark:bg-slate-700 px-3 py-1 rounded-full font-bold">{detailTickets.length} total</span>
                    </div>
                    <div className="flex-1 overflow-y-auto p-3 space-y-2">
                        {loadingDetails ? <div className="text-center py-4"><FiLayers className="animate-spin mx-auto text-slate-400 text-2xl"/></div> : 
                         detailTickets.length === 0 ? <p className="text-center text-slate-400 italic mt-4 font-medium">Aucun ticket.</p> :
                         detailTickets.map(t => (
                            <button key={t.id} onClick={() => setSelectedTicketInfo(t)} className={`w-full text-left p-4 rounded-xl border-2 transition-all flex justify-between items-center ${selectedTicketInfo?.id === t.id ? "bg-white dark:bg-slate-700 border-blue-500 shadow-md ring-2 ring-blue-500/20" : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-blue-300"}`}>
                                <span className="font-mono font-black text-xl text-slate-700 dark:text-slate-200">#{t.ticket_num}</span>
                                <span className={`text-[10px] uppercase font-bold px-2 py-1 rounded border ${getStatusColor(t.statut)}`}>{t.statut === 'disponible' ? 'Libre' : statutMetier(t) === 'annule' ? 'Annulé' : 'Réservé'}</span>
                            </button>
                        ))}
                    </div>
                </div>
                <div className="flex-1 flex flex-col relative bg-white dark:bg-slate-800">
                    <button onClick={() => setShowDetailModal(false)} className="absolute top-4 right-4 p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"><FiX className="text-2xl"/></button>
                    <div className="p-8 flex-1 flex flex-col justify-center items-center">
                        {selectedTicketInfo ? (
                            selectedTicketInfo.statut === 'disponible' ? (
                                <div className="text-center space-y-4">
                                    <div className="w-24 h-24 bg-green-50 text-green-500 rounded-full flex items-center justify-center mx-auto text-5xl mb-4 border-4 border-green-100"><FiCheck /></div>
                                    <h2 className="text-3xl font-black text-slate-800 dark:text-white">Ticket #{selectedTicketInfo.ticket_num}</h2>
                                    <p className="text-slate-500 font-medium">Ce ticket est actuellement en stock et disponible à la vente.</p>
                                    <button onClick={() => removeTicket(selectedTicketInfo.ticket_num)} className="mt-8 px-6 py-3 bg-white text-red-600 border-2 border-red-200 rounded-xl hover:bg-red-50 hover:border-red-300 transition-colors font-bold flex items-center gap-2 mx-auto"><FiXCircle /> Retirer ce ticket du stock</button>
                                </div>
                            ) : (
                                <div className="w-full max-w-md space-y-6 animate-fade-in">
                                    <div className="text-center border-b border-slate-100 dark:border-slate-700 pb-6">
                                        <span className="bg-orange-100 text-orange-800 border border-orange-200 px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider mb-4 inline-block">Vendu / Attribué</span>
                                        <h2 className="text-5xl font-black text-slate-900 dark:text-white mb-2">#{selectedTicketInfo.ticket_num}</h2>
                                    </div>
                                    <div className="space-y-4">
                                        <div className="flex items-center gap-4 p-5 bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-700 rounded-2xl">
                                            <div className="bg-white dark:bg-slate-800 p-4 rounded-full text-blue-600 shadow-sm border border-slate-100 dark:border-slate-700"><FiUser className="text-2xl"/></div>
                                            <div><p className="text-xs text-slate-400 uppercase font-bold tracking-wider">Client Propriétaire</p><p className="font-bold text-xl text-slate-800 dark:text-white">{selectedTicketInfo.contact_last_name} {selectedTicketInfo.contact_first_name}</p></div>
                                        </div>
                                    </div>
                                </div>
                            )
                        ) : (
                            <div className="text-center text-slate-400"><FiInfo className="text-6xl mx-auto mb-4 opacity-20" /><p className="font-medium text-lg">Sélectionnez un ticket pour voir ses détails.</p></div>
                        )}
                    </div>
                </div>
            </div>
        </div>
      )}
    </div>
  );
}

// =========================================================
// COMPOSANT PRINCIPAL : TABS ET WRAPPER
// =========================================================
export default function CreneauxStock({ userRole }) {
  const [activeTab, setActiveTab] = useState('creneaux');

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-8 space-y-8">
      <div className="flex gap-4 border-b-2 border-slate-200 dark:border-slate-700 print:hidden overflow-x-auto no-scrollbar">
          <button onClick={() => setActiveTab('creneaux')} className={`py-4 px-6 font-black text-sm sm:text-base flex items-center gap-2 border-b-4 transition-colors whitespace-nowrap ${activeTab === 'creneaux' ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'}`}>
              <FiClock className="text-xl" /> Horaires & Capacités
          </button>
          <button onClick={() => setActiveTab('stock')} className={`py-4 px-6 font-black text-sm sm:text-base flex items-center gap-2 border-b-4 transition-colors whitespace-nowrap ${activeTab === 'stock' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'}`}>
              <FiBox className="text-xl" /> Attribution du Stock (Tickets)
          </button>
      </div>
      {activeTab === 'creneaux' ? <CreneauxManager userRole={userRole} /> : <StockManager />}
    </div>
  );
}