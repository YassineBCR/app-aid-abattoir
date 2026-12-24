import { envoyerBillet } from './messages.js';
import { admin, resultat } from './serveur.js';

/**
 * Enregistre une page de paiement terminée. Appelée par le webhook et par la page
 * de retour : la fonction SQL garantit que le paiement n'est compté qu'une fois.
 */
export async function finaliserSession(session) {
  if (session.payment_status !== 'paid') return { statut: session.status === 'expired' ? 'expire' : 'en_attente' };
  const intention = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  const confirmation = await resultat(admin().rpc('confirmer_paiement_stripe', {
    p_session_id: session.id, p_montant_cents: session.amount_total, p_payment_intent: intention ?? null,
  }));
  if (confirmation.nouveau) {
    const envois = await Promise.allSettled(confirmation.commandes.map((id) => envoyerBillet(id)));
    envois.filter((e) => e.status === 'rejected').forEach((e) => console.error('Billet non envoyé :', e.reason?.message));
  }
  return confirmation;
}
