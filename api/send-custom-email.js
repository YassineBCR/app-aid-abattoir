import { chargerCommande, emailLibre, emailValide, envoyerEmail, limiterEnvois, tracer } from './_lib/messages.js';
import { corps, ErreurHttp, exigerUtilisateur, json, parametres, route, STAFF } from './_lib/serveur.js';

export const POST = route(async (request) => {
  const utilisateur = await exigerUtilisateur(request, STAFF);
  const { commandeId, subject, message, type = 'libre' } = await corps(request);
  if (type === 'campagne' && utilisateur.role !== 'admin_global') {
    throw new ErreurHttp(403, "Les campagnes sont réservées à l'administrateur global.");
  }
  const sujet = String(subject ?? '').replace(/[\r\n]+/g, ' ').trim();
  const texte = String(message ?? '').trim();
  if (!sujet || !texte) throw new ErreurHttp(400, "L'objet et le message sont obligatoires.");
  if (sujet.length > 200 || texte.length > 10_000) throw new ErreurHttp(400, 'Le message est trop long.');
  const commande = commandeId && (await chargerCommande(commandeId));
  if (!commande) throw new ErreurHttp(404, 'Dossier introuvable.');
  if (!emailValide(commande.contact_email)) throw new ErreurHttp(400, "Ce dossier n'a pas d'adresse email.");
  await limiterEnvois(utilisateur);

  let envoye = false;
  try {
    await envoyerEmail({
      a: commande.contact_email,
      sujet,
      html: emailLibre({ sujet, message: texte, prenom: commande.contact_first_name, nom: commande.contact_last_name, params: await parametres() }),
    });
    envoye = true;
  } finally {
    await tracer({ destinataire: commande.contact_email, message: `${sujet}\n\n${texte}`, type: `email_${type}`, envoye, auteur: utilisateur.id });
  }
  return json({ success: true });
});
