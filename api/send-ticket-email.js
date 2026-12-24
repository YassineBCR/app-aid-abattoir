import { chargerCommande, envoyerBillet, limiterEnvois } from './_lib/messages.js';
import { corps, ErreurHttp, exigerUtilisateur, json, route } from './_lib/serveur.js';

/** Renvoie le billet : l'équipe pour tous les dossiers, un client pour les siens. */
export const POST = route(async (request) => {
  const utilisateur = await exigerUtilisateur(request);
  const { commandeId } = await corps(request);
  if (!commandeId) throw new ErreurHttp(400, 'Dossier manquant.');
  if (!utilisateur.estStaff) {
    const commande = await chargerCommande(commandeId);
    if (commande?.client_id !== utilisateur.id) throw new ErreurHttp(404, 'Dossier introuvable.');
    if (commande.billet_envoye_le && Date.now() - new Date(commande.billet_envoye_le) < 300_000) {
      throw new ErreurHttp(429, 'Le billet vient de partir. Vérifiez vos spams ou réessayez dans 5 minutes.');
    }
  }
  await limiterEnvois(utilisateur);
  await envoyerBillet(commandeId, utilisateur.id);
  return json({ success: true });
});
