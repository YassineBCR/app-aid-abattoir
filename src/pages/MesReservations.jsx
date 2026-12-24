import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FiCalendar, FiMail, FiShoppingCart } from "react-icons/fi";
import BarrePublique from "../components/BarrePublique";
import CarteBillet from "../components/CarteBillet";
import PiedDePage from "../components/PiedDePage";
import { useNotification } from "../contexts/NotificationContext";
import { useSession } from "../contexts/SessionContext";
import { appelerApi } from "../lib/api";
import { statutMetier } from "../lib/outils";
import { exiger, supabase } from "../lib/supabase";

export default function MesReservations() {
  const { utilisateur, parametres } = useSession();
  const { showNotification } = useNotification();
  const [commandes, setCommandes] = useState(null);
  const [jours, setJours] = useState([]);
  const [envoi, setEnvoi] = useState(null);

  const charger = useCallback(async () => {
    try {
      const [liste, listeJours] = await Promise.all([
        exiger(supabase.from("commandes").select("*, creneaux_horaires(date, heure_debut)").eq("client_id", utilisateur.id).order("reserve_le", { ascending: false, nullsFirst: false }).order("ticket_num")),
        exiger(supabase.from("jours_fete").select("*")),
      ]);
      setCommandes(liste);
      setJours(listeJours);
    } catch {
      setCommandes((actuelles) => actuelles ?? []);
      showNotification("Vos réservations n'ont pas pu être chargées. Vérifiez votre connexion.", "error");
    }
  }, [utilisateur.id, showNotification]);

  useEffect(() => {
    charger();
    // Le jour J, l'avancement se met à jour quand le client revient sur la page
    const auRetour = () => { if (document.visibilityState === "visible") charger(); };
    document.addEventListener("visibilitychange", auRetour);
    return () => document.removeEventListener("visibilitychange", auRetour);
  }, [charger]);

  const renvoyer = async (commande) => {
    setEnvoi(commande.id);
    try {
      await appelerApi("send-ticket-email", { commandeId: commande.id });
      showNotification("Billet envoyé par email.", "success");
    } catch (erreur) {
      showNotification(erreur.message, "error");
    } finally {
      setEnvoi(null);
    }
  };

  const panier = commandes?.filter((c) => statutMetier(c) === "attente" && c.expire_le) ?? [];
  const reservations = commandes?.filter((c) => !panier.includes(c)) ?? [];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100">
      <BarrePublique />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 pt-28 pb-16">
        <h1 className="text-3xl font-black mb-2">Mes réservations</h1>
        <p className="text-slate-600 dark:text-slate-400 mb-8">Présentez le QR code de chaque billet à votre arrivée.</p>

        {panier.length > 0 && (
          <Link to="/reservation" className="flex items-center gap-3 p-5 mb-6 rounded-2xl bg-orange-100 text-orange-900 font-bold">
            <FiShoppingCart /> {panier.length} place{panier.length > 1 ? "s" : ""} dans votre panier : terminer le paiement
          </Link>
        )}

        {!commandes && <p role="status">Chargement…</p>}
        {commandes && reservations.length === 0 && (
          <div className="text-center p-10 rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <p className="font-bold mb-6">Vous n'avez pas encore de réservation.</p>
            <Link to="/reservation" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white font-bold"><FiCalendar /> Réserver une place</Link>
          </div>
        )}
        <div className="space-y-6">
          {reservations.map((commande) => (
            <CarteBillet key={commande.id} commande={commande} jours={jours}>
              {["reserve", "paye", "bouclee"].includes(statutMetier(commande)) && (
                <button onClick={() => renvoyer(commande)} disabled={envoi === commande.id} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-sm disabled:opacity-50">
                  <FiMail /> {envoi === commande.id ? "Envoi…" : "Recevoir le billet par email"}
                </button>
              )}
            </CarteBillet>
          ))}
        </div>
        {parametres?.telephone && <p className="mt-10 text-sm text-slate-600 dark:text-slate-400">Une question ou un changement ? Appelez-nous au <a className="font-bold underline" href={`tel:${parametres.telephone.replace(/\s/g, "")}`}>{parametres.telephone}</a>.</p>}
      </main>
      <PiedDePage />
    </div>
  );
}
