import creerClientOvh from 'ovh';
import QRCode from 'qrcode';
import { Resend } from 'resend';
import { admin, env, ErreurHttp, libelleCreneau, parametres, resultat } from './serveur.js';

const ENTITES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const echapper = (texte) => String(texte ?? '').replace(/[&<>"']/g, (c) => ENTITES[c]);

/** Numéro français ou international au format +33612345678, ou null s'il est invalide. */
export function normaliserTelephone(numero) {
  const propre = String(numero ?? '').replace(/[\s.\-()]/g, '').replace(/^00/, '+').replace(/^\+330/, '+33');
  if (/^0[1-9]\d{8}$/.test(propre)) return `+33${propre.slice(1)}`;
  return /^\+[1-9]\d{7,14}$/.test(propre) ? propre : null;
}

/** Les anciennes réservations du guichet ont une fausse adresse. */
export const emailValide = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '') && !email.endsWith('@abattoir.local');

let resend;
export async function envoyerEmail({ a, sujet, html, piecesJointes }) {
  resend ??= new Resend(env('RESEND_API_KEY'));
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM || 'Billetterie Grammont <contact@aidmontpellier.fr>',
    to: [a],
    subject: sujet,
    html,
    attachments: piecesJointes,
  });
  if (error) throw new Error(`Resend : ${error.message}`);
}

let ovh;
export async function envoyerSms({ a, message, campagne = false }) {
  const numero = normaliserTelephone(a);
  if (!numero) throw new ErreurHttp(400, 'Numéro de téléphone invalide.');
  ovh ??= creerClientOvh({
    endpoint: 'ovh-eu',
    appKey: env('OVH_APP_KEY'),
    appSecret: env('OVH_APP_SECRET'),
    consumerKey: env('OVH_CONSUMER_KEY'),
  });
  const reponse = await ovh.requestPromised('POST', `/sms/${env('OVH_SMS_SERVICE')}/jobs`, {
    message,
    receivers: [numero],
    sender: env('OVH_SMS_SENDER'),
    priority: campagne ? 'medium' : 'high',
    validityPeriod: 2880,
    // La mention STOP est obligatoire pour une campagne, inutile pour un message de service
    noStopClause: !campagne,
  });
  if (!reponse?.validReceivers?.length) throw new Error('OVH a refusé ce numéro.');
}

/** Garde une trace de chaque message, réussi ou non. */
export async function tracer({ destinataire, message, type, envoye, auteur }) {
  const { error } = await admin().from('sms_logs').insert({
    destinataire, message, type, statut: envoye ? 'envoye' : 'echec', sent_by: auteur ?? null,
  });
  if (error) console.error('Trace du message non enregistrée :', error.message);
}

/** Hors administrateur global, 30 messages au plus par personne sur 10 minutes. */
export async function limiterEnvois(utilisateur) {
  if (utilisateur.role === 'admin_global') return;
  const { count, error } = await admin().from('sms_logs').select('id', { count: 'exact', head: true })
    .eq('sent_by', utilisateur.id).gt('created_at', new Date(Date.now() - 600_000).toISOString());
  if (error) throw new Error(error.message);
  if (count >= 30) throw new ErreurHttp(429, 'Trop de messages envoyés. Patientez quelques minutes.');
}

const paragraphes = (texte) => echapper(texte).replace(/\r?\n/g, '<br>');

