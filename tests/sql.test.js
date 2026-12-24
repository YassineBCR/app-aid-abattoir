import test from 'node:test';
import assert from 'node:assert/strict';
import { creerBase, creerCreneau, ajouter, reserverAuGuichet, dossier, migration } from './base.js';

const refuse = (promesse, motif) => assert.rejects(promesse, motif);
const ouvrirVentes = (base) => base.sql('update parametres set ventes_ouvertes = true');

test('la migration est rejouable', async () => {
  const base = await creerBase();
  await base.db.exec(migration);
  const [{ n }] = await base.sql('select count(*)::int n from tarifs');
  assert.equal(n, 3);
});

test('la migration corrige une base existante sans perdre de données', async () => {
  const base = await creerBase({
    avant: `
      create type statut_t as enum ('disponible','en_attente','acompte_paye','paye_integralement','bouclee','annule');
      create table commandes (id uuid primary key default gen_random_uuid(), created_at timestamptz default now(),
        ticket_num integer unique, statut statut_t default 'disponible', creneau_id uuid, montant_total_cents integer, montant_paye_cents integer,
        categorie text, note_interne text, contact_last_name text, numero_boucle text);
      alter table commandes enable row level security;
      create policy ouverte on commandes for all to authenticated using (true) with check (true);
      create table tarifs (id serial, categorie text primary key, nom text, prix_cents integer, acompte_cents integer);
      insert into tarifs (categorie, nom, prix_cents, acompte_cents) values ('A', 'Cat A', 39000, 0);
      create table comptabilite (id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), type_mouvement text,
        montant_cents integer, moyen_paiement text, commande_id uuid, ticket_num integer, caisse_id uuid, operateur_email text, reference_externe text, motif text, notes text);
      insert into commandes (ticket_num, statut, montant_total_cents, montant_paye_cents) values (7, 'paye_integralement', 42000, 38000);
      insert into comptabilite (type_mouvement, montant_cents, moyen_paiement, commande_id, operateur_email)
        select 'encaissement', 38000, 'cb', id, 'x' from commandes;
      create function reserver_ticket_panier(a uuid, b integer) returns void language sql as 'select';
    `,
  });
  const [c] = await base.sql('select * from commandes');
  assert.equal(c.statut, 'acompte_paye', 'le prix avait changé après paiement : il reste 40 €');
  assert.deepEqual(await base.sql('select prix_cents, acompte_cents from tarifs'), [{ prix_cents: 39000, acompte_cents: 10000 }]);
  assert.equal((await base.en('client', 'select * from commandes')).length, 0, "l'ancienne règle ouverte a disparu");
  assert.equal((await base.sql("select 1 from pg_proc where proname = 'reserver_ticket_panier'")).length, 0);
});

test('un client ne voit que ses dossiers et ne peut rien modifier directement', async () => {
  const base = await creerBase();
  await ouvrirVentes(base);
  const creneau = await creerCreneau(base, [1, 2]);
  const { id } = await ajouter(base, 'client', creneau);
  assert.equal((await base.en('client', 'select * from commandes')).length, 1);
  assert.equal((await base.en('autre', 'select * from commandes')).length, 0);
  await refuse(base.en('anonyme', 'select * from commandes'), /permission denied/);
  await refuse(base.en('client', "update commandes set statut = 'paye_integralement' where id = $1", [id]), /permission denied/);
  await refuse(base.en('vendeur', 'update commandes set montant_paye_cents = 99999 where id = $1', [id]), /permission denied/);
  await base.en('client', "update commandes set note_interne = 'x' where id = $1", [id]);
  assert.equal((await dossier(base, id)).note_interne, null, 'la règle écarte la ligne sans la modifier');
  await refuse(base.en('client', "update profiles set role = 'admin_global'"), /permission denied/);
  await refuse(base.en('client', "insert into comptabilite (type_mouvement, montant_cents, moyen_paiement, operateur_email) values ('encaissement', 1, 'cb', 'x')"), /permission denied/);
  for (const appel of [
    "confirmer_paiement_stripe('x', 1, 'y')", "vider_commande(array[]::uuid[])", "journaliser('a', 'b', '{}')", 'preparer_paiement_web(auth.uid())',
  ]) await refuse(base.en('client', `select ${appel}`), /permission denied/);
  for (const appel of [
    `encaisser('${id}', 100, 'cb')`, `boucler('${id}')`, `annuler_commande('${id}', 'x')`, "reset_application_data('RESET-CONFIRM')",
    `changer_role('${base.comptes.client}', 'admin_global')`, 'ouvrir_caisse(0)', `changer_place('${id}', 2)`, 'occupation_creneaux()',
  ]) await refuse(base.en('client', `select ${appel}`), /droits/);
});

