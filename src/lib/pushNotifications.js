import { supabase } from "./supabase";

// Sans clé publique VAPID, les notifications push sont simplement désactivées
const CLE_PUBLIQUE = import.meta.env.VITE_VAPID_PUBLIC_KEY;

function enOctets(base64) {
  const complet = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binaire = window.atob(complet.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binaire, (c) => c.charCodeAt(0));
}

const memeCle = (abonnement, cle) => {
  const actuelle = abonnement.options.applicationServerKey;
  return actuelle && new Uint8Array(actuelle).every((octet, i) => octet === cle[i]);
};

/** Abonne cet appareil aux notifications de l'équipe. */
export async function registerPushSubscription(utilisateurId) {
  if (!CLE_PUBLIQUE || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
  try {
    if ((await Notification.requestPermission()) !== "granted") return;
    const { pushManager } = await navigator.serviceWorker.ready;
    const cle = enOctets(CLE_PUBLIQUE);
    let abonnement = await pushManager.getSubscription();
    if (abonnement && !memeCle(abonnement, cle)) {
      await abonnement.unsubscribe();
      abonnement = null;
    }
    abonnement ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
    const donnees = abonnement.toJSON();
    const { error } = await supabase.from("push_subscriptions")
      .upsert({ user_id: utilisateurId, endpoint: donnees.endpoint, subscription: donnees }, { onConflict: "endpoint" });
    if (error) throw error;
  } catch (erreur) {
    console.warn("Notifications push indisponibles :", erreur.message);
  }
}

/** Retire l'abonnement de cet appareil, à la déconnexion. */
export async function unregisterPushSubscription() {
  if (!CLE_PUBLIQUE || !("serviceWorker" in navigator)) return;
  try {
    const inscription = await navigator.serviceWorker.getRegistration();
    const abonnement = await inscription?.pushManager.getSubscription();
    if (!abonnement) return;
    await supabase.from("push_subscriptions").delete().eq("endpoint", abonnement.endpoint);
    await abonnement.unsubscribe();
  } catch (erreur) {
    console.warn("Désabonnement push impossible :", erreur.message);
  }
}

export async function sendPushToUser({ userId, userIds, title, body, url = "/dashboard", tag }) {
  if (!CLE_PUBLIQUE) return;
  const { error } = await supabase.functions.invoke("send-push", {
    body: { user_ids: userIds ?? [userId], title, body, url, tag },
  });
  if (error) console.warn("Notification push non envoyée :", error.message);
}
