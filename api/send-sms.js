import { chargerCommande, envoyerSms, limiterEnvois, tracer } from './_lib/messages.js';
import { corps, ErreurHttp, exigerUtilisateur, json, libelleCreneau, parametres, route, STAFF } from './_lib/serveur.js';

async function texteConfirmation(commande) {
  const params = await parametres();
  const { court } = await libelleCreneau(commande.creneaux_horaires);
  const choix = params.date_choix_agneau
    ? `\nChoix de l'agneau a partir du ${params.date_choix_agneau.split('-').reverse().slice(0, 2).join('/')}`
    : '';
  return `Reservation confirmee\n${commande.sacrifice_name}\nTicket ${commande.ticket_num}\n${court}${choix}`;
}

/** type : « confirmation » (texte écrit par le serveur), « libre » ou « campagne ». */
export const POST = route(async (request) => {
  const utilisateur = await exigerUtilisateur(request, STAFF);
  const { commandeId, message, type = 'libre' } = await corps(request);
  if (!['confirmation', 'libre', 'campagne'].includes(type)) throw new ErreurHttp(400, 'Type de message inconnu.');
  if (type === 'campagne' && utilisateur.role !== 'admin_global') {
    throw new ErreurHttp(403, "Les campagnes sont réservées à l'administrateur global.");
  }
  const commande = commandeId && (await chargerCommande(commandeId));
  if (!commande) throw new ErreurHttp(404, 'Dossier introuvable.');
  const texte = type === 'confirmation' ? await texteConfirmation(commande) : String(message ?? '').trim();
  if (!texte) throw new ErreurHttp(400, 'Le message est vide.');
  if (texte.length > 612) throw new ErreurHttp(400, 'Le message est trop long (612 caractères au plus).');
  await limiterEnvois(utilisateur);

  let envoye = false;
  try {
    await envoyerSms({ a: commande.contact_phone, message: texte, campagne: type === 'campagne' });
    envoye = true;
  } finally {
    await tracer({ destinataire: commande.contact_phone, message: texte, type, envoye, auteur: utilisateur.id });
  }
  return json({ success: true });
});
