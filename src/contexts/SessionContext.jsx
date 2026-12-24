import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const SessionContext = createContext(null);
const STAFF = ["vendeur", "admin_site", "admin_global"];

/** Compte connecté, rôle et réglages de la billetterie, chargés une fois pour toute l'application. */
export function SessionProvider({ children }) {
  const [utilisateur, setUtilisateur] = useState(null);
  const [role, setRole] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [parametres, setParametres] = useState(null);

  const rechargerParametres = useCallback(async () => {
    const { data, error } = await supabase.from("parametres").select("*").eq("id", 1).maybeSingle();
    if (error) console.error("Réglages non chargés :", error.message);
    setParametres(data ?? {});
  }, []);

  useEffect(() => {
    // Lecture au démarrage d'une donnée externe : l'état n'est mis à jour qu'à la réponse
    // eslint-disable-next-line react-hooks/set-state-in-effect
    rechargerParametres();
    let dernierId = null;
    const { data } = supabase.auth.onAuthStateChange((_evenement, session) => {
      const nouveau = session?.user ?? null;
      if (nouveau?.id !== dernierId) setRole(null);
      dernierId = nouveau?.id;
      setUtilisateur((actuel) => (actuel?.id === nouveau?.id && actuel?.email === nouveau?.email ? actuel : nouveau));
      if (!nouveau) setChargement(false);
    });
    return () => data.subscription.unsubscribe();
  }, [rechargerParametres]);

  const id = utilisateur?.id;
  useEffect(() => {
    if (!id) return undefined;
    let actif = true;
    supabase.from("profiles").select("role").eq("id", id).maybeSingle().then(({ data, error }) => {
      if (!actif) return;
      if (error) console.error("Rôle non chargé :", error.message);
      setRole(data?.role ?? "client");
      setChargement(false);
    });
    return () => { actif = false; };
  }, [id]);

  const valeur = useMemo(() => ({
    utilisateur, role, parametres, rechargerParametres,
    chargement: chargement || Boolean(utilisateur && !role),
    estStaff: STAFF.includes(role),
  }), [utilisateur, role, chargement, parametres, rechargerParametres]);

  return <SessionContext.Provider value={valeur}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
