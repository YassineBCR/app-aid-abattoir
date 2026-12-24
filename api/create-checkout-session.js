import { finaliserSession } from './_lib/paiement.js';
import { emailValide } from './_lib/messages.js';
import { admin, corps, ErreurHttp, exigerUtilisateur, json, resultat, route, STAFF, stripe } from './_lib/serveur.js';

/** Ferme les pages de paiement encore ouvertes de ce client : un panier n'a qu'un lien actif. */
async function fermerAnciennesPages(clientId) {
  const anciennes = await resultat(admin().from('paiements_stripe').select('session_id')
    .eq('client_id', clientId).eq('origine', 'web').eq('statut', 'en_cours'));
  for (const { session_id } of anciennes) {
    const session = await stripe().checkout.sessions.retrieve(session_id);
    if (session.status === 'complete') {
      await finaliserSession(session);
      throw new ErreurHttp(409, 'Votre paiement précédent a bien été reçu. Consultez « Mes réservations ».');
    }
    if (session.status === 'open') await stripe().checkout.sessions.expire(session_id);
    await resultat(admin().from('paiements_stripe').update({ statut: 'expire' }).eq('session_id', session_id).eq('statut', 'en_cours'));
  }
}

export const POST = route(async (request) => {
  const { type, commandeId, montantCents } = await corps(request);
  const guichet = type === 'guichet';
  const utilisateur = await exigerUtilisateur(request, guichet ? STAFF : undefined);
  const origine = process.env.APP_URL || new URL(request.url).origin;

  let preparation;
  if (guichet) {
    if (!Number.isInteger(montantCents)) throw new ErreurHttp(400, 'Montant invalide.');
    preparation = await resultat(admin().rpc('preparer_paiement_guichet', {
      p_vendeur_id: utilisateur.id, p_commande_id: commandeId, p_montant_cents: montantCents,
    }));
  } else {
    await fermerAnciennesPages(utilisateur.id);
    preparation = await resultat(admin().rpc('preparer_paiement_web', { p_client_id: utilisateur.id }));
  }

  const libelle = guichet
    ? `Paiement au guichet, ticket n° ${preparation.ticket_num}`
    : `Acompte pour ${preparation.nb} place${preparation.nb > 1 ? 's' : ''}`;
  const email = guichet ? preparation.email : utilisateur.email;

  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: [{
      quantity: 1,
      price_data: { currency: 'eur', unit_amount: preparation.montant_cents, product_data: { name: libelle } },
    }],
    customer_email: emailValide(email) ? email : undefined,
    payment_intent_data: { description: libelle },
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    success_url: `${origine}/paiement-reussi?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origine}/paiement-annule`,
  });

  try {
    await resultat(admin().from('paiements_stripe').insert({
      session_id: session.id,
      origine: guichet ? 'guichet' : 'web',
      panier_id: preparation.panier_id ?? null,
      client_id: guichet ? null : utilisateur.id,
      caisse_id: preparation.caisse_id ?? null,
      cree_par: preparation.cree_par ?? null,
      montant_cents: preparation.montant_cents,
      lignes: preparation.lignes,
    }));
  } catch (erreur) {
    await stripe().checkout.sessions.expire(session.id);
    throw erreur;
  }
  return json({ url: session.url, sessionId: session.id, expireLe: preparation.expire_le ?? null });
});
