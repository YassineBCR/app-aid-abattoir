import { finaliserSession } from './_lib/paiement.js';
import { ErreurHttp, json, route, stripe } from './_lib/serveur.js';

/** Demande à Stripe si le paiement est reçu. L'identifiant de session, impossible à deviner, sert d'accès. */
export const GET = route(async (request) => {
  const id = new URL(request.url).searchParams.get('session_id') ?? '';
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) throw new ErreurHttp(400, 'Référence de paiement invalide.');
  let session;
  try {
    session = await stripe().checkout.sessions.retrieve(id);
  } catch (erreur) {
    if (erreur.statusCode === 404) throw new ErreurHttp(404, 'Paiement introuvable.');
    throw erreur;
  }
  const { statut } = await finaliserSession(session);
  return json({ statut });
});
