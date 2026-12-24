import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Exécute une requête Supabase et lève l'erreur au lieu de l'ignorer. */
export async function exiger(requete) {
  const { data, error } = await requete;
  if (error) throw error;
  return data;
}

/** Appelle une fonction de la base. */
export const rpc = (nom, parametres) => exiger(supabase.rpc(nom, parametres));

/**
 * Charge toutes les lignes, par pages de 1000 : Supabase n'en renvoie jamais plus.
 * creerRequete doit renvoyer une requête neuve, avec un tri stable.
 */
export async function toutCharger(creerRequete, maximum = Infinity) {
  const lignes = [];
  while (lignes.length < maximum) {
    const fin = Math.min(lignes.length + 1000, maximum) - 1;
    const demandees = fin - lignes.length + 1;
    const page = await exiger(creerRequete().range(lignes.length, fin));
    lignes.push(...page);
    if (page.length < demandees) break;
  }
  return lignes;
}
