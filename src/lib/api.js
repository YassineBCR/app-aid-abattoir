import { supabase } from "./supabase";

/** Appelle une fonction serveur (/api/...) au nom de la personne connectée. */
export async function appelerApi(chemin, corps) {
  const { data } = await supabase.auth.getSession();
  const jeton = data.session?.access_token;
  const reponse = await fetch(`/api/${chemin}`, {
    method: corps ? "POST" : "GET",
    headers: {
      ...(corps && { "Content-Type": "application/json" }),
      ...(jeton && { Authorization: `Bearer ${jeton}` }),
    },
    body: corps && JSON.stringify(corps),
  });
  const resultat = await reponse.json().catch(() => ({}));
  if (!reponse.ok) throw new Error(resultat.error || "Le serveur ne répond pas. Réessayez dans un instant.");
  return resultat;
}