test('panier : prix du serveur, ventes fermées, créneau hors ligne, complet, retrait', async () => {
  const base = await creerBase();
  const creneau = await creerCreneau(base, [1, 2]);
  await refuse(ajouter(base, 'client', creneau), /fermées/);
  await ouvrirVentes(base);
  await refuse(ajouter(base, 'client', await creerCreneau(base, [50], { enLigne: false })), /pas ouvert/);
  await refuse(ajouter(base, 'client', creneau, 'Z'), /Catégorie inconnue/);
  const a = await ajouter(base, 'client', creneau, 'C');
  assert.deepEqual([a.ticket_num, a.acompte_cents, a.montant_total_cents], [1, 10000, 42000]);
  const b = await ajouter(base, 'client', creneau);
  assert.equal(b.panier_id, a.panier_id);
  assert.equal(b.expire_le, a.expire_le);
  await refuse(ajouter(base, 'autre', creneau), /complet/);
  await refuse(base.en('autre', 'select panier_retirer($1)', [a.id]), /plus dans votre panier/);
  await base.en('client', 'select panier_retirer($1)', [a.id]);
  const d = await dossier(base, a.id);
  assert.deepEqual([d.statut, d.client_id, d.contact_last_name], ['disponible', null, null]);
});

test('un panier expiré est remis en vente, une réservation du guichet jamais', async () => {
  const base = await creerBase();
  await ouvrirVentes(base);
  const creneau = await creerCreneau(base, [1, 2]);
  const { id } = await ajouter(base, 'client', creneau);
  const guichet = await reserverAuGuichet(base, creneau);
  await base.sql("update commandes set expire_le = now() - interval '1 minute' where id = $1", [id]);
  const [c] = await base.en('anonyme', 'select places_restantes from get_creneaux_public()');
  assert.equal(c.places_restantes, 1);
  await base.en('client', 'select nettoyer_paniers_expires()');
  assert.equal((await dossier(base, id)).statut, 'disponible');
  assert.equal((await dossier(base, guichet)).statut, 'en_attente');
});

async function payerEnLigne(base, qui, session = 'cs_1', intention = 'pi_1') {
  const [{ p }] = await base.en('serveur', 'select preparer_paiement_web($1) p', [base.comptes[qui]]);
  await base.en('serveur', "insert into paiements_stripe (session_id, origine, panier_id, client_id, montant_cents, lignes) values ($1, 'web', $2, $3, $4, $5)",
    [session, p.panier_id, base.comptes[qui], p.montant_cents, JSON.stringify(p.lignes)]);
  return { ...p, confirmer: (montant = p.montant_cents) => base.en('serveur', 'select confirmer_paiement_stripe($1, $2, $3) r', [session, montant, intention]).then(([l]) => l.r) };
}

test('paiement en ligne : panier prolongé, confirmé une seule fois', async () => {
  const base = await creerBase();
  await ouvrirVentes(base);
  const creneau = await creerCreneau(base, [1, 2]);
  const a = await ajouter(base, 'client', creneau);
  await ajouter(base, 'client', creneau, 'B');
  const p = await payerEnLigne(base, 'client');
  assert.equal(p.montant_cents, 20000);
  assert.ok((await dossier(base, a.id)).expire_le > new Date(Date.now() + 35 * 60000));
  await refuse(p.confirmer(100), /différent/);
  assert.equal((await p.confirmer()).nouveau, true);
  const bis = await p.confirmer();
  assert.deepEqual([bis.nouveau, bis.commandes.length], [false, 2]);
  const d = await dossier(base, a.id);
  assert.deepEqual([d.statut, d.montant_paye_cents, d.expire_le, d.stripe_ref], ['acompte_paye', 10000, null, 'cs_1']);
  const [{ n }] = await base.sql('select count(*)::int n from comptabilite');
  assert.equal(n, 2);
});

