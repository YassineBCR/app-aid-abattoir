import { useState, useEffect } from "react";
import { exiger, supabase, toutCharger } from "../lib/supabase";
import { appelerApi } from "../lib/api";
import { nomDuCreneau, statutMetier } from "../lib/outils";
import { useNotification } from "../contexts/NotificationContext";
import { 
  FiMessageSquare, FiSend, FiUsers, FiFilter, FiAlertCircle, FiLoader, 
  FiCheckCircle, FiList, FiMail, FiCheckSquare, FiSquare, FiTag
} from "react-icons/fi";
import { logAction } from "../lib/journal";

export default function AdminSMS() {
  const { showNotification } = useNotification();
  
  const [commandes, setCommandes] = useState([]);
  const [creneaux, setCreneaux] = useState([]);
  const [joursConfig, setJoursConfig] = useState([]);
  const [loadingData, setLoadingData] = useState(true);

  // Filtres de ciblage
  const [filterStatut, setFilterStatut] = useState("tous");
  const [filterCreneau, setFilterCreneau] = useState("tous");

  // Options d'envoi (Canaux)
  const [sendSms, setSendSms] = useState(true);
  const [sendEmail, setSendEmail] = useState(false);
  
  // Contenu du message
  const [emailSubject, setEmailSubject] = useState("");
  const [message, setMessage] = useState("");
  
  // État de l'envoi
  const [sending, setSending] = useState(false);
  const [sendProgress, setSendProgress] = useState(0);

  const [unParClient, setUnParClient] = useState(true);
  const [echecs, setEchecs] = useState([]);

  useEffect(() => {
    Promise.all([
      exiger(supabase.from("jours_fete").select("*")),
      exiger(supabase.from("creneaux_horaires").select("*").order("date").order("heure_debut")),
      toutCharger(() => supabase.from("commandes").select("id, ticket_num, statut, creneau_id, contact_last_name, contact_first_name, contact_phone, contact_email")
        .not("statut", "in", "(disponible,brouillon,annule,annulee)").is("expire_le", null).order("ticket_num").order("id")),
    ]).then(([jours, slots, dossiers]) => {
      setJoursConfig(jours);
      setCreneaux(slots);
      setCommandes(dossiers);
    }).catch(() => showNotification("Les destinataires n'ont pas pu être chargés.", "error"))
      .finally(() => setLoadingData(false));
  }, [showNotification]);

  // Chaque envoi : un dossier et un canal. Un client qui a trois tickets ne reçoit qu'un message.
  const envois = [];
  const dejaVus = new Set();
  for (const cmd of commandes) {
    if (filterStatut !== "tous" && statutMetier(cmd) !== filterStatut) continue;
    if (filterCreneau !== "tous" && cmd.creneau_id !== filterCreneau) continue;
    for (const [canal, actif, adresse] of [["sms", sendSms, cmd.contact_phone?.replace(/[\s.-]/g, "").replace(/^(\+|00)33/, "0")], ["email", sendEmail, cmd.contact_email?.trim().toLowerCase()]]) {
      if (!actif || !adresse) continue;
      if (unParClient && dejaVus.has(adresse)) continue;
      dejaVus.add(adresse);
      envois.push({ cmd, canal });
    }
  }
  const filteredDestinataires = [...new Set(envois.map((e) => e.cmd))];

  const envoyer = async (liste) => {
    if (!message.trim()) return showNotification("Écrivez un message.", "error");
    if (liste.some((e) => e.canal === "email") && !emailSubject.trim()) return showNotification("Écrivez l'objet de l'email.", "error");
    const nbSms = liste.filter((e) => e.canal === "sms").length;
    if (!window.confirm(`Envoyer ${nbSms} SMS et ${liste.length - nbSms} emails ? Gardez cette page ouverte jusqu'à la fin.`)) return;

    setSending(true);
    setSendProgress(0);
    setEchecs([]);
    const file = [...liste];
    const rates = [];
    let faits = 0;
    // Trois envois à la fois : assez rapide, sans dépasser les limites des opérateurs
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let envoi = file.shift(); envoi; envoi = file.shift()) {
        const corps = { commandeId: envoi.cmd.id, message, type: "campagne" };
        try {
          if (envoi.canal === "sms") await appelerApi("send-sms", corps);
          else await appelerApi("send-custom-email", { ...corps, subject: emailSubject });
        } catch (erreur) {
          rates.push({ ...envoi, raison: erreur.message });
        }
        setSendProgress(Math.round((++faits / liste.length) * 100));
      }
    }));
    logAction("CONTACT", "MARKETING", { action: "Message groupé", total: liste.length, reussis: liste.length - rates.length, echecs: rates.length });
    setEchecs(rates);
    setSending(false);
    if (rates.length === 0) {
      setMessage("");
      setEmailSubject("");
    }
    showNotification(`${liste.length - rates.length} messages envoyés, ${rates.length} échecs.`, rates.length ? "error" : "success");
  };

  const renderBadgeStatut = (cmd) => {
    const [texte, style] = {
      paye: ["Payé", "bg-blue-100 text-blue-700"], reserve: ["Acompte", "bg-orange-100 text-orange-700"], bouclee: ["Bouclé", "bg-emerald-100 text-emerald-700"],
    }[statutMetier(cmd)] ?? ["Attente", "bg-slate-100 text-slate-600"];
    return <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${style}`}>{texte}</span>;
  };

  if (loadingData) return <div className="p-20 text-center animate-pulse text-purple-500 font-bold">Chargement des destinataires...</div>;

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-20 animate-fade-in">
      <div className="flex items-center gap-4">
        <div className="p-3 bg-purple-600 rounded-xl text-white shadow-lg shadow-purple-500/30"><FiMessageSquare className="text-2xl" /></div>
        <div>
          <h2 className="text-3xl font-extrabold text-slate-800 dark:text-white tracking-tight">Messages groupés</h2>
          <p className="text-slate-500 text-sm mt-1 font-medium">Un SMS ou un email à tous les clients choisis.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          <div className="lg:col-span-1 space-y-6">
              <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-xl border border-slate-100 dark:border-slate-700">
                  <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2 mb-6 uppercase tracking-wider text-sm"><FiFilter className="text-purple-500" /> Ciblage</h3>
                  <div className="space-y-5">
                      <select value={filterStatut} onChange={(e) => setFilterStatut(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white p-3 rounded-xl font-medium outline-none focus:border-purple-500">
                          <option value="tous">Tous les statuts</option>
                          <option value="reserve">Réservés (Acompte payé)</option>
                          <option value="paye">Totalement Payés</option>
                          <option value="bouclee">Bouclés (Prêts)</option>
                          <option value="attente">En attente (Impayés)</option>
                      </select>
                      <select value={filterCreneau} onChange={(e) => setFilterCreneau(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white p-3 rounded-xl font-medium outline-none focus:border-purple-500">
                          <option value="tous">Tous les créneaux</option>
                          {creneaux.map(c => (
                              <option key={c.id} value={c.id}>{nomDuCreneau(joursConfig, c)}</option>
                          ))}
                      </select>
                  </div>
              </div>

              <div className="bg-purple-600 rounded-3xl p-6 shadow-xl text-white relative overflow-hidden">
                  <div className="absolute right-0 top-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -mr-10 -mt-10"></div>
                  <div className="relative z-10 flex flex-col items-center text-center">
                      <FiTag className="text-4xl text-purple-200 mb-3" />
                      <p className="text-sm font-bold text-purple-200 uppercase">Tickets ciblés</p>
                      <h3 className="text-6xl font-black mt-2">{filteredDestinataires.length}</h3>
                  </div>
              </div>

              <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-xl border border-slate-100 dark:border-slate-700 flex flex-col max-h-[30rem]">
                  <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2 mb-4 uppercase tracking-wider text-sm shrink-0"><FiList className="text-purple-500" /> Liste des tickets</h3>
                  <div className="overflow-y-auto space-y-2 pr-2 custom-scrollbar flex-1">
                      {filteredDestinataires.length === 0 ? (
                          <p className="text-sm text-slate-400 italic text-center py-6">Aucun destinataire.</p>
                      ) : (
                          filteredDestinataires.map(t => (
                              <div key={t.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-700">
                                  <div className="flex justify-between items-start">
                                      <p className="text-sm font-bold text-slate-800 dark:text-white truncate">
                                          <span className="text-purple-600 mr-2">#{t.ticket_num}</span> 
                                          {t.contact_last_name}
                                      </p>
                                      {renderBadgeStatut(t)}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1">
                                      {sendSms && t.contact_phone && <span className="text-[9px] text-emerald-600 font-bold flex items-center gap-1"><FiMessageSquare/> {t.contact_phone}</span>}
                                      {sendEmail && t.contact_email && <span className="text-[9px] text-blue-600 font-bold flex items-center gap-1"><FiMail/> Email OK</span>}
                                  </div>
                              </div>
                          ))
                      )}
                  </div>
              </div>
          </div>

          <div className="lg:col-span-2">
              <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 md:p-8 shadow-xl border border-slate-100 dark:border-slate-700 h-full flex flex-col">
                  <div className="flex gap-4 mb-8">
                      <button onClick={() => setSendSms(!sendSms)} className={`flex-1 flex items-center justify-center gap-3 py-3 rounded-xl font-bold border-2 transition-all ${sendSms ? 'bg-emerald-50 border-emerald-500 text-emerald-700 dark:bg-emerald-900/30' : 'bg-slate-50 border-slate-200 text-slate-400'}`}>
                          {sendSms ? <FiCheckSquare/> : <FiSquare/>} SMS
                      </button>
                      <button onClick={() => setSendEmail(!sendEmail)} className={`flex-1 flex items-center justify-center gap-3 py-3 rounded-xl font-bold border-2 transition-all ${sendEmail ? 'bg-blue-50 border-blue-500 text-blue-700 dark:bg-blue-900/30' : 'bg-slate-50 border-slate-200 text-slate-400'}`}>
                          {sendEmail ? <FiCheckSquare/> : <FiSquare/>} Email
                      </button>
                  </div>

                  {sendEmail && (
                      <div className="mb-6">
                          <label className="block text-xs font-bold text-slate-500 mb-2 uppercase tracking-widest">Objet de l'email</label>
                          <input type="text" value={emailSubject} onChange={e => setEmailSubject(e.target.value)} placeholder="Sujet..." className="w-full bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-4 rounded-xl font-medium outline-none focus:border-blue-500 dark:text-white" />
                      </div>
                  )}

                  <div className="flex justify-between mb-2">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Votre Message</label>
                      {sendSms && <span className="text-xs font-bold text-slate-400">{message.length}/160</span>}
                  </div>
                  <textarea value={message} onChange={e => setMessage(e.target.value)} rows="10" placeholder="Rédigez votre message ici..." className="flex-1 w-full bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 p-5 rounded-2xl font-medium outline-none focus:border-purple-500 dark:text-white resize-none"></textarea>

                  <label className="flex items-center gap-2 mb-4 text-sm font-medium text-slate-600 dark:text-slate-300">
                    <input type="checkbox" checked={unParClient} onChange={(e) => setUnParClient(e.target.checked)} /> Un seul message par client, même s'il a plusieurs tickets
                  </label>
                  <p className="mb-4 text-xs text-slate-500">N'envoyez de publicité qu'aux clients qui l'ont acceptée. Les SMS de campagne portent la mention STOP.</p>
                  {echecs.length > 0 && (
                    <div className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                      <p className="font-bold">{echecs.length} message(s) non envoyé(s)</p>
                      <ul className="mt-1 max-h-32 overflow-y-auto">{echecs.map((e) => <li key={`${e.cmd.id}-${e.canal}`}>#{e.cmd.ticket_num} ({e.canal}) : {e.raison}</li>)}</ul>
                      <button onClick={() => envoyer(echecs)} disabled={sending} className="mt-2 font-bold underline">Réessayer seulement ceux-là</button>
                    </div>
                  )}
                  {sending && (
                      <div className="mt-6 space-y-2">
                          <div className="flex justify-between text-xs font-bold text-purple-600"><span>Progression...</span><span>{sendProgress}%</span></div>
                          <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden"><div className="h-full bg-purple-500 transition-all" style={{ width: `${sendProgress}%` }}></div></div>
                      </div>
                  )}

                  <button onClick={() => envoyer(envois)} disabled={sending || envois.length === 0 || !message.trim()} className="mt-6 w-full py-5 bg-purple-600 hover:bg-purple-700 text-white font-black text-lg rounded-2xl shadow-xl flex justify-center items-center gap-3 transition-all transform hover:-translate-y-1 active:scale-95 disabled:opacity-50">
                      {sending ? <FiLoader className="animate-spin" /> : <FiSend />} Envoyer {envois.length} message(s)
                  </button>
              </div>
          </div>

      </div>
    </div>
  );
}