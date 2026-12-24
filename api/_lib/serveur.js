import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';

export class ErreurHttp extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (donnees, status = 200) => Response.json(donnees, { status, headers: { 'Cache-Control': 'no-store' } });

export function env(nom) {
  const valeur = process.env[nom];
  if (!valeur) throw new Error(`Variable d'environnement manquante : ${nom}`);
  return valeur;
}

let clientAdmin;
/** Client Supabase du serveur : il passe outre les règles d'accès, ne jamais l'exposer. */
export function admin() {
  clientAdmin ??= createClient(process.env.SUPABASE_URL || env('VITE_SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return clientAdmin;
}

let clientStripe;
export function stripe() {
  clientStripe ??= new Stripe(env('STRIPE_SECRET_KEY'));
  return clientStripe;
}

/** Donne le résultat d'une requête Supabase, ou lève l'erreur avec un statut adapté. */
export async function resultat(requete) {
  const { data, error } = await requete;
  if (!error) return data;
  // P0001 : message écrit par nos fonctions SQL, il est fait pour être lu par l'utilisateur
  if (error.code === 'P0001') throw new ErreurHttp(400, error.message);
  if (error.code === '42501') throw new ErreurHttp(403, error.message);
  throw new Error(error.message);
}

export const STAFF = ['vendeur', 'admin_site', 'admin_global'];

/** Vérifie le jeton de connexion et, si demandé, le rôle. */
export async function exigerUtilisateur(request, roles) {
  const jeton = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jeton) throw new ErreurHttp(401, 'Connexion requise.');
  const { data, error } = await admin().auth.getUser(jeton);
  if (error || !data?.user) throw new ErreurHttp(401, 'Session expirée, reconnectez-vous.');
  const profil = await resultat(admin().from('profiles').select('role').eq('id', data.user.id).maybeSingle());
  const role = profil?.role ?? 'client';
  if (roles && !roles.includes(role)) throw new ErreurHttp(403, "Vous n'avez pas les droits pour cette action.");
  return { id: data.user.id, email: data.user.email, role, estStaff: STAFF.includes(role) };
}

export async function corps(request) {
  try {
    return (await request.json()) ?? {};
  } catch {
    throw new ErreurHttp(400, 'Requête invalide.');
  }
}

/** Enveloppe une fonction serveur : les erreurs prévues sont expliquées, les autres restent dans les journaux. */
export const route = (fonction) => async (request) => {
  try {
    return await fonction(request);
  } catch (erreur) {
    if (erreur instanceof ErreurHttp) return json({ error: erreur.message }, erreur.status);
    console.error(erreur);
    return json({ error: 'Erreur du serveur. Réessayez dans un instant.' }, 500);
  }
};

export const parametres = () => resultat(admin().from('parametres').select('*').eq('id', 1).single());

/** Libellé « Jour 1, lundi 17 mai 2027 » et heure d'un créneau. */
export async function libelleCreneau(creneau) {
  if (!creneau) return { jour: 'Non défini', heure: 'Non définie', court: '' };
  const jour = await resultat(admin().from('jours_fete').select('numero').eq('date_fete', creneau.date).maybeSingle());
  const date = new Date(`${creneau.date}T12:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris',
  });
  const heure = creneau.heure_debut.slice(0, 5);
  return { jour: jour ? `Jour ${jour.numero}, ${date}` : date, heure, court: `${jour ? `Jour ${jour.numero}, ` : ''}${date} à ${heure}` };
}
