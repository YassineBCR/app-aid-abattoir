import { supabase } from "./supabase";

/**
 * Note une action de l'équipe dans action_logs. Les actions qui passent par une
 * fonction SQL (paiement, bouclage, annulation...) y sont déjà notées par la base.
 */
export async function logAction(action, entite, details = {}) {
  const { data } = await supabase.auth.getSession();
  const { error } = await supabase.from("action_logs").insert({
    user_email: data.session?.user.email,
    action_type: action.toUpperCase(),
    entity_type: entite.toUpperCase(),
    details,
  });
  if (error) console.error("Action non journalisée :", error.message);
}