test('un paiement arrivé après la libération de la place est signalé', async () => {
  const base = await creerBase();
  await ouvrirVentes(base);
  const creneau = await creerCreneau(base, [1]);
  const a = await ajouter(base, 'client', creneau);
  const p = await payerEnLigne(base, 'client');
  await base.en('client', 'select panier_retirer($1)', [a.id]);
  await ajouter(base, 'autre', creneau);
  assert.equal((await p.confirmer()).statut, 'a_verifier');
  assert.equal((await dossier(base, a.id)).montant_paye_cents, 0, "le nouveau client ne profite pas du paiement");
  assert.equal((await base.sql("select * from action_logs where action_type = 'PAIEMENT_ORPHELIN'")).length, 1);
});

test('un remboursement Stripe met la comptabilité à jour, une seule fois', async () => {
  const base = await creerBase();
  await ouvrirVentes(base);
  const creneau = await creerCreneau(base, [1, 2]);
  const a = await ajouter(base, 'client', creneau);
  const b = await ajouter(base, 'client', creneau);
  await (await payerEnLigne(base, 'client')).confirmer();
  await base.en('site', "select annuler_commande($1, 'malade')", [a.id]);
  const rembourser = () => base.en('serveur', "select enregistrer_remboursement_stripe('re_1', 'pi_1', 10000) n");
  assert.equal((await rembourser())[0].n, 10000);
  assert.equal((await rembourser())[0].n, 0);
  assert.equal((await dossier(base, a.id)).montant_paye_cents, 0, 'le dossier annulé est remboursé en premier');
  assert.equal((await dossier(base, b.id)).statut, 'acompte_paye');
});

test('caisse : le fond compte une seule fois, écart justifié, une caisse par vendeur', async () => {
  const base = await creerBase();
  const creneau = await creerCreneau(base, [1]);
  const id = await reserverAuGuichet(base, creneau);
  await refuse(base.en('vendeur', "select encaisser($1, 100, 'especes')", [id]), /caisse/);
  const [{ c }] = await base.en('vendeur', 'select ouvrir_caisse(10000) c');
  const [{ c: bis }] = await base.en('vendeur', 'select ouvrir_caisse(5000) c');
  assert.equal(bis, c);
  await base.en('vendeur', "select encaisser($1, 18351, 'especes')", [id]);
  await base.en('vendeur', "select encaisser($1, 5000, 'cb')", [id]);
  await base.en('vendeur', "select mouvement_caisse('retrait_caisse', 2000, 'monnaie')");
  await refuse(base.en('vendeur', "select mouvement_caisse('retrait_caisse', 9999999, 'x')"), /assez/);
  const [t] = await base.en('vendeur', 'select * from theorique_caisse($1)', [c]);
  assert.deepEqual(t, { especes: 26351, cb: 5000, stripe: 0, nb_encaissements: 2 });
  await refuse(base.en('vendeur2', 'select * from theorique_caisse($1)', [c]), /pas la vôtre/);
  assert.equal((await base.en('vendeur2', 'select * from caisses_vendeurs')).length, 0);
  assert.equal((await base.en('admin', "select compter_caisse($1, 26351, null, '') e", [c]))[0].e, false);
  await refuse(base.en('vendeur', "select cloturer_caisse(26000, 5000, '')"), /justification/);
  const [{ r }] = await base.en('vendeur', "select cloturer_caisse(26351, 5000, '') r");
  assert.deepEqual(r, { ecart_especes_cents: 0, ecart_cb_cents: 0 });
});

test('une ancienne caisse sans mouvement de fond garde son fond', async () => {
  const base = await creerBase();
  const [{ id }] = await base.sql("insert into caisses_vendeurs (vendeur_email, fond_caisse_initial_cents) values ('vendeur@test.fr', 5000) returning id");
  assert.equal((await base.en('vendeur', 'select especes from theorique_caisse($1)', [id]))[0].especes, 5000);
});

