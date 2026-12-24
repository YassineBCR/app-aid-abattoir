import { useCallback, useEffect, useState } from "react";
import { FiCamera, FiCheck, FiPhone, FiRotateCcw, FiSearch, FiX } from "react-icons/fi";
import { Scanner } from "@yudiel/react-qr-scanner";
import { useNotification } from "../contexts/NotificationContext";
import { dateDuJour, euros, lireQrCode, nomDuCreneau, statutMetier } from "../lib/outils";
import { exiger, rpc, supabase, toutCharger } from "../lib/supabase";

const ETAPES = [
  { cle: "arrive", nom: "Arrivé", action: "Client arrivé" },
  { cle: "sacrifie", nom: "Sacrifié", action: "Agneau sacrifié" },
  { cle: "pret", nom: "Prêt", action: "Prêt à retirer" },
  { cle: "remis", nom: "Remis", action: "Remis au client" },
];
const rang = (etape) => ETAPES.findIndex((e) => e.cle === etape);

export default function JourJ({ changeTab }) {
  const { showNotification } = useNotification();
  const [jours, setJours] = useState([]);
  const [creneaux, setCreneaux] = useState([]);
  const [creneauId, setCreneauId] = useState("");
  const [dossiers, setDossiers] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("");
  const [scanner, setScanner] = useState(false);
  const [enCours, setEnCours] = useState(null);

  useEffect(() => {
    Promise.all([
      exiger(supabase.from("jours_fete").select("*").order("numero")),
      exiger(supabase.from("creneaux_horaires").select("*").order("date").order("heure_debut")),
    ]).then(([listeJours, listeCreneaux]) => {
      setJours(listeJours);
      setCreneaux(listeCreneaux);
      // Le créneau en cours, sinon le prochain
      const maintenant = `${dateDuJour()}T${new Date().toTimeString().slice(0, 8)}`;
      const actuel = listeCreneaux.find((c) => `${c.date}T${c.heure_fin}` > maintenant) ?? listeCreneaux[0];
      if (actuel) setCreneauId(actuel.id);
      else setChargement(false);
    }).catch(() => showNotification("Les créneaux n'ont pas pu être chargés.", "error"));
  }, [showNotification]);

  const charger = useCallback(async () => {
    if (!creneauId) return;
    try {
      setDossiers(await toutCharger(() => supabase.from("commandes").select("*").eq("creneau_id", creneauId)
        .in("statut", ["en_attente", "en_attente_caisse", "acompte_paye", "paye_integralement", "validee", "bouclee"]).order("ticket_num").order("id")));
    } catch {
      showNotification("La liste n'a pas pu être chargée.", "error");
    } finally {
      setChargement(false);
    }
  }, [creneauId, showNotification]);

  useEffect(() => {
    charger();
    let attente;
    const canal = supabase.channel("jour-j")
      .on("postgres_changes", { event: "*", schema: "public", table: "commandes" }, () => {
        clearTimeout(attente);
        attente = setTimeout(charger, 1000);
      })
      .subscribe();
    return () => {
      clearTimeout(attente);
      supabase.removeChannel(canal);
    };
  }, [charger]);

  // Un ticket d'un autre créneau bascule la liste sur le bon créneau
  const trouver = async ({ id, ticket }) => {
    setScanner(false);
    try {
      const base = supabase.from("commandes").select("ticket_num, creneau_id, statut").not("statut", "in", "(disponible,brouillon,annule,annulee)");
      const [cmd] = await exiger(id ? base.eq("id", id) : base.eq("ticket_num", ticket));
      if (!cmd) return showNotification("Aucune réservation active pour ce ticket.", "error");
      if (cmd.creneau_id !== creneauId) {
        const creneau = creneaux.find((c) => c.id === cmd.creneau_id);
        showNotification(`Le ticket #${cmd.ticket_num} est prévu ${nomDuCreneau(jours, creneau)}.`, "info");
        if (creneau) setCreneauId(creneau.id);
      }
      setFiltre("");
      setRecherche(String(cmd.ticket_num));
    } catch {
      showNotification("La recherche a échoué. Réessayez.", "error");
    }
  };

  const passerA = async (cmd, etape) => {
    setEnCours(cmd.id);
    try {
      await rpc("changer_etape", { p_commande_id: cmd.id, p_etape: etape });
      setDossiers((liste) => liste.map((d) => (d.id === cmd.id ? { ...d, etape } : d)));
    } catch (erreur) {
      showNotification(`Ticket #${cmd.ticket_num} : ${erreur.message}`, "error");
    } finally {
      setEnCours(null);
    }
  };

  const texte = recherche.trim().toLowerCase();
  const visibles = dossiers.filter((d) => {
    if (filtre && (d.etape ?? "attendu") !== filtre) return false;
    if (!texte) return true;
    if (/^\d{1,5}$/.test(texte)) return String(d.ticket_num) === texte;
    return `${d.contact_last_name} ${d.contact_first_name} ${d.sacrifice_name} ${d.contact_phone} ${d.numero_boucle}`.toLowerCase().includes(texte);
  });
  const compteurs = [{ cle: "attendu", nom: "Attendus" }, ...ETAPES].map((e) => ({ ...e, nombre: dossiers.filter((d) => (d.etape ?? "attendu") === e.cle).length }));

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-20">
      <h1 className="text-3xl font-black text-slate-800 dark:text-white">Jour J</h1>

      <div className="flex flex-col sm:flex-row gap-3">
        <select aria-label="Créneau" value={creneauId} onChange={(e) => { setCreneauId(e.target.value); setChargement(true); }} className="p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white font-bold">
          {creneaux.length === 0 && <option value="">Aucun créneau</option>}
          {creneaux.map((c) => <option key={c.id} value={c.id}>{nomDuCreneau(jours, c)}</option>)}
        </select>
        <form className="relative flex-1" onSubmit={(e) => { e.preventDefault(); if (/^\d{1,6}$/.test(texte)) trouver({ ticket: Number(texte) }); }}>
          <FiSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" aria-label="Chercher" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="N° de ticket, nom, téléphone, boucle" className="w-full p-4 pl-11 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white font-bold" />
        </form>
        <button onClick={() => setScanner(true)} className="flex items-center justify-center gap-2 px-6 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"><FiCamera /> Scanner</button>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {compteurs.map((c) => (
          <button key={c.cle} aria-pressed={filtre === c.cle} onClick={() => setFiltre(filtre === c.cle ? "" : c.cle)} className={`p-3 rounded-2xl border-2 text-center ${filtre === c.cle ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-900/30" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"}`}>
            <span className="block text-2xl font-black text-slate-800 dark:text-white">{c.nombre}</span>
            <span className="text-xs font-bold text-slate-500">{c.nom}</span>
          </button>
        ))}
      </div>

      {chargement ? <p role="status" className="py-16 text-center text-slate-500">Chargement…</p>
        : visibles.length === 0 ? <p className="py-16 text-center text-slate-500">Aucun dossier à afficher.</p> : (
          <ul className="space-y-3">
            {visibles.map((d) => {
              const actuel = rang(d.etape);
              const suivante = ETAPES[actuel + 1];
              const reste = d.montant_total_cents - d.montant_paye_cents;
              const boucle = statutMetier(d) === "bouclee";
              return (
                <li key={d.id} className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-col md:flex-row md:items-center gap-4">
                  <span className="text-3xl font-black text-emerald-700 dark:text-emerald-400 md:w-24">#{d.ticket_num}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-800 dark:text-white">{d.sacrifice_name}</p>
                    <p className="text-sm text-slate-500">
                      {d.contact_last_name} {d.contact_first_name}, catégorie {d.categorie ?? "non choisie"}{d.numero_boucle && `, boucle ${d.numero_boucle}`}
                    </p>
                    {d.contact_phone && <a href={`tel:${d.contact_phone}`} className="inline-flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400"><FiPhone /> {d.contact_phone}</a>}
                    <div className="mt-1 flex flex-wrap gap-2 text-xs font-bold">
                      {reste > 0 && <button onClick={() => changeTab("prise_en_charge", { id: d.id })} className="px-2 py-1 rounded-lg bg-red-100 text-red-700 underline">Reste {euros(reste)} : encaisser</button>}
                      {!boucle && <span className="px-2 py-1 rounded-lg bg-orange-100 text-orange-700">Pas encore bouclé</span>}
                      {d.etape && <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800">{ETAPES[actuel].nom}</span>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {d.etape && (
                      <button aria-label={`Revenir en arrière pour le ticket ${d.ticket_num}`} disabled={enCours === d.id} onClick={() => passerA(d, ETAPES[actuel - 1]?.cle ?? null)} className="px-4 py-4 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-50"><FiRotateCcw /></button>
                    )}
                    {suivante
                      ? <button disabled={enCours === d.id} onClick={() => passerA(d, suivante.cle)} className="flex-1 md:w-48 px-5 py-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50">{suivante.action}</button>
                      : <span className="flex items-center gap-2 md:w-48 px-5 py-4 font-bold text-emerald-700 dark:text-emerald-400"><FiCheck /> Terminé</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

      {scanner && (
        <div role="dialog" aria-label="Scanner un billet" className="fixed inset-0 z-50 bg-slate-900/95 flex flex-col items-center justify-center p-6 gap-4">
          <div className="w-full max-w-sm rounded-3xl overflow-hidden">
            <Scanner onScan={(resultat) => { const billet = lireQrCode(resultat); if (billet) trouver(billet); }} onError={() => showNotification("La caméra n'est pas accessible. Autorisez-la dans le navigateur.", "error")} />
          </div>
          <button onClick={() => setScanner(false)} className="flex items-center gap-2 px-6 py-4 rounded-2xl bg-white font-bold text-slate-800"><FiX /> Fermer</button>
        </div>
      )}
    </div>
  );
}
