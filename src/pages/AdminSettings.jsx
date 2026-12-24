import { useCallback, useEffect, useState } from "react";
import { FiAlertTriangle, FiDownload, FiPlus, FiSave, FiSearch, FiSettings, FiTag, FiTrash2, FiUser } from "react-icons/fi";
import { useNotification } from "../contexts/NotificationContext";
import { useSession } from "../contexts/SessionContext";
import { logAction } from "../lib/journal";
import { dateDuJour, enCentimes, euros, filtreRecherche, montant, telecharger } from "../lib/outils";
import { exiger, rpc, supabase, toutCharger } from "../lib/supabase";

const ROLES = { client: "Client", vendeur: "Vendeur", admin_site: "Admin du site", admin_global: "Admin global" };
const CHAMP = "mt-1 w-full p-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-white font-medium";
const BOUTON = "inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50";

const TEXTES = [
  ["titre_evenement", "Nom de l'événement", "Affiché sur l'accueil et imprimé sur les tickets"],
  ["adresse", "Adresse"],
  ["telephone", "Téléphone"],
  ["email_contact", "Email de contact"],
  ["horaires", "Horaires"],
];
const NOMBRES = [
  ["duree_panier_minutes", "Durée du panier (minutes)", 5, 120],
  ["max_places_client", "Agneaux par client, au maximum", 1, 100],
  ["annees_experience", "Années d'expérience", 0, 100],
];
const LONGS = [["mentions_legales", "Mentions légales"], ["conditions_vente", "Conditions de vente"], ["confidentialite", "Confidentialité"]];

function Section({ titre, Icone, children }) {
  return (
    <section className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 space-y-5">
      <h2 className="text-lg font-black text-slate-800 dark:text-white flex items-center gap-2"><Icone className="text-indigo-500" /> {titre}</h2>
      {children}
    </section>
  );
}

const Champ = ({ libelle, aide, children }) => (
  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300">
    {libelle}
    {children}
    {aide && <span className="block mt-1 text-xs font-normal text-slate-500">{aide}</span>}
  </label>
);

/** Date ISO vers la valeur d'un champ datetime-local, en heure locale. */
const pourChampDate = (iso) => (iso ? new Date(iso).toLocaleString("sv-SE").slice(0, 16).replace(" ", "T") : "");

