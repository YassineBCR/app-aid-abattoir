import { envoyerSms, tracer } from './_lib/messages.js';
import { admin, env, ErreurHttp, json, libelleCreneau, parametres, resultat, route } from './_lib/serveur.js';

const PAR_LOT = 5;
const demainAParis = () => new Date(Date.now() + 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

/** Chaque matin : rappel par SMS aux clients qui passent le lendemain, si l'option est activée. */
export const GET = route(async (request) => {
  if (request.headers.get('authorization') !== `Bearer ${env('CRON_SECRET')}`) throw new ErreurHttp(401, 'Accès refusé.');
  await resultat(admin().rpc('nettoyer_paniers_expires'));
  const params = await parametres();
  if (!params.rappels_actifs) return json({ envoyes: 0, raison: 'rappels désactivés' });

  const commandes = await resultat(admin().from('commandes')
    .select('id, ticket_num, contact_phone, creneaux_horaires!inner(date, heure_debut)')
    .eq('creneaux_horaires.date', demainAParis())
    .in('statut', ['acompte_paye', 'paye_integralement', 'bouclee'])
    .is('rappel_envoye_le', null).order('ticket_num').limit(1000));

  let envoyes = 0;
  for (let i = 0; i < commandes.length; i += PAR_LOT) {
    await Promise.all(commandes.slice(i, i + PAR_LOT).map(async (commande) => {
      const { court } = await libelleCreneau(commande.creneaux_horaires);
      const message = `Rappel : votre passage est prevu ${court}. Ticket ${commande.ticket_num}.\n${params.adresse}`;
      let envoye = false;
      try {
        await envoyerSms({ a: commande.contact_phone, message });
        envoye = true;
        envoyes += 1;
        await resultat(admin().from('commandes').update({ rappel_envoye_le: new Date().toISOString() }).eq('id', commande.id));
      } catch (erreur) {
        console.error(`Rappel du ticket ${commande.ticket_num} :`, erreur.message);
      }
      await tracer({ destinataire: commande.contact_phone, message, type: 'rappel', envoye });
    }));
  }
  return json({ envoyes, total: commandes.length });
});