test('encaissement, changement de catégorie, annulation : le statut suit toujours', async () => {
  const base = await creerBase();
  const creneau = await creerCreneau(base, [1]);
  const id = await reserverAuGuichet(base, creneau, 'A');
  const statut = async () => (await dossier(base, id)).statut;
  await base.en('vendeur', 'select ouvrir_caisse(0)');
  await refuse(base.en('vendeur', "select encaisser($1, 38001, 'cb')", [id]), /trop élevé/);
  await base.en('vendeur', "select encaisser($1, 38000, 'cb')", [id]);
  assert.equal(await statut(), 'paye_integralement');
  await base.en('vendeur', "select changer_tarif($1, 'C')", [id]);
  assert.equal(await statut(), 'acompte_paye');
  await refuse(base.en('vendeur', 'select boucler($1)', [id]), /reste 40\.00/);
  await refuse(base.en('vendeur', "select changer_tarif($1, 'A', 100)", [id]), /droits/);
  await base.en('vendeur', "select changer_tarif($1, 'A')", [id]);
  assert.equal(await statut(), 'paye_integralement');
  const [m] = await base.sql("select id from comptabilite where type_mouvement = 'encaissement'");
  await base.en('vendeur', "select annuler_encaissement($1, 'erreur')", [m.id]);
  assert.equal(await statut(), 'en_attente');
  await refuse(base.en('vendeur', "select annuler_encaissement($1, 'erreur')", [m.id]), /déjà été annulé/);
  await refuse(base.en('admin', 'delete from comptabilite'), /permission denied/);
});

async function dossierPaye(base, creneau) {
  const id = await reserverAuGuichet(base, creneau);
  await base.en('vendeur', 'select ouvrir_caisse(0)');
  await base.en('vendeur', "select encaisser($1, 38000, 'cb')", [id]);
  return id;
}