function Reglages() {
  const { showNotification } = useNotification();
  const { parametres, rechargerParametres } = useSession();
  const [formulaire, setFormulaire] = useState(() => ({ ...parametres, date_ouverture: pourChampDate(parametres.date_ouverture) }));
  const [enCours, setEnCours] = useState(false);
  const changer = (champ, valeur) => setFormulaire((f) => ({ ...f, [champ]: valeur }));

  const enregistrer = async (e) => {
    e.preventDefault();
    const { modifie_le: _LE, modifie_par: _PAR, id: _ID, ...valeurs } = formulaire;
    if (valeurs.ventes_ouvertes && !parametres.ventes_ouvertes
      && !window.confirm("Ouvrir les réservations en ligne à tous les clients ?")) return;
    for (const [champ] of NOMBRES) valeurs[champ] = Number(valeurs[champ]);
    valeurs.date_ouverture = valeurs.date_ouverture ? new Date(valeurs.date_ouverture).toISOString() : null;
    valeurs.date_choix_agneau ||= null;
    setEnCours(true);
    try {
      await exiger(supabase.from("parametres").update(valeurs).eq("id", 1).select("id").single());
      logAction("MODIFICATION", "PARAMETRES", { ventes_ouvertes: valeurs.ventes_ouvertes, date_ouverture: valeurs.date_ouverture });
      await rechargerParametres();
      showNotification("Réglages enregistrés.", "success");
    } catch (erreur) {
      showNotification(erreur.message, "error");
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Section titre="Réglages de la saison" Icone={FiSettings}>
      <form onSubmit={enregistrer} className="space-y-5">
        <label className={`flex items-center gap-3 p-4 rounded-2xl border-2 font-bold ${formulaire.ventes_ouvertes ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
          <input type="checkbox" className="w-5 h-5" checked={formulaire.ventes_ouvertes} onChange={(e) => changer("ventes_ouvertes", e.target.checked)} />
          Réservations en ligne {formulaire.ventes_ouvertes ? "ouvertes" : "fermées"}
        </label>
        <div className="grid md:grid-cols-2 gap-4">
          <Champ libelle="Date d'ouverture annoncée" aide="Sert au compte à rebours. L'ouverture se fait avec la case ci-dessus.">
            <input type="datetime-local" className={CHAMP} value={formulaire.date_ouverture} onChange={(e) => changer("date_ouverture", e.target.value)} />
          </Champ>
          <Champ libelle="Choix de l'agneau à partir du" aide="Repris dans le SMS de confirmation.">
            <input type="date" className={CHAMP} value={formulaire.date_choix_agneau ?? ""} onChange={(e) => changer("date_choix_agneau", e.target.value)} />
          </Champ>
          {TEXTES.map(([champ, libelle, aide]) => (
            <Champ key={champ} libelle={libelle} aide={aide}>
              <input required className={CHAMP} value={formulaire[champ]} onChange={(e) => changer(champ, e.target.value)} />
            </Champ>
          ))}
          {NOMBRES.map(([champ, libelle, min, max]) => (
            <Champ key={champ} libelle={libelle}>
              <input required type="number" min={min} max={max} className={CHAMP} value={formulaire[champ]} onChange={(e) => changer(champ, e.target.value)} />
            </Champ>
          ))}
        </div>
        <label className="flex items-center gap-3 font-bold text-slate-700 dark:text-slate-300">
          <input type="checkbox" className="w-5 h-5" checked={formulaire.rappels_actifs} onChange={(e) => changer("rappels_actifs", e.target.checked)} />
          Envoyer un SMS de rappel la veille du créneau
        </label>
        {LONGS.map(([champ, libelle]) => (
          <Champ key={champ} libelle={libelle} aide="Texte publié tel quel sur le site.">
            <textarea rows={5} className={CHAMP} value={formulaire[champ]} onChange={(e) => changer(champ, e.target.value)} />
          </Champ>
        ))}
        <button type="submit" disabled={enCours} className={BOUTON}><FiSave /> {enCours ? "Enregistrement…" : "Enregistrer les réglages"}</button>
      </form>
    </Section>
  );
}

function Tarifs() {
  const { showNotification } = useNotification();
  const [tarifs, setTarifs] = useState([]);

  const charger = useCallback(() => exiger(supabase.from("tarifs").select("*").order("prix_cents"))
    .then((liste) => setTarifs(liste.map((t) => ({ ...t, prix: montant(t.prix_cents), acompte: montant(t.acompte_cents) }))))
    .catch(() => showNotification("Les tarifs n'ont pas pu être chargés.", "error")), [showNotification]);
  useEffect(() => { charger(); }, [charger]);

  const changer = (index, champ, valeur) => setTarifs((liste) => liste.map((t, i) => (i === index ? { ...t, [champ]: valeur } : t)));

  const enregistrer = async (t) => {
    const ligne = { categorie: t.categorie.trim().toUpperCase(), nom: t.nom.trim(), prix_cents: enCentimes(t.prix), acompte_cents: enCentimes(t.acompte) };
    if (!ligne.categorie || !ligne.nom) return showNotification("La catégorie et le nom sont obligatoires.", "error");
    if (!ligne.prix_cents || !ligne.acompte_cents || ligne.acompte_cents > ligne.prix_cents) return showNotification("L'acompte doit être compris entre 0 et le prix.", "error");
    try {
      const requete = t.nouveau ? supabase.from("tarifs").insert(ligne) : supabase.from("tarifs").update(ligne).eq("categorie", t.categorie);
      await exiger(requete.select().single());
      logAction("MODIFICATION", "TARIF", ligne);
      showNotification(`Tarif ${ligne.categorie} enregistré. Les réservations déjà faites gardent leur prix.`, "success");
      charger();
    } catch (erreur) {
      showNotification(erreur.code === "23505" ? "Cette catégorie existe déjà." : erreur.message, "error");
    }
  };

  const supprimer = async (t) => {
    if (t.nouveau) return setTarifs((liste) => liste.filter((autre) => autre !== t));
    if (!window.confirm(`Supprimer la catégorie ${t.categorie} ?`)) return;
    try {
      await exiger(supabase.from("tarifs").delete().eq("categorie", t.categorie));
      logAction("SUPPRESSION", "TARIF", { categorie: t.categorie });
      charger();
    } catch (erreur) {
      showNotification(erreur.message, "error");
    }
  };

  return (
    <Section titre="Tarifs" Icone={FiTag}>
      {tarifs.map((t, i) => (
        <form key={t.nouveau ? `nouveau-${i}` : t.categorie} onSubmit={(e) => { e.preventDefault(); enregistrer(t); }} className="grid grid-cols-2 md:grid-cols-[6rem_1fr_8rem_8rem_auto] gap-3 items-end">
          <Champ libelle="Catégorie"><input required maxLength={5} disabled={!t.nouveau} className={`${CHAMP} disabled:opacity-60`} value={t.categorie} onChange={(e) => changer(i, "categorie", e.target.value)} /></Champ>
          <Champ libelle="Nom"><input required className={CHAMP} value={t.nom} onChange={(e) => changer(i, "nom", e.target.value)} /></Champ>
          <Champ libelle="Prix (€)"><input required inputMode="decimal" className={CHAMP} value={t.prix} onChange={(e) => changer(i, "prix", e.target.value)} /></Champ>
          <Champ libelle="Acompte (€)"><input required inputMode="decimal" className={CHAMP} value={t.acompte} onChange={(e) => changer(i, "acompte", e.target.value)} /></Champ>
          <div className="flex gap-2">
            <button type="submit" aria-label={`Enregistrer le tarif ${t.categorie}`} className={BOUTON}><FiSave /></button>
            <button type="button" aria-label={`Supprimer le tarif ${t.categorie}`} onClick={() => supprimer(t)} className="px-4 rounded-xl text-red-600 bg-red-50 hover:bg-red-100"><FiTrash2 /></button>
          </div>
        </form>
      ))}
      <button onClick={() => setTarifs((liste) => [...liste, { nouveau: true, categorie: "", nom: "", prix: "", acompte: "100.00" }])} className="flex items-center gap-2 font-bold text-indigo-600"><FiPlus /> Ajouter une catégorie</button>
    </Section>
  );
}

/** Paiements Stripe reçus sans place à attribuer : à rembourser ou à réattribuer à la main. */
function PaiementsAVerifier() {
  const [paiements, setPaiements] = useState([]);
  useEffect(() => {
    exiger(supabase.from("paiements_stripe").select("*").eq("statut", "a_verifier").order("paye_le", { ascending: false })).then(setPaiements).catch(() => {});
  }, []);
  if (paiements.length === 0) return null;
  return (
    <Section titre="Paiements en ligne à vérifier" Icone={FiAlertTriangle}>
      <p className="text-sm text-slate-500">Ces clients ont payé, mais leur place n'était plus disponible. Remboursez-les depuis Stripe, ou enregistrez une nouvelle réservation.</p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-700 text-sm">
        {paiements.map((p) => (
          <li key={p.session_id} className="py-3 flex flex-wrap justify-between gap-2">
            <span className="font-bold">{euros(p.montant_cents)} le {new Date(p.paye_le).toLocaleString("fr-FR")}</span>
            <code className="text-xs break-all">{p.payment_intent}</code>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Utilisateurs() {
  const { showNotification } = useNotification();
  const { utilisateur } = useSession();
  const [recherche, setRecherche] = useState("");
  const [comptes, setComptes] = useState([]);

  const charger = useCallback(async () => {
    let requete = supabase.from("profiles").select("*");
    // Sans recherche, on montre l'équipe : ce sont les comptes que l'on vient gérer
    if (recherche.trim()) requete = requete.or(filtreRecherche(recherche, ["email"]));
    else requete = requete.neq("role", "client");
    try {
      setComptes(await exiger(requete.order("email").limit(50)));
    } catch {
      showNotification("Les comptes n'ont pas pu être chargés.", "error");
    }
  }, [recherche, showNotification]);

  useEffect(() => {
    const attente = setTimeout(charger, 300);
    return () => clearTimeout(attente);
  }, [charger]);

  const changerRole = async (compte, role) => {
    const avertissement = compte.id === utilisateur.id ? " C'est votre propre compte." : "";
    if (!window.confirm(`Donner le rôle « ${ROLES[role]} » à ${compte.email} ?${avertissement}`)) return;
    try {
      await rpc("changer_role", { p_user_id: compte.id, p_role: role });
      showNotification("Rôle modifié.", "success");
    } catch (erreur) {
      showNotification(erreur.message, "error");
    }
    charger();
  };

  return (
    <Section titre="Équipe et comptes" Icone={FiUser}>
      <div className="relative">
        <FiSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="search" aria-label="Chercher un compte" placeholder="Chercher un compte par email" value={recherche} onChange={(e) => setRecherche(e.target.value)} className={`${CHAMP} mt-0 pl-11`} />
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-700">
        {comptes.map((c) => (
          <li key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium text-slate-800 dark:text-slate-200 break-all">{c.email ?? c.id}</span>
            <select aria-label={`Rôle de ${c.email}`} value={c.role} onChange={(e) => changerRole(c, e.target.value)} className="p-2 rounded-lg border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold">
              {Object.entries(ROLES).map(([valeur, libelle]) => <option key={valeur} value={valeur}>{libelle}</option>)}
            </select>
          </li>
        ))}
        {comptes.length === 0 && <li className="py-6 text-center text-slate-500">Aucun compte trouvé.</li>}
      </ul>
    </Section>
  );
}

const TABLES_SAISON = ["commandes", "comptabilite", "caisses_vendeurs", "comptages_caisse", "paiements_stripe", "creneaux_horaires", "jours_fete", "tarifs"];

function FinDeSaison() {
  const { showNotification } = useNotification();
  const [sauvegarde, setSauvegarde] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [enCours, setEnCours] = useState(false);

  const telechargerSaison = async () => {
    setEnCours(true);
    try {
      const cles = { paiements_stripe: "session_id", jours_fete: "numero", tarifs: "categorie" };
      const contenus = await Promise.all(TABLES_SAISON.map((table) => toutCharger(() => supabase.from(table).select("*").order(cles[table] ?? "id"))));
      const donnees = Object.fromEntries(TABLES_SAISON.map((table, i) => [table, contenus[i]]));
      telecharger(`saison_${dateDuJour()}.json`, new Blob([JSON.stringify(donnees, null, 2)], { type: "application/json" }));
      logAction("EXPORT", "SYSTEME", { action: "Sauvegarde de la saison", commandes: donnees.commandes.length });
      setSauvegarde(true);
    } catch {
      showNotification("La sauvegarde a échoué. Rien n'a été effacé.", "error");
    } finally {
      setEnCours(false);
    }
  };

  const effacer = async (e) => {
    e.preventDefault();
    if (!window.confirm("Dernière vérification : effacer toutes les réservations et tous les paiements de la saison ?")) return;
    setEnCours(true);
    try {
      await rpc("reset_application_data", { p_confirmation: confirmation });
      showNotification("La saison est remise à zéro.", "success");
      setConfirmation("");
      setSauvegarde(false);
    } catch (erreur) {
      showNotification(erreur.message, "error");
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Section titre="Fin de saison" Icone={FiAlertTriangle}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        La remise à zéro efface définitivement les tickets, les réservations, les paiements et les caisses. Les comptes, les créneaux, les tarifs et le journal sont conservés.
        Gardez la sauvegarde en lieu sûr : elle contient les coordonnées des clients et votre comptabilité, à conserver selon vos obligations.
      </p>
      <button onClick={telechargerSaison} disabled={enCours} className={BOUTON}><FiDownload /> 1. Télécharger la sauvegarde</button>
      <form onSubmit={effacer} className="space-y-3">
        <Champ libelle="2. Tapez RESET-CONFIRM pour tout effacer">
          <input disabled={!sauvegarde} className={`${CHAMP} disabled:opacity-50`} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
        </Champ>
        <button type="submit" disabled={!sauvegarde || enCours || confirmation !== "RESET-CONFIRM"} className={`${BOUTON} bg-red-600 hover:bg-red-700`}><FiTrash2 /> Effacer la saison</button>
      </form>
    </Section>
  );
}

export default function AdminSettings() {
  const { parametres } = useSession();
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20">
      <h1 className="text-3xl font-black text-slate-800 dark:text-white">Paramètres</h1>
      <PaiementsAVerifier />
      {parametres && <Reglages />}
      <Tarifs />
      <Utilisateurs />
      <FinDeSaison />
    </div>
  );
}
