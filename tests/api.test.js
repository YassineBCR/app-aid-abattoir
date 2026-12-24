import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';

Object.assign(process.env, {
  SUPABASE_URL: 'http://base.test', SUPABASE_SERVICE_ROLE_KEY: 'cle', STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_test', CRON_SECRET: 'cron', RESEND_API_KEY: 're_x',
});

const COMMANDE = {
  id: 'c1', client_id: 'u-client', ticket_num: 42, statut: 'acompte_paye', contact_first_name: 'Sami', contact_last_name: '<b>Test</b>',
  contact_email: 'sami@test.fr', contact_phone: '0612345678', sacrifice_name: 'Famille Test', categorie: 'A',
  montant_total_cents: 38000, montant_paye_cents: 10000, billet_envoye_le: null, creneaux_horaires: { date: '2027-05-17', heure_debut: '08:30:00' },
};
const PARAMS = {
  titre_evenement: 'Aïd 2027', adresse: '2902 Avenue', telephone: '06', email_contact: 'a@b.fr', horaires: '10h', date_choix_agneau: '2027-05-05', rappels_actifs: false,
};

// Fausse base et faux Resend : on observe ce que le serveur demande
let appels = [];
let premierPaiement = true;
globalThis.fetch = async (entree, options = {}) => {
  const requete = entree instanceof Request ? entree : new Request(entree, options);
  const url = new URL(requete.url);
  const texte = await requete.text();
  const corps = texte ? JSON.parse(texte) : null;
  appels.push({ methode: requete.method, chemin: url.pathname, corps });
  const rep = (d, status = 200) => Response.json(d, { status, headers: { 'content-range': '0-0/0' } });
  if (url.host === 'api.resend.com') return rep({ id: 'email' });
  if (url.pathname === '/auth/v1/user') {
    const jeton = requete.headers.get('authorization').replace('Bearer ', '');
    return ['client', 'autre', 'vendeur', 'admin'].includes(jeton) ? rep({ id: `u-${jeton}`, email: `${jeton}@test.fr` }) : rep({ message: 'invalide' }, 401);
  }
  if (url.pathname === '/rest/v1/profiles') {
    const id = url.searchParams.get('id').replace('eq.u-', '');
    return rep([{ role: { vendeur: 'vendeur', admin: 'admin_global' }[id] ?? 'client' }]);
  }
  if (url.pathname === '/rest/v1/commandes') return requete.method === 'GET' ? rep([COMMANDE]) : rep(null);
  if (url.pathname === '/rest/v1/parametres') return rep(PARAMS);
  if (url.pathname === '/rest/v1/jours_fete') return rep([{ numero: 1 }]);
  if (url.pathname === '/rest/v1/rpc/confirmer_paiement_stripe') {
    const nouveau = premierPaiement;
    premierPaiement = false;
    return rep({ statut: 'paye', nouveau, commandes: ['c1'] });
  }
  return rep([], requete.method === 'POST' ? 201 : 200);
};
beforeEach(() => { appels = []; premierPaiement = true; });

const requete = (jeton, corps) => new Request('http://app.test/api/x', {
  method: 'POST', body: JSON.stringify(corps ?? {}), headers: jeton ? { authorization: `Bearer ${jeton}` } : {},
});
const emails = () => appels.filter((a) => a.chemin === '/emails');

for (const nom of ['send-sms', 'send-custom-email']) {
  test(`${nom} refuse les inconnus et les clients`, async () => {
    const { POST } = await import(`../api/${nom}.js`);
    assert.equal((await POST(requete(null))).status, 401);
    assert.equal((await POST(requete('faux'))).status, 401);
    assert.equal((await POST(requete('client', { commandeId: 'c1', message: 'x' }))).status, 403);
    assert.equal((await POST(requete('vendeur', { commandeId: 'c1', message: 'x', type: 'campagne' }))).status, 403);
    assert.equal(emails().length, 0);
  });
}