test('bouclage et jour J', async () => {
  const base = await creerBase();
  const creneau = await creerCreneau(base, [1, 2]);
  const id = await dossierPaye(base, creneau);
  const autre = await dossierPaye(base, creneau);
  await base.en('vendeur', "select changer_etape($1, 'arrive')", [id]);
  await refuse(base.en('vendeur', "select changer_etape($1, 'pret')", [id]), /bouclé avant/);
  await base.en('vendeur', "select boucler($1, 'fr 12')", [id]);
  await base.en('vendeur', "select boucler($1, 'FR 13')", [id]);
  assert.equal((await dossier(base, id)).numero_boucle, 'FR 12, FR 13');
  await refuse(base.en('vendeur', "select boucler($1, 'FR 13')", [autre]), /déjà attribuée au ticket #1/);
  await base.en('vendeur', "select changer_etape($1, 'pret')", [id]);
  assert.equal((await dossier(base, id)).etape, 'pret');
  await refuse(base.en('site', "select annuler_commande($1, 'x')", [id]), /bouclé/);
  await base.en('site', 'select annuler_bouclage($1)', [id]);
  assert.deepEqual([(await dossier(base, id)).statut, (await dossier(base, id)).etape], ['paye_integralement', null]);
});

test('changement de place : le client et ses paiements suivent', async () => {
  const base = await creerBase();
  await ouvrirVentes(base);
  const creneau = await creerCreneau(base, [1, 2]);
  const loin = await creerCreneau(base, [30], { date: '2027-05-17' });
  const a = await ajouter(base, 'client', creneau);
  await refuse(base.en('site', 'select changer_place($1, 2)', [a.id]), /en train de payer/);
  await (await payerEnLigne(base, 'client')).confirmer();
  const [{ r }] = await base.en('site', 'select changer_place($1, null, $2) r', [a.id, loin]);
  assert.equal(r.ticket_num, 30);
  const d = await dossier(base, r.id);
  assert.deepEqual([d.client_id, d.statut, d.montant_paye_cents, d.creneau_id], [base.comptes.client, 'acompte_paye', 10000, loin]);
  assert.equal((await dossier(base, a.id)).statut, 'disponible');
  await refuse(base.en('site', 'select changer_place($1, 30)', [r.id]), /pas libre/);
});

test("annulation : l'historique reste et le ticket revient en vente", async () => {
  const base = await creerBase();
  const creneau = await creerCreneau(base, [1]);
  const id = await dossierPaye(base, creneau);
  await refuse(base.en('vendeur', "select annuler_commande($1, 'x')", [id]), /droits/);
  await base.en('site', "select annuler_commande($1, 'client malade')", [id]);
  const lignes = await base.sql('select statut, montant_paye_cents from commandes where ticket_num = 1 order by statut');
  assert.deepEqual(lignes, [{ statut: 'annule', montant_paye_cents: 38000 }, { statut: 'disponible', montant_paye_cents: 0 }]);
});

test('décaler les jours ne les fusionne pas', async () => {
  const base = await creerBase();
  await base.sql("insert into jours_fete values (1, '2027-05-16'), (2, '2027-05-17'), (3, '2027-05-18')");
  for (const d of ['2027-05-16', '2027-05-17', '2027-05-18']) await creerCreneau(base, [], { date: d });
  const decaler = (jours) => base.en('site', 'select decaler_jours($1)', [JSON.stringify(jours)]);
  await decaler([{ numero: 1, date_fete: '2027-05-17' }, { numero: 2, date_fete: '2027-05-18' }, { numero: 3, date_fete: '2027-05-19' }]);
  const dates = await base.sql('select date::text d from creneaux_horaires order by 1');
  assert.deepEqual(dates.map((x) => x.d), ['2027-05-17', '2027-05-18', '2027-05-19']);
  await refuse(decaler([{ numero: 1, date_fete: '2027-05-18' }]), /même date/);
});

test('créneaux et stock', async () => {
  const base = await creerBase();
  const creneau = await creerCreneau(base, [1]);
  await refuse(base.en('site', 'select assigner_liste_tickets(array[1, 2], $1)', [creneau]), /déjà utilisés : 1/);
  await base.en('site', 'select assigner_liste_tickets(array[2, 3], $1)', [creneau]);
  await reserverAuGuichet(base, creneau);
  await refuse(base.en('site', 'select retirer_ticket_stock(1)'), /pas en stock/);
  await base.en('site', 'select retirer_ticket_stock(3)');
  const [o] = await base.en('vendeur', 'select en_stock, vendus from occupation_creneaux()');
  assert.deepEqual(o, { en_stock: 1, vendus: 1 });
  await refuse(base.en('site', 'select supprimer_creneau($1)', [creneau]), /1 réservation/);
  await refuse(base.en('site', 'delete from creneaux_horaires'), /permission denied/);
  const vide = await creerCreneau(base, [9]);
  await base.en('site', 'select supprimer_creneau($1)', [vide]);
  assert.equal((await base.sql('select 1 from commandes where ticket_num = 9')).length, 0);
});

test('rôles et remise à zéro', async () => {
  const base = await creerBase();
  await dossierPaye(base, await creerCreneau(base, [1]));
  await refuse(base.en('admin', "select changer_role($1, 'client')", [base.comptes.admin]), /au moins un/);
  await base.en('admin', "select changer_role($1, 'vendeur')", [base.comptes.autre]);
  await refuse(base.en('site', "select reset_application_data('RESET-CONFIRM')"), /droits/);
  await refuse(base.en('admin', "select reset_application_data('oui')"), /Confirmation/);
  await ouvrirVentes(base);
  await refuse(base.en('admin', "select reset_application_data('RESET-CONFIRM')"), /ventes/);
  await base.en('admin', 'update parametres set ventes_ouvertes = false');
  await base.en('admin', "select reset_application_data('RESET-CONFIRM')");
  const [{ n }] = await base.sql('select (select count(*) from commandes) + (select count(*) from comptabilite) n');
  assert.equal(Number(n), 0);
  const logs = await base.en('admin', "select details from action_logs where entity_type in ('ROLE', 'SYSTEME') order by created_at");
  assert.deepEqual(logs.map((l) => l.details.apres ?? l.details.action), ['vendeur', 'Remise à zéro de la saison']);
});

test('réglages : lisibles par tous, modifiables par l’administrateur global', async () => {
  const base = await creerBase();
  assert.equal((await base.en('anonyme', 'select * from parametres')).length, 1);
  await base.en('site', 'update parametres set ventes_ouvertes = true');
  assert.equal((await base.sql('select ventes_ouvertes v from parametres'))[0].v, false);
});
