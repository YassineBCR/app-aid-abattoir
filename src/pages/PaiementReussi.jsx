import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FiAlertTriangle, FiCheckCircle, FiClock, FiLoader, FiMail } from "react-icons/fi";
import BarrePublique from "../components/BarrePublique";
import CarteBillet from "../components/CarteBillet";
import { useSession } from "../contexts/SessionContext";
import { appelerApi } from "../lib/api";
import { exiger, supabase } from "../lib/supabase";

const ESSAIS = 6;
const pause = (ms) => new Promise((fin) => setTimeout(fin, ms));

/** Retour de Stripe. Seul le serveur, après avoir interrogé Stripe, décide si le paiement est reçu. */
export default function PaiementReussi() {
  const [recherche] = useSearchParams();
  const sessionId = recherche.get("session_id");
  const { utilisateur, chargement } = useSession();
  const [etat, setEtat] = useState(sessionId ? "verification" : "inconnu");
  const [billets, setBillets] = useState([]);
  const [jours, setJours] = useState([]);

  useEffect(() => {
    if (!sessionId || chargement) return undefined;
    let actif = true;
    const verifier = async () => {
      let statut = "erreur";
      for (let essai = 0; essai < ESSAIS && actif; essai += 1) {
        try {
          ({ statut } = await appelerApi(`verify-session?session_id=${encodeURIComponent(sessionId)}`));
        } catch (erreur) {
          console.error(erreur);
          statut = "erreur";
        }
        if (!["en_attente", "erreur"].includes(statut)) break;
        await pause(1500 * (essai + 1));
      }
      if (!actif) return;
      if (utilisateur && ["paye", "a_verifier"].includes(statut)) {
        try {
          const [lignes, listeJours] = await Promise.all([
            exiger(supabase.from("commandes").select("*, creneaux_horaires(date, heure_debut)").eq("stripe_ref", sessionId).eq("client_id", utilisateur.id).order("ticket_num")),
            exiger(supabase.from("jours_fete").select("*")),
          ]);
          if (!actif) return;
          setBillets(lignes);
          setJours(listeJours);
        } catch (erreur) {
          console.error(erreur);
        }
      }
      setEtat(statut);
    };
    verifier();
    return () => { actif = false; };
  }, [sessionId, utilisateur, chargement]);

  const ECRANS = {
    verification: { Icone: FiLoader, couleur: "text-emerald-600", titre: "Vérification du paiement…", texte: "Nous interrogeons la banque, cela prend quelques secondes." },
    paye: { Icone: FiCheckCircle, couleur: "text-emerald-600", titre: "Paiement reçu", texte: billets.length ? "Merci, votre réservation est confirmée." : "Merci, le paiement est bien enregistré." },
    a_verifier: { Icone: FiAlertTriangle, couleur: "text-orange-600", titre: "Paiement reçu, une place est à vérifier", texte: "Une des places n'était plus disponible au moment du paiement. Notre équipe est prévenue : contactez-nous pour une nouvelle place ou un remboursement." },
    en_attente: { Icone: FiClock, couleur: "text-orange-600", titre: "Paiement en cours", texte: "La banque n'a pas encore confirmé. Votre billet arrivera par email et dans « Mes réservations »." },
    expire: { Icone: FiAlertTriangle, couleur: "text-red-600", titre: "Paiement non effectué", texte: "La page de paiement a expiré et vous n'avez pas été débité." },
    erreur: { Icone: FiAlertTriangle, couleur: "text-orange-600", titre: "Vérification impossible pour le moment", texte: "Si vous avez payé, votre réservation apparaîtra dans « Mes réservations » d'ici quelques minutes. Ne payez pas une seconde fois." },
    inconnu: { Icone: FiAlertTriangle, couleur: "text-red-600", titre: "Aucun paiement à vérifier", texte: "Cette page s'ouvre après un paiement." },
  };
  const { Icone, couleur, titre, texte } = ECRANS[etat] ?? ECRANS.erreur;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100">
      <BarrePublique />
      <main className="max-w-3xl mx-auto px-4 pt-28 pb-16">
        <div className="text-center mb-10" role="status">
          <Icone className={`text-6xl mx-auto mb-4 ${couleur} ${etat === "verification" ? "animate-spin" : ""}`} />
          <h1 className="text-3xl font-black mb-3">{titre}</h1>
          <p className="text-slate-600 dark:text-slate-300 max-w-xl mx-auto">{texte}</p>
          {billets.length > 0 && <p className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400"><FiMail /> Vos billets sont envoyés à {billets[0].contact_email}</p>}
        </div>
        <div className="space-y-6">
          {billets.map((billet) => <CarteBillet key={billet.id} commande={billet} jours={jours} />)}
        </div>
        {etat !== "verification" && (
          <div className="mt-10 flex flex-wrap justify-center gap-4 print:hidden">
            {utilisateur && <Link to="/mes-reservations" className="px-6 py-3 rounded-xl bg-emerald-600 text-white font-bold">Mes réservations</Link>}
            <Link to="/" className="px-6 py-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold">Accueil</Link>
          </div>
        )}
      </main>
    </div>
  );
}