test("l'email libre part au client du dossier, sans code injecté", async () => {
  const { POST } = await import('../api/send-custom-email.js');
  const reponse = await POST(requete('vendeur', { commandeId: 'c1', subject: 'Info', message: 'Ligne 1\n<script>x</script>', email: 'pirate@test.fr' }));
  assert.equal(reponse.status, 200);
  const [{ corps }] = emails();
  assert.deepEqual(corps.to, ['sami@test.fr']);
  assert.ok(!corps.html.includes('<script>') && !corps.html.includes('<b>Test'));
  assert.ok(corps.html.includes('Ligne 1<br>'));
});

test('le billet contient le jour, le créneau, le reste à payer et le QR code joint', async () => {
  const { POST } = await import('../api/send-ticket-email.js');
  assert.equal((await POST(requete('autre', { commandeId: 'c1' }))).status, 404, "le dossier d'un autre client reste invisible");
  assert.equal((await POST(requete('client', { commandeId: 'c1' }))).status, 200);
  const [{ corps }] = emails();
  for (const attendu of ['Jour 1, lundi 17 mai 2027', '08:30', '280,00 €', 'cid:billet-qr', '5 mai 2027']) {
    assert.ok(corps.html.includes(attendu), attendu);
  }
  assert.equal(corps.attachments[0].content_id, 'billet-qr');
  assert.ok(!corps.html.includes('quickchart'));
});

test('webhook : signature obligatoire, billet envoyé une seule fois', async () => {
  const { POST } = await import('../api/stripe-webhook.js');
  const contenu = JSON.stringify({
    id: 'evt_1', object: 'event', type: 'checkout.session.completed',
    data: { object: { id: 'cs_1', payment_status: 'paid', amount_total: 10000, payment_intent: 'pi_1' } },
  });
  const envoyer = (signature) => POST(new Request('http://app.test/api/stripe-webhook', { method: 'POST', body: contenu, headers: { 'stripe-signature': signature } }));
  assert.equal((await envoyer('t=1,v1=faux')).status, 400);
  assert.equal(appels.length, 0);
  const signature = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload: contenu, secret: 'whsec_test' });
  assert.equal((await envoyer(signature)).status, 200);
  assert.deepEqual(appels[0].corps, { p_session_id: 'cs_1', p_montant_cents: 10000, p_payment_intent: 'pi_1' });
  assert.equal((await envoyer(signature)).status, 200);
  assert.equal(emails().length, 1);
});

test('un paiement non reçu ne valide rien', async () => {
  const { finaliserSession } = await import('../api/_lib/paiement.js');
  assert.deepEqual(await finaliserSession({ id: 'cs_1', payment_status: 'unpaid', status: 'open' }), { statut: 'en_attente' });
  assert.equal(appels.length, 0);
});

test('créer un paiement demande une connexion, et un rôle au guichet', async () => {
  const { POST } = await import('../api/create-checkout-session.js');
  assert.equal((await POST(requete(null))).status, 401);
  assert.equal((await POST(requete('client', { type: 'guichet', commandeId: 'c1', montantCents: 100 }))).status, 403);
});

test('les rappels demandent le secret et respectent le réglage', async () => {
  const { GET } = await import('../api/cron-rappels.js');
  const appeler = (secret) => GET(new Request('http://app.test/api/cron-rappels', { headers: { authorization: `Bearer ${secret}` } }));
  assert.equal((await appeler('non')).status, 401);
  assert.equal((await (await appeler('cron')).json()).envoyes, 0);
});

test('numéros de téléphone', async () => {
  const { normaliserTelephone: n } = await import('../api/_lib/messages.js');
  assert.equal(n('06 12.34-56 78'), '+33612345678');
  assert.equal(n('0033 6 12 34 56 78'), '+33612345678');
  assert.equal(n('+33 (0)6 12 34 56 78'), '+33612345678');
  assert.equal(n('+212612345678'), '+212612345678');
  assert.equal(n('123'), null);
});
