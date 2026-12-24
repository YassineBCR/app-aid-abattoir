import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterEach } from 'node:test';

const MIGRATION = new URL('../supabase/migrations/20261224120000_socle_securise.sql', import.meta.url);
export const migration = readFileSync(MIGRATION, 'utf8');

/** Reproduit le minimum de Supabase : rôles, schéma auth, auth.uid(). */
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
`;

async function demarrer(avant = '') {
  const db = new PGlite();
  await db.exec(SUPABASE + avant);
  await db.exec(migration);
  return db;
}

const ouvertes = [];
afterEach(() => Promise.all(ouvertes.splice(0).map((db) => db.close())));

// La base migrée est préparée une seule fois par fichier de tests, puis copiée
let modele;
const copier = async () => {
  modele ??= demarrer().then(async (db) => { const copie = await db.dumpDataDir('none'); await db.close(); return copie; });
  return PGlite.create({ loadDataDir: await modele });
};

export async function creerBase({ avant } = {}) {
  const db = avant ? await demarrer(avant) : await copier();
  ouvertes.push(db);

  const comptes = {};
  for (const [nom, role] of Object.entries({
    client: 'client', autre: 'client', vendeur: 'vendeur', vendeur2: 'vendeur', site: 'admin_site', admin: 'admin_global',
  })) {
    const { rows } = await db.query('insert into auth.users (email) values ($1) returning id', [`${nom}@test.fr`]);
    comptes[nom] = rows[0].id;
    await db.query('update profiles set role = $1 where id = $2', [role, rows[0].id]);
  }

  /** Exécute une requête avec les droits d'un compte, comme le ferait le navigateur. */
  const en = async (qui, sql, params = []) => {
    const role = qui === 'anonyme' ? 'anon' : qui === 'serveur' ? 'service_role' : 'authenticated';
    return db.transaction(async (tx) => {
      await tx.query("select set_config('request.uid', $1, true)", [comptes[qui] ?? '']);
      await tx.exec(`set local role ${role}`);
      return (await tx.query(sql, params)).rows;
    });
  };
  const sql = async (texte, params = []) => (await db.query(texte, params)).rows;
  return { db, comptes, en, sql };
}

/** Un créneau avec quelques tickets libres. */
export async function creerCreneau({ sql }, tickets, { date = '2027-05-16', enLigne = true } = {}) {
  const [c] = await sql(
    'insert into creneaux_horaires (date, heure_debut, heure_fin, capacite_max, is_online) values ($1, $2, $3, 50, $4) returning id',
    [date, '08:00', '09:00', enLigne],
  );
  for (const n of tickets) await sql('insert into commandes (ticket_num, creneau_id) values ($1, $2)', [n, c.id]);
  return c.id;
}

export const ajouter = (base, qui, creneau, categorie = 'A') =>
  base.en(qui, "select panier_ajouter($1, $2, 'Sami', 'Test', '0612345678', 'Famille Test') as r", [creneau, categorie])
    .then(([l]) => l.r);

export const reserverAuGuichet = (base, creneau, categorie = 'A') =>
  base.en('vendeur', "select guichet_reserver($1, $2, 'Lina', 'Guichet', '0612345678', '', 'Famille Guichet') as id", [creneau, categorie])
    .then(([l]) => l.id);

export const dossier = (base, id) => base.sql('select * from commandes where id = $1', [id]).then((r) => r[0]);
