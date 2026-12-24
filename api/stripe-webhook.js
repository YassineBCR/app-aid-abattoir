import { finaliserSession } from './_lib/paiement.js';
import { admin, env, ErreurHttp, json, resultat, route, stripe } from './_lib/serveur.js';

export const POST = route(async (request) => {
  // La signature porte sur le texte exact envoyé par Stripe
  const texte = await request.text();
  let evenement;
  try {
    evenement = await stripe().webhooks.constructEventAsync(texte, request.headers.get('stripe-signature') ?? '', env('STRIPE_WEBHOOK_SECRET'));
  } catch (erreur) {
    console.error('Webhook refusé :', erreur.message);
    throw new ErreurHttp(400, 'Signature invalide.');
  }

  const objet = evenement.data.object;
  switch (evenement.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      await finaliserSession(objet);
      break;
    case 'checkout.session.expired':
      await resultat(admin().from('paiements_stripe').update({ statut: 'expire' }).eq('session_id', objet.id).eq('statut', 'en_cours'));
      break;
    case 'refund.created':
    case 'refund.updated':
    case 'charge.refund.updated':
      if (objet.status === 'succeeded' && objet.payment_intent) {
        await resultat(admin().rpc('enregistrer_remboursement_stripe', {
          p_refund_id: objet.id, p_payment_intent: objet.payment_intent, p_montant_cents: objet.amount,
        }));
      }
      break;
  }
  return json({ recu: true });
});