export function gabaritEmail({ titre, contenu, params }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="font-family: Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 20px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden;">
    <tr><td style="background-color: #065f46; padding: 28px 20px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0; font-size: 22px;">${echapper(titre)}</h1>
    </td></tr>
    <tr><td style="padding: 30px; font-size: 16px; color: #334155; line-height: 1.6;">${contenu}</td></tr>
    <tr><td style="padding: 20px 30px; font-size: 13px; color: #64748b; border-top: 1px solid #e2e8f0;">
      ${echapper(params.titre_evenement)}<br>${echapper(params.adresse)}<br>${echapper(params.telephone)} · ${echapper(params.email_contact)}
    </td></tr>
  </table>
</body>
</html>`;
}

export const emailLibre = ({ sujet, message, prenom, nom, params }) => gabaritEmail({
  titre: sujet,
  params,
  contenu: `<p>Bonjour ${echapper([prenom, nom].filter(Boolean).join(' '))},</p><p>${paragraphes(message)}</p><p>Cordialement,<br><strong>Billetterie Grammont</strong></p>`,
});

const euros = (centimes) => `${((Number(centimes) || 0) / 100).toFixed(2).replace('.', ',')} €`;
const dateLongue = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });

export async function composerBillet(commande, params) {
  const creneau = await libelleCreneau(commande.creneaux_horaires);
  const reste = Math.max(0, (commande.montant_total_cents || 0) - (commande.montant_paye_cents || 0));
  const lignes = [
    ['Nom', [commande.contact_first_name, commande.contact_last_name].filter(Boolean).join(' ')],
    ['Sacrifice au nom de', commande.sacrifice_name],
    ['Catégorie', commande.categorie],
    ['Jour de passage', creneau.jour],
    ['Heure de passage (à titre indicatif)', creneau.heure],
    ['Déjà payé', euros(commande.montant_paye_cents)],
    ['Reste à payer sur place', euros(reste)],
  ];
  const cellule = 'padding: 10px; border-bottom: 1px solid #e2e8f0;';
  const contenu = `
    <p style="text-align: center; font-size: 30px; font-weight: bold; color: #0f172a; border: 3px dashed #cbd5e1; border-radius: 8px; padding: 12px; margin: 0 0 24px;">TICKET N° ${echapper(commande.ticket_num)}</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0;">
      ${lignes.map(([nom, valeur]) => `<tr><td style="${cellule}">${echapper(nom)}</td><td style="${cellule} font-weight: bold; color: #0f172a;">${echapper(valeur || 'Non renseigné')}</td></tr>`).join('')}
    </table>
    <p style="text-align: center; margin: 28px 0 8px;"><strong>Votre code d'accès, à présenter à l'arrivée</strong></p>
    <p style="text-align: center; margin: 0;"><img src="cid:billet-qr" alt="QR code du ticket ${echapper(commande.ticket_num)}" width="240" height="240"></p>
    <h2 style="font-size: 16px; color: #065f46;">Choix de votre agneau</h2>
    <p>${params.date_choix_agneau ? `À partir du <strong>${echapper(dateLongue(params.date_choix_agneau))}</strong>.<br>` : ''}
      ${echapper(params.adresse)}<br>${echapper(params.horaires)}</p>
    <h2 style="font-size: 16px; color: #9f1239;">Informations importantes</h2>
    <ul style="padding-left: 20px; font-size: 14px;">
      <li>Les horaires sont donnés à titre indicatif et peuvent être retardés.</li>
      <li>En cas d'absence, le sacrifice est effectué sans vous.</li>
      <li>Une saisie partielle par les services vétérinaires n'est pas remboursée. Une saisie totale donne lieu à un remplacement à l'identique.</li>
      <li>L'acompte n'est pas remboursable. Aucun échange n'est possible après le bouclage de l'agneau.</li>
      <li>Transport de la carcasse : les sacs poubelle sont strictement interdits. Prévoyez un drap ou un tissu propre.</li>
    </ul>`;
  const qr = await QRCode.toBuffer(JSON.stringify({ id: commande.id, ticket_num: commande.ticket_num }), { width: 480, margin: 2 });
  return {
    sujet: `Votre ticket n° ${commande.ticket_num}, ${params.titre_evenement}`,
    html: gabaritEmail({ titre: 'Merci pour votre réservation', contenu, params }),
    piecesJointes: [{ filename: `ticket-${commande.ticket_num}.png`, content: qr, contentType: 'image/png', contentId: 'billet-qr' }],
  };
}

export const chargerCommande = (id) => resultat(
  admin().from('commandes').select('*, creneaux_horaires(date, heure_debut)').eq('id', id).maybeSingle(),
);

export async function envoyerBillet(commandeId, auteur) {
  const commande = await chargerCommande(commandeId);
  if (!commande) throw new ErreurHttp(404, 'Dossier introuvable.');
  if (!['acompte_paye', 'paye_integralement', 'bouclee'].includes(commande.statut)) {
    throw new ErreurHttp(400, "Le billet est envoyé une fois l'acompte payé.");
  }
  if (!emailValide(commande.contact_email)) throw new ErreurHttp(400, "Ce dossier n'a pas d'adresse email.");
  const billet = await composerBillet(commande, await parametres());
  let envoye = false;
  try {
    await envoyerEmail({ a: commande.contact_email, ...billet });
    envoye = true;
  } finally {
    await tracer({ destinataire: commande.contact_email, message: billet.sujet, type: 'billet', envoye, auteur });
  }
  await resultat(admin().from('commandes').update({ billet_envoye_le: new Date().toISOString() }).eq('id', commandeId));
}
