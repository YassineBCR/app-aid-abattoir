-- ============================================================================
-- Socle sécurisé de l'application abattoir
--
-- Ce script est rejouable : il crée ce qui manque et met à jour l'existant,
-- sur une base vide comme sur la base actuelle. Il remplace les anciens
-- scripts rangés dans supabase/historique/.
--
-- Principe : le navigateur ne modifie jamais directement un paiement, un
-- statut ou une caisse. Il appelle des fonctions qui contrôlent le rôle,
-- calculent les montants et écrivent tout dans une seule transaction.
--
-- À exécuter d'abord sur une COPIE de la base (voir README).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists email      text;
alter table public.profiles add column if not exists role       text default 'client';
alter table public.profiles add column if not exists created_at timestamptz default now();

create table if not exists public.jours_fete (
  numero    integer primary key,
  date_fete date
);

create table if not exists public.tarifs (
  categorie  text primary key,
  nom        text not null,
  prix_cents integer not null
);
alter table public.tarifs add column if not exists description   text;
alter table public.tarifs add column if not exists acompte_cents integer default 0;

create table if not exists public.creneaux_horaires (
  id           uuid primary key default gen_random_uuid(),
  date         date not null,
  heure_debut  time not null,
  heure_fin    time not null,
  capacite_max integer not null default 0
);
alter table public.creneaux_horaires add column if not exists is_online boolean default true;

create table if not exists public.commandes (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ticket_num integer,
  statut     text not null default 'disponible',
  creneau_id uuid references public.creneaux_horaires (id)
);
alter table public.commandes add column if not exists client_id           uuid;
alter table public.commandes add column if not exists panier_id           uuid;
alter table public.commandes add column if not exists expire_le           timestamptz;
alter table public.commandes add column if not exists contact_first_name  text;
alter table public.commandes add column if not exists contact_last_name   text;
alter table public.commandes add column if not exists contact_phone       text;
alter table public.commandes add column if not exists contact_email       text;
alter table public.commandes add column if not exists sacrifice_name      text;
alter table public.commandes add column if not exists categorie           text;
alter table public.commandes add column if not exists montant_total_cents integer default 0;
alter table public.commandes add column if not exists montant_paye_cents  integer default 0;
alter table public.commandes add column if not exists acompte_cents       integer default 0;
alter table public.commandes add column if not exists numero_boucle       text;
alter table public.commandes add column if not exists note_interne        text;
alter table public.commandes add column if not exists stripe_ref          text;
-- Suivi du jour J et date réelle de réservation (created_at est la date de mise en stock)
alter table public.commandes add column if not exists reserve_le          timestamptz;
alter table public.commandes add column if not exists etape               text;
-- Moyens de paiement utilisés, tenus à jour depuis la comptabilité pour filtrer le registre
alter table public.commandes add column if not exists sources_paiement    text[] not null default '{}';
alter table public.commandes add column if not exists etape_le            timestamptz;
alter table public.commandes add column if not exists etape_par           text;
alter table public.commandes add column if not exists rappel_envoye_le    timestamptz;
alter table public.commandes add column if not exists billet_envoye_le    timestamptz;

create table if not exists public.caisses_vendeurs (
  id                        uuid primary key default gen_random_uuid(),
  created_at                timestamptz not null default now(),
  vendeur_email             text not null,
  fond_caisse_initial_cents integer not null default 0,
  statut                    text not null default 'ouverte' check (statut in ('ouverte', 'cloturee'))
);
alter table public.caisses_vendeurs add column if not exists fond_caisse_initial_cents     integer not null default 0;
alter table public.caisses_vendeurs add column if not exists total_theorique_especes_cents integer;
alter table public.caisses_vendeurs add column if not exists total_theorique_cb_cents      integer;
alter table public.caisses_vendeurs add column if not exists total_reel_especes_cents      integer;
alter table public.caisses_vendeurs add column if not exists total_reel_cb_cents           integer;
alter table public.caisses_vendeurs add column if not exists ecart_especes_cents           integer;
alter table public.caisses_vendeurs add column if not exists ecart_cb_cents                integer;
alter table public.caisses_vendeurs add column if not exists justification_ecart           text;
alter table public.caisses_vendeurs add column if not exists heure_cloture                 timestamptz;
alter table public.caisses_vendeurs add column if not exists cloturee_par                  text;

create table if not exists public.comptabilite (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  type_mouvement    text not null
                    check (type_mouvement in ('encaissement', 'annulation', 'fond_caisse', 'ajout_caisse', 'retrait_caisse')),
  montant_cents     integer not null,
  moyen_paiement    text not null
                    check (moyen_paiement in ('especes', 'cb', 'stripe_web', 'stripe_guichet')),
  commande_id       uuid,
  ticket_num        integer,
  caisse_id         uuid references public.caisses_vendeurs (id) on delete set null,
  operateur_email   text not null,
  reference_externe text,
  motif             text,
  notes             text
);
alter table public.comptabilite add column if not exists operateur_id          uuid;
alter table public.comptabilite add column if not exists stripe_payment_intent text;
create unique index if not exists uq_comptabilite_reference
  on public.comptabilite (reference_externe) where reference_externe is not null;
create index if not exists idx_comptabilite_commande on public.comptabilite (commande_id);
create index if not exists idx_comptabilite_caisse   on public.comptabilite (caisse_id);
create index if not exists idx_comptabilite_date     on public.comptabilite (created_at);

create table if not exists public.comptages_caisse (
  id                      uuid primary key default gen_random_uuid(),
  created_at              timestamptz not null default now(),
  caisse_id               uuid references public.caisses_vendeurs (id) on delete set null,
  vendeur_email           text not null,
  declencheur_email       text not null,
  theorique_especes_cents integer not null default 0,
  theorique_cb_cents      integer not null default 0,
  theorique_stripe_cents  integer not null default 0,
  reel_especes_cents      integer,
  reel_cb_cents           integer,
  ecart_especes_cents     integer,
  ecart_cb_cents          integer,
  commentaire             text,
  statut                  text not null default 'valide' check (statut in ('valide', 'ecart_signale'))
);

create table if not exists public.action_logs (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_email  text,
  action_type text not null,
  entity_type text not null,
  details     jsonb
);
create index if not exists idx_action_logs_date on public.action_logs (created_at desc);

create table if not exists public.sms_logs (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  destinataire text,
  message      text,
  type         text,
  statut       text,
  sent_by      uuid
);
alter table public.sms_logs add column if not exists created_at timestamptz default now();

create table if not exists public.chat_messages (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  user_id         uuid not null,
  user_email      text,
  display_name    text,
  message         text not null,
  recipient_id    uuid,
  recipient_email text
);

create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  endpoint     text not null unique,
  subscription jsonb not null,
  created_at   timestamptz default now()
);
create index if not exists idx_push_subscriptions_user_id on public.push_subscriptions (user_id);

-- Réglages modifiables par l'administrateur sans toucher au code (une seule ligne)
create table if not exists public.parametres (
  id                   integer primary key default 1 check (id = 1),
  ventes_ouvertes      boolean not null default false,
  date_ouverture       timestamptz,
  titre_evenement      text    not null default 'Aïd al-Adha 2027',
  duree_panier_minutes integer not null default 15 check (duree_panier_minutes between 5 and 120),
  max_places_client    integer not null default 10 check (max_places_client between 1 and 100),
  adresse              text    not null default '2902 Avenue Albert Einstein, 34000 Montpellier',
  telephone            text    not null default '06 45 78 79 33',
  email_contact        text    not null default 'montpellier.aid@gmail.com',
  horaires             text    not null default 'Tous les jours de 10h à 13h et de 15h à 19h',
  date_choix_agneau    date,
  annees_experience    integer not null default 10,
  rappels_actifs       boolean not null default false,
  mentions_legales     text    not null default '',
  conditions_vente     text    not null default '',
  confidentialite      text    not null default '',
  modifie_le           timestamptz not null default now(),
  modifie_par          text
);
insert into public.parametres (id) values (1) on conflict (id) do nothing;

-- Ce que chaque page de paiement Stripe doit régler, figé au moment de sa création
create table if not exists public.paiements_stripe (
  session_id     text primary key,
  created_at     timestamptz not null default now(),
  origine        text not null check (origine in ('web', 'guichet')),
  panier_id      uuid,
  client_id      uuid,
  caisse_id      uuid references public.caisses_vendeurs (id) on delete set null,
  cree_par       text,
  montant_cents  integer not null check (montant_cents > 0),
  lignes         jsonb not null,
  statut         text not null default 'en_cours' check (statut in ('en_cours', 'paye', 'expire', 'a_verifier')),
  payment_intent text,
  paye_le        timestamptz
);
create index if not exists idx_paiements_stripe_panier on public.paiements_stripe (panier_id);

-- ----------------------------------------------------------------------------
-- 2. MISE EN COHÉRENCE DE L'EXISTANT
-- ----------------------------------------------------------------------------
-- 2.a Toutes les anciennes règles d'accès sont supprimées puis réécrites en section 5
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'jours_fete', 'tarifs', 'creneaux_horaires', 'commandes', 'caisses_vendeurs',
                        'comptabilite', 'comptages_caisse', 'action_logs', 'sms_logs', 'chat_messages',
                        'push_subscriptions', 'parametres', 'paiements_stripe',
                        'sites_abattoir', 'agneaux', 'historique_paiements')
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

drop view if exists public.view_profiles_admin;

-- 2.b statut et rôle en texte simple, si la base utilisait un type énuméré
do $$
declare r record;
begin
  for r in
    select c.table_name, c.column_name from information_schema.columns c
    where c.table_schema = 'public' and c.data_type = 'USER-DEFINED'
      and (c.table_name, c.column_name) in (('commandes', 'statut'), ('commandes', 'categorie'), ('profiles', 'role'), ('tarifs', 'categorie'))
  loop
    execute format('alter table public.%I alter column %I drop default', r.table_name, r.column_name);
    execute format('alter table public.%I alter column %I type text using %I::text', r.table_name, r.column_name, r.column_name);
  end loop;
end $$;
alter table public.commandes alter column statut set default 'disponible';
alter table public.profiles  alter column role   set default 'client';

-- 2.c Un numéro de ticket est unique parmi les dossiers actifs. Un dossier annulé garde
--     son numéro pour l'historique pendant que la place est remise en vente.
do $$
declare r record;
begin
  for r in
    select con.conname from pg_constraint con
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
    where con.conrelid = 'public.commandes'::regclass and con.contype = 'u'
      and array_length(con.conkey, 1) = 1 and a.attname = 'ticket_num'
  loop
    execute format('alter table public.commandes drop constraint %I', r.conname);
  end loop;
  for r in
    select i.relname from pg_index x
    join pg_class i on i.oid = x.indexrelid
    join pg_attribute a on a.attrelid = x.indrelid and a.attnum = x.indkey[0]
    where x.indrelid = 'public.commandes'::regclass and x.indisunique and not x.indisprimary
      and x.indnkeyatts = 1 and a.attname = 'ticket_num' and i.relname <> 'uq_commandes_ticket_actif'
  loop
    execute format('drop index public.%I', r.relname);
  end loop;
end $$;
create unique index if not exists uq_commandes_ticket_actif
  on public.commandes (ticket_num) where statut not in ('annule', 'annulee');
create index if not exists idx_commandes_creneau_statut on public.commandes (creneau_id, statut);
create index if not exists idx_commandes_client         on public.commandes (client_id);
create index if not exists idx_commandes_panier         on public.commandes (panier_id);
create index if not exists idx_commandes_statut         on public.commandes (statut);

-- 2.d Une seule caisse ouverte par vendeur : les doublons les plus anciens sont fermés
update public.caisses_vendeurs c
set statut = 'cloturee', heure_cloture = now(), cloturee_par = 'migration',
    justification_ecart = coalesce(c.justification_ecart, 'Doublon fermé automatiquement lors de la mise à jour')
where c.statut = 'ouverte'
  and exists (select 1 from public.caisses_vendeurs d
              where d.vendeur_email = c.vendeur_email and d.statut = 'ouverte'
                and (d.created_at, d.id) > (c.created_at, c.id));
create unique index if not exists uq_caisse_ouverte_par_vendeur
  on public.caisses_vendeurs (vendeur_email) where statut = 'ouverte';

-- 2.e Tarifs et jours de départ, uniquement si les tables sont vides
insert into public.tarifs (categorie, nom, prix_cents, acompte_cents)
select v.* from (values ('A', 'Catégorie A', 38000, 10000),
                        ('B', 'Catégorie B', 40000, 10000),
                        ('C', 'Catégorie C', 42000, 10000)) v
where not exists (select 1 from public.tarifs);
update public.tarifs set acompte_cents = 10000 where coalesce(acompte_cents, 0) = 0;

update public.profiles p set email = u.email
from auth.users u where u.id = p.id and p.email is distinct from u.email;

-- ----------------------------------------------------------------------------
-- 3. OUTILS DE CONTRÔLE DES DROITS
-- ----------------------------------------------------------------------------
create or replace function public.a_role(variadic p_roles text[])
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = any (p_roles));
$$;

create or replace function public.est_staff()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.a_role('vendeur', 'admin_site', 'admin_global');
$$;

create or replace function public.exiger_role(variadic p_roles text[])
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.a_role(variadic p_roles) then
    raise exception 'Vous n''avez pas les droits pour cette action.' using errcode = '42501';
  end if;
end $$;

create or replace function public.mon_email()
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select email from auth.users where id = auth.uid()), 'systeme@auto');
$$;

create or replace function public.journaliser(p_action text, p_entite text, p_details jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.action_logs (user_email, action_type, entity_type, details)
  values (public.mon_email(), upper(p_action), upper(p_entite), p_details);
$$;

-- Nouveau compte : un profil client est créé, et l'email du profil suit celui du compte
create or replace function public.synchroniser_profil()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, email, role) values (new.id, new.email, 'client')
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
drop trigger if exists trg_synchroniser_profil on auth.users;
create trigger trg_synchroniser_profil after insert or update of email on auth.users
  for each row execute function public.synchroniser_profil();
insert into public.profiles (id, email, role)
select u.id, u.email, 'client' from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

create view public.view_profiles_admin with (security_invoker = true) as
  select id, email, role, created_at from public.profiles;

-- ----------------------------------------------------------------------------
-- 4. PAIEMENTS ET STATUTS : une seule source de vérité, la table comptabilite
-- ----------------------------------------------------------------------------
create or replace function public.statut_selon_paiement(p_statut text, p_paye integer, p_total integer)
returns text language sql immutable as $$
  select case
    when p_statut in ('disponible', 'brouillon', 'annule', 'annulee', 'bouclee') then p_statut
    when coalesce(p_paye, 0) <= 0                    then 'en_attente'
    when coalesce(p_paye, 0) < coalesce(p_total, 0)  then 'acompte_paye'
    else 'paye_integralement'
  end;
$$;

create or replace function public.maj_statut_commande()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT'
     or new.montant_paye_cents  is distinct from old.montant_paye_cents
     or new.montant_total_cents is distinct from old.montant_total_cents
     or new.statut              is distinct from old.statut then
    new.statut := public.statut_selon_paiement(new.statut, new.montant_paye_cents, new.montant_total_cents);
    -- Une place payée, même en partie, ne peut plus expirer
    if coalesce(new.montant_paye_cents, 0) > 0 then new.expire_le := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_maj_statut_commande on public.commandes;
create trigger trg_maj_statut_commande before insert or update on public.commandes
  for each row execute function public.maj_statut_commande();

create or replace function public.sync_commande_montant_paye()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  foreach v_id in array array_remove(array[
      case when tg_op <> 'INSERT' then old.commande_id end,
      case when tg_op <> 'DELETE' then new.commande_id end], null)
  loop
    update public.commandes c
    set (montant_paye_cents, sources_paiement) = (
      select coalesce(sum(m.montant_cents), 0),
             coalesce(array_agg(distinct m.moyen_paiement) filter (where m.type_mouvement = 'encaissement'), '{}')
      from public.comptabilite m where m.commande_id = v_id)
    where c.id = v_id;
  end loop;
  return null;
end $$;
drop trigger if exists trg_sync_commande_montant_paye on public.comptabilite;
create trigger trg_sync_commande_montant_paye after insert or update or delete on public.comptabilite
  for each row execute function public.sync_commande_montant_paye();

update public.commandes c set sources_paiement = s.sources
from (select commande_id, array_agg(distinct moyen_paiement) as sources from public.comptabilite
      where type_mouvement = 'encaissement' and commande_id is not null group by commande_id) s
where s.commande_id = c.id and c.sources_paiement is distinct from s.sources;

-- Rattrapage : montants et statuts des dossiers qui ont un historique de paiement
update public.commandes c
set montant_paye_cents = s.net,
    statut = public.statut_selon_paiement(c.statut, s.net, c.montant_total_cents)
from (select commande_id, sum(montant_cents)::integer as net
      from public.comptabilite where commande_id is not null group by commande_id) s
where s.commande_id = c.id
  and c.statut in ('en_attente', 'acompte_paye', 'paye_integralement')
  and (c.montant_paye_cents is distinct from s.net
       or c.statut <> public.statut_selon_paiement(c.statut, s.net, c.montant_total_cents));

-- ----------------------------------------------------------------------------
-- 5. DROITS D'ACCÈS (RLS)
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles', 'jours_fete', 'tarifs', 'creneaux_horaires', 'commandes', 'caisses_vendeurs',
                           'comptabilite', 'comptages_caisse', 'action_logs', 'sms_logs', 'chat_messages',
                           'push_subscriptions', 'parametres', 'paiements_stripe',
                           'sites_abattoir', 'agneaux', 'historique_paiements']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on public.%I from anon, authenticated', t);
      execute format('grant all on public.%I to service_role', t);
    end if;
  end loop;
  -- Anciennes tables : lecture seule pour l'équipe
  foreach t in array array['sites_abattoir', 'agneaux', 'historique_paiements'] loop
    if to_regclass('public.' || t) is not null then
      execute format('grant select on public.%I to authenticated', t);
      execute format('create policy lecture_staff on public.%I for select to authenticated using (public.est_staff())', t);
    end if;
  end loop;
end $$;
revoke all on public.view_profiles_admin from anon, authenticated;
grant select on public.view_profiles_admin to authenticated;

-- Informations publiques du site
grant select on public.parametres, public.tarifs, public.jours_fete to anon, authenticated;
create policy lecture_publique on public.parametres for select using (true);
create policy lecture_publique on public.tarifs     for select using (true);
create policy lecture_publique on public.jours_fete for select using (true);

grant update (ventes_ouvertes, date_ouverture, titre_evenement, duree_panier_minutes, max_places_client, adresse,
              telephone, email_contact, horaires, date_choix_agneau, annees_experience, rappels_actifs,
              mentions_legales, conditions_vente, confidentialite) on public.parametres to authenticated;
create policy modification_admin on public.parametres for update to authenticated
  using (public.a_role('admin_global')) with check (public.a_role('admin_global'));

grant insert, update, delete on public.tarifs to authenticated;
create policy gestion_admin on public.tarifs for all to authenticated
  using (public.a_role('admin_global')) with check (public.a_role('admin_global'));

grant insert, delete on public.jours_fete to authenticated;
create policy ajout_admin on public.jours_fete for insert to authenticated
  with check (public.a_role('admin_site', 'admin_global'));
create policy suppression_admin on public.jours_fete for delete to authenticated
  using (public.a_role('admin_site', 'admin_global')
         and not exists (select 1 from public.creneaux_horaires c where c.date = date_fete));

grant select, insert, update on public.creneaux_horaires to authenticated;
create policy lecture_connectes on public.creneaux_horaires for select to authenticated using (true);
create policy ajout_admin on public.creneaux_horaires for insert to authenticated
  with check (public.a_role('admin_site', 'admin_global'));
create policy modification_admin on public.creneaux_horaires for update to authenticated
  using (public.a_role('admin_site', 'admin_global')) with check (public.a_role('admin_site', 'admin_global'));

-- Commandes : le client voit les siennes ; l'équipe voit tout et ne corrige que les coordonnées
grant select on public.commandes to authenticated;
grant update (contact_first_name, contact_last_name, contact_phone, contact_email, sacrifice_name, note_interne)
  on public.commandes to authenticated;
create policy lecture on public.commandes for select to authenticated
  using (client_id = auth.uid() or public.est_staff());
create policy modification_staff on public.commandes for update to authenticated
  using (public.est_staff()) with check (public.est_staff());

grant select on public.comptabilite, public.caisses_vendeurs, public.comptages_caisse, public.paiements_stripe to authenticated;
create policy lecture_staff on public.comptabilite     for select to authenticated using (public.est_staff());
create policy lecture_staff on public.caisses_vendeurs for select to authenticated
  using (public.a_role('admin_global') or (public.est_staff() and vendeur_email = public.mon_email()));
create policy lecture_admin on public.comptages_caisse for select to authenticated using (public.a_role('admin_global'));
create policy lecture_staff on public.paiements_stripe for select to authenticated using (public.est_staff());

grant select on public.profiles to authenticated;
create policy lecture on public.profiles for select to authenticated using (id = auth.uid() or public.est_staff());

grant select, insert on public.action_logs to authenticated;
create policy lecture_admin on public.action_logs for select to authenticated using (public.a_role('admin_global'));
create policy ajout_staff on public.action_logs for insert to authenticated
  with check (public.est_staff() and user_email = public.mon_email());

grant select on public.sms_logs to authenticated;
create policy lecture_admin on public.sms_logs for select to authenticated using (public.a_role('admin_site', 'admin_global'));

grant select, insert on public.chat_messages to authenticated;
create policy lecture on public.chat_messages for select to authenticated
  using (public.est_staff() and (recipient_id is null or recipient_id = auth.uid() or user_id = auth.uid()));
create policy ajout on public.chat_messages for insert to authenticated
  with check (public.est_staff() and user_id = auth.uid() and user_email = public.mon_email());

grant select, insert, update, delete on public.push_subscriptions to authenticated;
create policy mes_abonnements on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 6. FONCTIONS MÉTIER
-- ----------------------------------------------------------------------------
-- Les anciennes versions sont supprimées, quelles que soient leurs signatures
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as signature from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname in ('nettoyer_paniers_expires', 'get_creneaux_public', 'reserver_ticket_panier',
                        'reserver_prochain_ticket', 'assigner_liste_tickets', 'assigner_ticket_stock',
                        'retirer_ticket_stock', 'supprimer_creneau_safe', 'transferer_historique_comptabilite',
                        'cloturer_caisses_urgence', 'reset_application_data',
                        'panier_ajouter', 'panier_retirer', 'guichet_reserver', 'changer_place', 'deplacer_stock',
                        'decaler_jours', 'supprimer_creneau', 'annuler_commande', 'changer_tarif', 'encaisser',
                        'annuler_encaissement', 'ouvrir_caisse', 'theorique_caisse', 'cloturer_caisse',
                        'mouvement_caisse', 'compter_caisse', 'boucler', 'annuler_bouclage', 'changer_etape',
                        'changer_role', 'preparer_paiement_web', 'preparer_paiement_guichet',
                        'confirmer_paiement_stripe', 'enregistrer_remboursement_stripe', 'occupation_creneaux')
  loop
    execute format('drop function %s', r.signature);
  end loop;
end $$;

-- 6.1 Stock ------------------------------------------------------------------
create or replace function public.vider_commande(p_ids uuid[])
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.commandes set
    statut = 'disponible', client_id = null, panier_id = null, expire_le = null, reserve_le = null,
    contact_first_name = null, contact_last_name = null, contact_phone = null, contact_email = null,
    sacrifice_name = null, categorie = null, montant_total_cents = 0, montant_paye_cents = 0, acompte_cents = 0,
    sources_paiement = '{}', numero_boucle = null, note_interne = null, stripe_ref = null, etape = null, etape_le = null, etape_par = null,
    rappel_envoye_le = null, billet_envoye_le = null
  where id = any (p_ids);
$$;

create function public.nettoyer_paniers_expires()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ids uuid[];
begin
  select array_agg(id) into v_ids from (
    select c.id from public.commandes c
    where c.statut = 'en_attente' and c.expire_le < now() and coalesce(c.montant_paye_cents, 0) = 0
      and not exists (select 1 from public.comptabilite m where m.commande_id = c.id)
    for update skip locked) x;
  if v_ids is null then return 0; end if;
  perform public.vider_commande(v_ids);
  return array_length(v_ids, 1);
end $$;

create function public.get_creneaux_public()
returns table (id uuid, date date, heure_debut time, heure_fin time, is_online boolean, places_restantes integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.date, c.heure_debut, c.heure_fin, true,
         (select count(*)::integer from public.commandes k
          where k.creneau_id = c.id
            and (k.statut = 'disponible'
                 or (k.statut = 'en_attente' and k.expire_le < now() and coalesce(k.montant_paye_cents, 0) = 0)))
  from public.creneaux_horaires c
  where coalesce(c.is_online, true)
  order by c.date, c.heure_debut;
$$;

-- Pour l'équipe : places en vente et places prises par créneau, sans limite de 1000 lignes
create function public.occupation_creneaux()
returns table (creneau_id uuid, en_stock integer, vendus integer)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  return query
    select k.creneau_id,
           count(*) filter (where k.statut = 'disponible')::integer,
           count(*) filter (where k.statut not in ('disponible', 'brouillon', 'annule', 'annulee'))::integer
    from public.commandes k where k.creneau_id is not null group by k.creneau_id;
end $$;

create function public.assigner_liste_tickets(p_ticket_nums integer[], p_creneau_id uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_pris integer[]; v_nb integer;
begin
  perform public.exiger_role('admin_site', 'admin_global');
  if not exists (select 1 from public.creneaux_horaires where id = p_creneau_id) then
    raise exception 'Créneau introuvable.';
  end if;
  if exists (select 1 from unnest(p_ticket_nums) n where n is null or n <= 0) then
    raise exception 'Numéro de ticket invalide.';
  end if;
  select array_agg(c.ticket_num order by c.ticket_num) into v_pris from public.commandes c
  where c.ticket_num = any (p_ticket_nums) and c.statut not in ('annule', 'annulee');
  if v_pris is not null then
    raise exception 'Tickets déjà utilisés : %', array_to_string(v_pris, ', ');
  end if;
  insert into public.commandes (ticket_num, creneau_id, statut)
  select distinct n, p_creneau_id, 'disponible' from unnest(p_ticket_nums) n;
  get diagnostics v_nb = row_count;
  return v_nb;
end $$;

create function public.assigner_ticket_stock(p_ticket_num integer, p_creneau_id uuid)
returns integer language sql security definer set search_path = public, pg_temp as $$
  select public.assigner_liste_tickets(array[p_ticket_num], p_creneau_id);
$$;

create function public.retirer_ticket_stock(p_ticket_num integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.exiger_role('admin_site', 'admin_global');
  delete from public.commandes where ticket_num = p_ticket_num and statut = 'disponible';
  if not found then raise exception 'Le ticket #% n''est pas en stock libre.', p_ticket_num; end if;
end $$;

create function public.deplacer_stock(p_ticket_nums integer[], p_creneau_id uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_nb integer;
begin
  perform public.exiger_role('admin_site', 'admin_global');
  update public.commandes set creneau_id = p_creneau_id
  where ticket_num = any (p_ticket_nums) and statut = 'disponible';
  get diagnostics v_nb = row_count;
  if v_nb <> (select count(distinct n) from unnest(p_ticket_nums) n) then
    raise exception 'Un des tickets vient d''être vendu. Rechargez la liste.';
  end if;
  return v_nb;
end $$;

create function public.supprimer_creneau(p_creneau_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_nb integer;
begin
  perform public.exiger_role('admin_site', 'admin_global');
  perform 1 from public.creneaux_horaires where id = p_creneau_id for update;
  if not found then raise exception 'Créneau introuvable.'; end if;
  select count(*) into v_nb from public.commandes where creneau_id = p_creneau_id and statut not in ('disponible', 'annule', 'annulee');
  if v_nb > 0 then
    raise exception 'Impossible : % réservation(s) sur ce créneau. Déplacez-les d''abord.', v_nb;
  end if;
  delete from public.commandes where creneau_id = p_creneau_id and statut = 'disponible';
  update public.commandes set creneau_id = null where creneau_id = p_creneau_id;
  delete from public.creneaux_horaires where id = p_creneau_id;
  perform public.journaliser('SUPPRESSION', 'CRENEAU', jsonb_build_object('creneau', p_creneau_id));
end $$;

-- p_jours : [{"numero": 1, "date_fete": "2027-05-17"}, ...]. Tous les jours changent en une
-- seule opération à partir des anciennes dates : deux jours ne peuvent plus fusionner.
create function public.decaler_jours(p_jours jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.exiger_role('admin_site', 'admin_global');
  if exists (select 1 from jsonb_to_recordset(p_jours) as j(numero integer, date_fete date)
             where numero is null or date_fete is null) then
    raise exception 'Chaque jour doit avoir une date.';
  end if;
  if exists (
    select 1 from (
      select coalesce(n.date_fete, j.date_fete) as d from public.jours_fete j
      full join jsonb_to_recordset(p_jours) as n(numero integer, date_fete date) on n.numero = j.numero) t
    where d is not null group by d having count(*) > 1) then
    raise exception 'Deux jours ne peuvent pas avoir la même date.';
  end if;

  update public.creneaux_horaires c set date = n.date_fete
  from public.jours_fete j
  join jsonb_to_recordset(p_jours) as n(numero integer, date_fete date) on n.numero = j.numero
  where c.date = j.date_fete and j.date_fete <> n.date_fete;

  -- Deux temps, au cas où la date des jours serait déclarée unique
  update public.jours_fete j set date_fete = n.date_fete + 100000
  from jsonb_to_recordset(p_jours) as n(numero integer, date_fete date) where n.numero = j.numero;
  update public.jours_fete j set date_fete = n.date_fete
  from jsonb_to_recordset(p_jours) as n(numero integer, date_fete date) where n.numero = j.numero;

  perform public.journaliser('MODIFICATION', 'DATES', p_jours);
end $$;

-- 6.2 Panier en ligne ----------------------------------------------------------
create function public.panier_ajouter(p_creneau_id uuid, p_categorie text, p_prenom text, p_nom text, p_tel text, p_sacrifice_name text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_client uuid := auth.uid();
  v_param  public.parametres;
  v_tarif  public.tarifs;
  v_cmd    public.commandes;
  v_panier uuid; v_expire timestamptz; v_nb integer;
begin
  if v_client is null then raise exception 'Connectez-vous pour réserver.' using errcode = '42501'; end if;
  select * into v_param from public.parametres where id = 1;
  if not v_param.ventes_ouvertes and not public.a_role('admin_global') then
    raise exception 'Les réservations en ligne sont fermées.';
  end if;
  if coalesce(trim(p_prenom), '') = '' or coalesce(trim(p_nom), '') = '' or coalesce(trim(p_tel), '') = ''
     or coalesce(trim(p_sacrifice_name), '') = '' then
    raise exception 'Tous les champs sont obligatoires.';
  end if;
  select * into v_tarif from public.tarifs where categorie = p_categorie;
  if not found then raise exception 'Catégorie inconnue.'; end if;
  if not exists (select 1 from public.creneaux_horaires where id = p_creneau_id and coalesce(is_online, true)) then
    raise exception 'Ce créneau n''est pas ouvert en ligne.';
  end if;

  -- Un seul ajout à la fois pour un même client
  perform pg_advisory_xact_lock(hashtext('panier:' || v_client::text));
  perform public.nettoyer_paniers_expires();

  select count(*) into v_nb from public.commandes
  where client_id = v_client and statut not in ('disponible', 'annule', 'annulee');
  if v_nb >= v_param.max_places_client then
    raise exception 'Vous avez atteint le maximum de % places par compte. Contactez-nous pour en réserver plus.', v_param.max_places_client;
  end if;

  select panier_id, expire_le into v_panier, v_expire from public.commandes
  where client_id = v_client and statut = 'en_attente' and expire_le > now() order by expire_le limit 1;
  if v_panier is null then
    v_panier := gen_random_uuid();
    v_expire := now() + make_interval(mins => v_param.duree_panier_minutes);
  end if;

  select * into v_cmd from public.commandes
  where creneau_id = p_creneau_id and statut = 'disponible'
  order by ticket_num limit 1 for update skip locked;
  if not found then raise exception 'Ce créneau vient d''être complet. Choisissez-en un autre.'; end if;

  update public.commandes set
    statut = 'en_attente', client_id = v_client, panier_id = v_panier, expire_le = v_expire, reserve_le = now(),
    contact_first_name = trim(p_prenom), contact_last_name = trim(p_nom), contact_phone = trim(p_tel),
    contact_email = public.mon_email(), sacrifice_name = trim(p_sacrifice_name), categorie = v_tarif.categorie,
    montant_total_cents = v_tarif.prix_cents, acompte_cents = least(v_tarif.acompte_cents, v_tarif.prix_cents), montant_paye_cents = 0
  where id = v_cmd.id returning * into v_cmd;

  return jsonb_build_object('id', v_cmd.id, 'ticket_num', v_cmd.ticket_num, 'panier_id', v_panier, 'expire_le', v_expire,
                            'acompte_cents', v_cmd.acompte_cents, 'montant_total_cents', v_cmd.montant_total_cents);
end $$;

create function public.panier_retirer(p_commande_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from public.commandes
  where id = p_commande_id and client_id = auth.uid() and statut = 'en_attente'
    and expire_le is not null and coalesce(montant_paye_cents, 0) = 0 for update;
  if not found then raise exception 'Cette place n''est plus dans votre panier.'; end if;
  perform public.vider_commande(array[p_commande_id]);
end $$;

-- 6.3 Dossiers au guichet --------------------------------------------------------
create function public.guichet_reserver(p_creneau_id uuid, p_categorie text, p_prenom text, p_nom text, p_tel text, p_email text, p_sacrifice_name text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_tarif public.tarifs; v_id uuid; v_num integer;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  if coalesce(trim(p_nom), '') = '' or coalesce(trim(p_tel), '') = '' or coalesce(trim(p_sacrifice_name), '') = '' then
    raise exception 'Nom, téléphone et nom du sacrifice sont obligatoires.';
  end if;
  select * into v_tarif from public.tarifs where categorie = p_categorie;
  if not found then raise exception 'Catégorie inconnue.'; end if;
  perform public.nettoyer_paniers_expires();
  select id, ticket_num into v_id, v_num from public.commandes
  where creneau_id = p_creneau_id and statut = 'disponible' order by ticket_num limit 1 for update skip locked;
  if not found then raise exception 'Plus aucun ticket libre sur ce créneau.'; end if;
  update public.commandes set
    statut = 'en_attente', expire_le = null, reserve_le = now(), contact_first_name = trim(p_prenom), contact_last_name = trim(p_nom),
    contact_phone = trim(p_tel), contact_email = nullif(trim(p_email), ''), sacrifice_name = trim(p_sacrifice_name),
    categorie = v_tarif.categorie, montant_total_cents = v_tarif.prix_cents, acompte_cents = 0, montant_paye_cents = 0
  where id = v_id;
  perform public.journaliser('CREATION', 'COMMANDE', jsonb_build_object('ticket', v_num, 'source', 'guichet', 'client', trim(p_prenom || ' ' || p_nom)));
  return v_id;
end $$;

-- Change la catégorie (prix du tarif) ou, pour un administrateur, fixe un prix particulier
create function public.changer_tarif(p_commande_id uuid, p_categorie text, p_prix_cents integer default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_cmd public.commandes; v_prix integer;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  select * into v_cmd from public.commandes where id = p_commande_id for update;
  if not found or v_cmd.statut in ('disponible', 'annule', 'annulee') then raise exception 'Dossier introuvable ou annulé.'; end if;
  if v_cmd.statut = 'bouclee' then raise exception 'Dossier déjà bouclé : annulez d''abord le bouclage.'; end if;
  select prix_cents into v_prix from public.tarifs where categorie = p_categorie;
  if not found then raise exception 'Catégorie inconnue.'; end if;
  if p_prix_cents is not null and p_prix_cents <> v_prix then
    perform public.exiger_role('admin_site', 'admin_global');
    if p_prix_cents < 0 then raise exception 'Le prix ne peut pas être négatif.'; end if;
    v_prix := p_prix_cents;
  end if;
  if v_cmd.categorie is not distinct from p_categorie and v_cmd.montant_total_cents = v_prix then return; end if;
  update public.commandes set categorie = p_categorie, montant_total_cents = v_prix where id = p_commande_id;
  perform public.journaliser('MODIFICATION', 'COMMANDE', jsonb_build_object('ticket', v_cmd.ticket_num, 'action', 'Changement de tarif',
    'ancienne_categorie', v_cmd.categorie, 'nouvelle_categorie', p_categorie,
    'ancien_prix', v_cmd.montant_total_cents / 100.0, 'nouveau_prix', v_prix / 100.0));
end $$;

-- Déplace un client vers un ticket libre, avec ses paiements, en une seule opération.
-- La destination est soit un ticket précis, soit un créneau (premier ticket libre).
create function public.changer_place(p_source_id uuid, p_dest_ticket integer default null, p_dest_creneau uuid default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.commandes; d public.commandes; v_nb integer;
begin
  perform public.exiger_role('admin_site', 'admin_global');
  perform public.nettoyer_paniers_expires();
  select * into s from public.commandes where id = p_source_id for update;
  if not found or s.statut in ('disponible', 'brouillon', 'annule', 'annulee') then raise exception 'Le ticket de départ n''est pas une réservation.'; end if;
  if s.statut = 'bouclee' then raise exception 'Impossible de déplacer un ticket bouclé.'; end if;
  if s.statut = 'en_attente' and s.expire_le is not null then
    raise exception 'Ce client est en train de payer en ligne. Réessayez dans quelques minutes.';
  end if;

  if p_dest_ticket is not null then
    select * into d from public.commandes where ticket_num = p_dest_ticket and statut = 'disponible' for update;
    if not found then raise exception 'Le ticket #% n''est pas libre.', p_dest_ticket; end if;
  else
    select * into d from public.commandes where creneau_id = p_dest_creneau and statut = 'disponible'
    order by ticket_num limit 1 for update skip locked;
    if not found then raise exception 'Plus aucun ticket libre sur ce créneau.'; end if;
  end if;

  update public.commandes set
    statut = s.statut, client_id = s.client_id, panier_id = s.panier_id, reserve_le = s.reserve_le,
    contact_first_name = s.contact_first_name, contact_last_name = s.contact_last_name,
    contact_phone = s.contact_phone, contact_email = s.contact_email, sacrifice_name = s.sacrifice_name,
    categorie = s.categorie, montant_total_cents = s.montant_total_cents, montant_paye_cents = s.montant_paye_cents,
    acompte_cents = s.acompte_cents, stripe_ref = s.stripe_ref,
    note_interne = concat_ws(' ', format('[Transféré du ticket #%s]', s.ticket_num), s.note_interne)
  where id = d.id;
  update public.comptabilite set commande_id = d.id, ticket_num = d.ticket_num where commande_id = s.id;
  get diagnostics v_nb = row_count;
  update public.paiements_stripe set lignes = (
      select jsonb_agg(case when l ->> 'commande_id' = s.id::text then jsonb_set(l, '{commande_id}', to_jsonb(d.id)) else l end)
      from jsonb_array_elements(lignes) l)
  where statut = 'en_cours' and lignes @> jsonb_build_array(jsonb_build_object('commande_id', s.id));
  perform public.vider_commande(array[s.id]);

  perform public.journaliser('MODIFICATION', 'SWITCH_TICKET', jsonb_build_object('ticket_source', s.ticket_num, 'ticket_dest', d.ticket_num,
    'client', concat_ws(' ', s.contact_first_name, s.contact_last_name), 'nb_transactions_transferees', v_nb));
  return jsonb_build_object('id', d.id, 'ticket_num', d.ticket_num);
end $$;

-- Annule un dossier sans rien effacer. Les encaissements restent dans la comptabilité.
create function public.annuler_commande(p_commande_id uuid, p_motif text, p_remettre_en_stock boolean default true)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.commandes;
begin
  perform public.exiger_role('admin_site', 'admin_global');
  if coalesce(trim(p_motif), '') = '' then raise exception 'Le motif est obligatoire.'; end if;
  select * into c from public.commandes where id = p_commande_id for update;
  if not found or c.statut in ('disponible', 'annule', 'annulee') then raise exception 'Ce dossier ne peut pas être annulé.'; end if;
  if c.statut = 'bouclee' then raise exception 'Dossier bouclé : annulez d''abord le bouclage.'; end if;
  update public.commandes set statut = 'annule', expire_le = null,
    note_interne = concat_ws(' ', note_interne, format('[Annulé : %s]', trim(p_motif))) where id = c.id;
  if p_remettre_en_stock and c.creneau_id is not null then
    insert into public.commandes (ticket_num, creneau_id, statut) values (c.ticket_num, c.creneau_id, 'disponible');
  end if;
  perform public.journaliser('ANNULATION', 'COMMANDE', jsonb_build_object('ticket', c.ticket_num, 'motif', trim(p_motif),
    'remis_en_stock', p_remettre_en_stock, 'deja_paye', coalesce(c.montant_paye_cents, 0) / 100.0));
end $$;

-- 6.4 Caisse -----------------------------------------------------------------------
create or replace function public.ma_caisse_ouverte()
returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  select id into v_id from public.caisses_vendeurs where vendeur_email = public.mon_email() and statut = 'ouverte';
  if v_id is null then raise exception 'Ouvrez votre caisse d''abord.'; end if;
  return v_id;
end $$;

create or replace function public.calcul_caisse(p_caisse_id uuid)
returns table (especes integer, cb integer, stripe integer, nb_encaissements integer)
language sql stable security definer set search_path = public, pg_temp as $$
  -- Le fond est compté une seule fois : par son mouvement s'il existe, sinon par la caisse
  select
    (coalesce(sum(m.montant_cents) filter (where m.moyen_paiement = 'especes'), 0)
     + case when count(*) filter (where m.type_mouvement = 'fond_caisse') = 0
            then coalesce(max(c.fond_caisse_initial_cents), 0) else 0 end)::integer,
    coalesce(sum(m.montant_cents) filter (where m.moyen_paiement = 'cb'), 0)::integer,
    coalesce(sum(m.montant_cents) filter (where m.moyen_paiement in ('stripe_web', 'stripe_guichet')), 0)::integer,
    (count(*) filter (where m.type_mouvement = 'encaissement'))::integer
  from public.caisses_vendeurs c left join public.comptabilite m on m.caisse_id = c.id
  where c.id = p_caisse_id;
$$;

create function public.theorique_caisse(p_caisse_id uuid)
returns table (especes integer, cb integer, stripe integer, nb_encaissements integer)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.a_role('admin_global') and not exists (
    select 1 from public.caisses_vendeurs where id = p_caisse_id and vendeur_email = public.mon_email() and public.est_staff()) then
    raise exception 'Cette caisse n''est pas la vôtre.' using errcode = '42501';
  end if;
  return query select * from public.calcul_caisse(p_caisse_id);
end $$;

create function public.ouvrir_caisse(p_fond_cents integer)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  if p_fond_cents is null or p_fond_cents < 0 then raise exception 'Fond de caisse invalide.'; end if;
  perform pg_advisory_xact_lock(hashtext('caisse:' || public.mon_email()));
  select id into v_id from public.caisses_vendeurs where vendeur_email = public.mon_email() and statut = 'ouverte';
  if v_id is not null then return v_id; end if;
  insert into public.caisses_vendeurs (vendeur_email, fond_caisse_initial_cents, statut)
  values (public.mon_email(), p_fond_cents, 'ouverte') returning id into v_id;
  if p_fond_cents > 0 then
    insert into public.comptabilite (type_mouvement, montant_cents, moyen_paiement, caisse_id, operateur_id, operateur_email, notes)
    values ('fond_caisse', p_fond_cents, 'especes', v_id, auth.uid(), public.mon_email(), 'Fond de caisse déclaré à l''ouverture');
  end if;
  perform public.journaliser('CREATION', 'CAISSE', jsonb_build_object('action', 'Ouverture de caisse', 'fond_initial', p_fond_cents / 100.0));
  return v_id;
end $$;

create function public.encaisser(p_commande_id uuid, p_montant_cents integer, p_moyen text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.commandes; v_caisse uuid; v_reste integer;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  if p_moyen not in ('especes', 'cb') then raise exception 'Moyen de paiement non accepté ici.'; end if;
  if coalesce(p_montant_cents, 0) <= 0 then raise exception 'Le montant doit être supérieur à zéro.'; end if;
  v_caisse := public.ma_caisse_ouverte();
  select * into c from public.commandes where id = p_commande_id for update;
  if not found or c.statut in ('disponible', 'brouillon', 'annule', 'annulee') then raise exception 'Ce ticket n''a pas de réservation active.'; end if;
  v_reste := coalesce(c.montant_total_cents, 0) - coalesce(c.montant_paye_cents, 0);
  if p_montant_cents > v_reste then
    raise exception 'Montant trop élevé : il reste % € à payer.', to_char(greatest(v_reste, 0) / 100.0, 'FM999990.00');
  end if;
  insert into public.comptabilite (type_mouvement, montant_cents, moyen_paiement, commande_id, ticket_num, caisse_id, operateur_id, operateur_email, notes)
  values ('encaissement', p_montant_cents, p_moyen, c.id, c.ticket_num, v_caisse, auth.uid(), public.mon_email(),
          concat_ws(' ', 'Encaissement guichet :', c.sacrifice_name));
  perform public.journaliser('CREATION', 'CAISSE', jsonb_build_object('ticket', c.ticket_num, 'montant_encaisse', p_montant_cents / 100.0, 'moyen', p_moyen));
end $$;

create function public.annuler_encaissement(p_mouvement_id uuid, p_motif text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.comptabilite; v_caisse uuid; v_statut text;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  if coalesce(trim(p_motif), '') = '' then raise exception 'Le motif est obligatoire.'; end if;
  v_caisse := public.ma_caisse_ouverte();
  select * into m from public.comptabilite where id = p_mouvement_id for update;
  if not found or m.type_mouvement <> 'encaissement' then raise exception 'Encaissement introuvable.'; end if;
  if m.moyen_paiement not in ('especes', 'cb') then
    raise exception 'Un paiement Stripe se rembourse depuis Stripe. La comptabilité se met à jour toute seule ensuite.';
  end if;
  if exists (select 1 from public.comptabilite where reference_externe = 'cancel_' || m.id) then
    raise exception 'Cet encaissement a déjà été annulé.';
  end if;
  select statut into v_statut from public.commandes where id = m.commande_id for update;
  if v_statut = 'bouclee' then raise exception 'Dossier bouclé : annulez d''abord le bouclage.'; end if;
  insert into public.comptabilite (type_mouvement, montant_cents, moyen_paiement, commande_id, ticket_num, caisse_id, operateur_id, operateur_email, reference_externe, motif, notes)
  values ('annulation', -m.montant_cents, m.moyen_paiement, m.commande_id, m.ticket_num, v_caisse, auth.uid(), public.mon_email(),
          'cancel_' || m.id, trim(p_motif), 'Annulation de l''encaissement du ' || to_char(m.created_at at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI'));
  perform public.journaliser('SUPPRESSION', 'CAISSE', jsonb_build_object('ticket', m.ticket_num, 'montant_annule', m.montant_cents / 100.0, 'motif', trim(p_motif)));
end $$;

create function public.mouvement_caisse(p_type text, p_montant_cents integer, p_motif text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_caisse uuid; v_especes integer;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  if p_type not in ('ajout_caisse', 'retrait_caisse') then raise exception 'Type de mouvement inconnu.'; end if;
  if coalesce(p_montant_cents, 0) <= 0 then raise exception 'Le montant doit être supérieur à zéro.'; end if;
  if coalesce(trim(p_motif), '') = '' then raise exception 'Le motif est obligatoire.'; end if;
  v_caisse := public.ma_caisse_ouverte();
  perform 1 from public.caisses_vendeurs where id = v_caisse for update;
  if p_type = 'retrait_caisse' then
    select especes into v_especes from public.calcul_caisse(v_caisse);
    if p_montant_cents > v_especes then raise exception 'Il n''y a pas assez d''espèces dans la caisse.'; end if;
  end if;
  insert into public.comptabilite (type_mouvement, montant_cents, moyen_paiement, caisse_id, operateur_id, operateur_email, motif)
  values (p_type, case when p_type = 'retrait_caisse' then -p_montant_cents else p_montant_cents end, 'especes', v_caisse, auth.uid(), public.mon_email(), trim(p_motif));
  perform public.journaliser('CREATION', 'CAISSE', jsonb_build_object('action', p_type, 'montant', p_montant_cents / 100.0, 'motif', trim(p_motif)));
end $$;

create function public.cloturer_caisse(p_reel_especes_cents integer, p_reel_cb_cents integer, p_justification text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_caisse uuid; t record; v_ee integer; v_ec integer;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  if p_reel_especes_cents is null or p_reel_cb_cents is null or p_reel_especes_cents < 0 or p_reel_cb_cents < 0 then
    raise exception 'Saisissez les montants comptés.';
  end if;
  v_caisse := public.ma_caisse_ouverte();
  perform 1 from public.caisses_vendeurs where id = v_caisse for update;
  select * into t from public.calcul_caisse(v_caisse);
  v_ee := p_reel_especes_cents - t.especes;
  v_ec := p_reel_cb_cents - t.cb;
  if (v_ee <> 0 or v_ec <> 0) and coalesce(trim(p_justification), '') = '' then
    raise exception 'Un écart a été détecté : une justification est obligatoire.';
  end if;
  update public.caisses_vendeurs set
    statut = 'cloturee', heure_cloture = now(), cloturee_par = public.mon_email(),
    total_theorique_especes_cents = t.especes, total_theorique_cb_cents = t.cb,
    total_reel_especes_cents = p_reel_especes_cents, total_reel_cb_cents = p_reel_cb_cents,
    ecart_especes_cents = v_ee, ecart_cb_cents = v_ec, justification_ecart = nullif(trim(p_justification), '')
  where id = v_caisse;
  perform public.journaliser('MODIFICATION', 'CAISSE', jsonb_build_object('action', 'Clôture de caisse', 'ecart_especes', v_ee / 100.0, 'ecart_cb', v_ec / 100.0, 'justification', p_justification));
  return jsonb_build_object('ecart_especes_cents', v_ee, 'ecart_cb_cents', v_ec);
end $$;

create function public.cloturer_caisses_urgence(p_caisse_ids uuid[])
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_nb integer;
begin
  perform public.exiger_role('admin_global');
  update public.caisses_vendeurs c set
    statut = 'cloturee', heure_cloture = now(), cloturee_par = public.mon_email(),
    total_theorique_especes_cents = (select t.especes from public.calcul_caisse(c.id) t),
    total_theorique_cb_cents = (select t.cb from public.calcul_caisse(c.id) t),
    justification_ecart = 'Clôture forcée par ' || public.mon_email() || ', sans comptage'
  where c.id = any (p_caisse_ids) and c.statut = 'ouverte';
  get diagnostics v_nb = row_count;
  if v_nb > 0 then
    perform public.journaliser('MODIFICATION', 'CAISSE', jsonb_build_object('action', 'Clôture forcée', 'caisses', to_jsonb(p_caisse_ids)));
  end if;
  return v_nb;
end $$;

create function public.compter_caisse(p_caisse_id uuid, p_reel_especes_cents integer, p_reel_cb_cents integer, p_commentaire text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; v_email text; v_ecart boolean;
begin
  perform public.exiger_role('admin_global');
  if p_reel_especes_cents is null and p_reel_cb_cents is null then raise exception 'Saisissez au moins un montant.'; end if;
  select vendeur_email into v_email from public.caisses_vendeurs where id = p_caisse_id;
  if not found then raise exception 'Caisse introuvable.'; end if;
  select * into t from public.calcul_caisse(p_caisse_id);
  v_ecart := coalesce(p_reel_especes_cents, t.especes) <> t.especes or coalesce(p_reel_cb_cents, t.cb) <> t.cb;
  insert into public.comptages_caisse (caisse_id, vendeur_email, declencheur_email, theorique_especes_cents, theorique_cb_cents,
    theorique_stripe_cents, reel_especes_cents, reel_cb_cents, ecart_especes_cents, ecart_cb_cents, commentaire, statut)
  values (p_caisse_id, v_email, public.mon_email(), t.especes, t.cb, t.stripe, p_reel_especes_cents, p_reel_cb_cents,
    p_reel_especes_cents - t.especes, p_reel_cb_cents - t.cb, nullif(trim(p_commentaire), ''),
    case when v_ecart then 'ecart_signale' else 'valide' end);
  return v_ecart;
end $$;

-- 6.5 Bouclage et jour J --------------------------------------------------------------
create function public.boucler(p_commande_id uuid, p_numero_boucle text default null)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.commandes; v_num text := nullif(upper(trim(p_numero_boucle)), ''); v_autre integer; v_boucles text;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  select * into c from public.commandes where id = p_commande_id for update;
  if not found or c.statut in ('disponible', 'brouillon', 'annule', 'annulee') then raise exception 'Ce ticket n''a pas de réservation active.'; end if;
  if coalesce(c.montant_total_cents, 0) - coalesce(c.montant_paye_cents, 0) > 0 or c.statut = 'en_attente' then
    raise exception 'Bouclage refusé : il reste % € à payer.', to_char((coalesce(c.montant_total_cents, 0) - coalesce(c.montant_paye_cents, 0)) / 100.0, 'FM999990.00');
  end if;
  if v_num is not null then
    perform pg_advisory_xact_lock(hashtext('boucle:' || v_num));
    select ticket_num into v_autre from public.commandes
    where statut = 'bouclee' and v_num = any (string_to_array(numero_boucle, ', ')) limit 1;
    if found then raise exception 'La boucle % est déjà attribuée au ticket #%.', v_num, v_autre; end if;
  end if;
  v_boucles := concat_ws(', ', nullif(c.numero_boucle, ''), v_num);
  update public.commandes set statut = 'bouclee', numero_boucle = nullif(v_boucles, '') where id = c.id;
  perform public.journaliser('MODIFICATION', 'BOUCLAGE', jsonb_build_object('ticket', c.ticket_num, 'boucle', coalesce(v_num, 'Aucune')));
  return v_boucles;
end $$;

create function public.annuler_bouclage(p_commande_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_num integer;
begin
  perform public.exiger_role('admin_site', 'admin_global');
  -- Le déclencheur remet le statut qui correspond aux paiements réellement reçus
  update public.commandes set statut = 'paye_integralement', numero_boucle = null, etape = null, etape_le = null, etape_par = null
  where id = p_commande_id and statut = 'bouclee' returning ticket_num into v_num;
  if not found then raise exception 'Ce dossier n''est pas bouclé.'; end if;
  perform public.journaliser('MODIFICATION', 'BOUCLAGE', jsonb_build_object('action', 'Annulation du bouclage', 'ticket', v_num));
end $$;

create function public.changer_etape(p_commande_id uuid, p_etape text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.commandes;
begin
  perform public.exiger_role('vendeur', 'admin_site', 'admin_global');
  if p_etape is not null and p_etape not in ('arrive', 'sacrifie', 'pret', 'remis') then raise exception 'Étape inconnue.'; end if;
  select * into c from public.commandes where id = p_commande_id for update;
  if not found or c.statut in ('disponible', 'brouillon', 'annule', 'annulee') then raise exception 'Ce ticket n''a pas de réservation active.'; end if;
  if p_etape in ('sacrifie', 'pret', 'remis') and c.statut <> 'bouclee' then raise exception 'L''agneau doit être bouclé avant cette étape.'; end if;
  if p_etape = 'remis' and coalesce(c.montant_paye_cents, 0) < coalesce(c.montant_total_cents, 0) then
    raise exception 'Le dossier n''est pas entièrement payé.';
  end if;
  update public.commandes set etape = p_etape, etape_le = case when p_etape is null then null else now() end,
    etape_par = case when p_etape is null then null else public.mon_email() end where id = c.id;
  perform public.journaliser('MODIFICATION', 'JOUR_J', jsonb_build_object('ticket', c.ticket_num, 'avant', c.etape, 'apres', p_etape));
end $$;

-- 6.6 Administration --------------------------------------------------------------------
create function public.changer_role(p_user_id uuid, p_role text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ancien text; v_email text;
begin
  perform public.exiger_role('admin_global');
  if p_role not in ('client', 'vendeur', 'admin_site', 'admin_global') then raise exception 'Rôle inconnu.'; end if;
  perform pg_advisory_xact_lock(hashtext('changer_role'));
  select role, email into v_ancien, v_email from public.profiles where id = p_user_id;
  if not found then raise exception 'Utilisateur introuvable.'; end if;
  if v_ancien = 'admin_global' and p_role <> 'admin_global'
     and (select count(*) from public.profiles where role = 'admin_global') <= 1 then
    raise exception 'Il doit rester au moins un administrateur global.';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
  perform public.journaliser('MODIFICATION', 'ROLE', jsonb_build_object('utilisateur', v_email, 'avant', v_ancien, 'apres', p_role));
end $$;

create function public.reset_application_data(p_confirmation text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_cmd integer; v_tx integer;
begin
  perform public.exiger_role('admin_global');
  if p_confirmation is distinct from 'RESET-CONFIRM' then raise exception 'Confirmation incorrecte.'; end if;
  if (select ventes_ouvertes from public.parametres where id = 1) then
    raise exception 'Fermez d''abord les ventes en ligne.';
  end if;
  select count(*) into v_cmd from public.commandes where statut <> 'disponible';
  select count(*) into v_tx from public.comptabilite;
  delete from public.comptabilite where true;
  delete from public.comptages_caisse where true;
  delete from public.caisses_vendeurs where true;
  delete from public.paiements_stripe where true;
  delete from public.commandes where true;
  delete from public.sms_logs where true;
  -- Le journal des actions est conservé : il garde la trace de cette remise à zéro
  perform public.journaliser('SUPPRESSION', 'SYSTEME', jsonb_build_object('action', 'Remise à zéro de la saison', 'commandes', v_cmd, 'mouvements', v_tx));
end $$;

-- 6.7 Stripe : réservé au serveur -----------------------------------------------------------
-- Contrôle le panier et le garde le temps du paiement (Stripe impose 30 minutes minimum)
create function public.preparer_paiement_web(p_client_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_panier uuid; v_lignes jsonb; v_total integer; v_expire timestamptz := now() + interval '40 minutes';
begin
  perform 1 from public.commandes
  where client_id = p_client_id and statut = 'en_attente' and expire_le > now() for update;
  select panier_id into v_panier from public.commandes
  where client_id = p_client_id and statut = 'en_attente' and expire_le > now() order by expire_le limit 1;
  if not found then raise exception 'Votre panier est vide ou a expiré.'; end if;
  update public.commandes set expire_le = v_expire
  where panier_id = v_panier and client_id = p_client_id and statut = 'en_attente';
  select jsonb_agg(jsonb_build_object('commande_id', id, 'montant_cents', acompte_cents) order by ticket_num), sum(acompte_cents)
  into v_lignes, v_total from public.commandes
  where panier_id = v_panier and client_id = p_client_id and statut = 'en_attente';
  if coalesce(v_total, 0) < 50 then raise exception 'Montant de l''acompte invalide.'; end if;
  return jsonb_build_object('panier_id', v_panier, 'lignes', v_lignes, 'montant_cents', v_total,
                            'nb', jsonb_array_length(v_lignes), 'expire_le', v_expire);
end $$;

create function public.preparer_paiement_guichet(p_vendeur_id uuid, p_commande_id uuid, p_montant_cents integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.commandes; v_email text; v_caisse uuid; v_reste integer;
begin
  select email into v_email from auth.users where id = p_vendeur_id;
  select id into v_caisse from public.caisses_vendeurs where vendeur_email = v_email and statut = 'ouverte';
  if v_caisse is null then raise exception 'Ouvrez votre caisse d''abord.'; end if;
  select * into c from public.commandes where id = p_commande_id;
  if not found or c.statut in ('disponible', 'brouillon', 'annule', 'annulee') then raise exception 'Ce ticket n''a pas de réservation active.'; end if;
  v_reste := coalesce(c.montant_total_cents, 0) - coalesce(c.montant_paye_cents, 0);
  if coalesce(p_montant_cents, 0) < 50 or p_montant_cents > v_reste then
    raise exception 'Montant invalide : il reste % € à payer.', to_char(greatest(v_reste, 0) / 100.0, 'FM999990.00');
  end if;
  return jsonb_build_object('caisse_id', v_caisse, 'cree_par', v_email, 'ticket_num', c.ticket_num,
    'sacrifice_name', c.sacrifice_name, 'email', c.contact_email, 'montant_cents', p_montant_cents,
    'lignes', jsonb_build_array(jsonb_build_object('commande_id', c.id, 'montant_cents', p_montant_cents)));
end $$;

-- Enregistre un paiement confirmé par Stripe. Peut être appelée plusieurs fois sans doublon.
create function public.confirmer_paiement_stripe(p_session_id text, p_montant_cents integer, p_payment_intent text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.paiements_stripe; l jsonb; c public.commandes; v_ok uuid[] := '{}'; v_orphelin integer := 0; v_montant integer;
begin
  select * into s from public.paiements_stripe where session_id = p_session_id for update;
  if not found then
    perform public.journaliser('PAIEMENT_ORPHELIN', 'STRIPE', jsonb_build_object('session', p_session_id, 'montant', p_montant_cents / 100.0, 'raison', 'session inconnue'));
    return jsonb_build_object('statut', 'inconnu', 'nouveau', false, 'commandes', '[]'::jsonb);
  end if;
  if s.statut in ('paye', 'a_verifier') then
    return jsonb_build_object('statut', s.statut, 'nouveau', false,
      'commandes', (select coalesce(jsonb_agg(distinct commande_id), '[]'::jsonb) from public.comptabilite
                    where reference_externe like p_session_id || '\_%' and type_mouvement = 'encaissement'));
  end if;
  if p_montant_cents <> s.montant_cents then
    raise exception 'Montant Stripe (%) différent du montant attendu (%).', p_montant_cents, s.montant_cents;
  end if;

  for l in select * from jsonb_array_elements(s.lignes) loop
    v_montant := (l ->> 'montant_cents')::integer;
    select * into c from public.commandes where id = (l ->> 'commande_id')::uuid for update;
    if not found or c.statut in ('disponible', 'brouillon', 'annule', 'annulee')
       or (s.origine = 'web' and c.client_id is distinct from s.client_id) then
      v_orphelin := v_orphelin + v_montant;
      continue;
    end if;
    insert into public.comptabilite (type_mouvement, montant_cents, moyen_paiement, commande_id, ticket_num, caisse_id,
                                     operateur_email, reference_externe, stripe_payment_intent, notes)
    values ('encaissement', v_montant, case s.origine when 'web' then 'stripe_web' else 'stripe_guichet' end, c.id, c.ticket_num,
            s.caisse_id, coalesce(s.cree_par, c.contact_email, 'stripe@auto'), p_session_id || '_' || c.id, p_payment_intent,
            concat_ws(' ', case s.origine when 'web' then 'Acompte en ligne :' else 'Lien Stripe du guichet :' end, c.sacrifice_name));
    update public.commandes set stripe_ref = p_session_id, expire_le = null where id = c.id;
    v_ok := v_ok || c.id;
  end loop;

  update public.paiements_stripe set statut = case when v_orphelin > 0 then 'a_verifier' else 'paye' end,
    payment_intent = p_payment_intent, paye_le = now() where session_id = p_session_id;
  if v_orphelin > 0 then
    perform public.journaliser('PAIEMENT_ORPHELIN', 'STRIPE', jsonb_build_object('session', p_session_id, 'montant', v_orphelin / 100.0,
      'raison', 'place libérée ou annulée avant le paiement : rembourser depuis Stripe ou réattribuer'));
  end if;
  return jsonb_build_object('statut', case when v_orphelin > 0 then 'a_verifier' else 'paye' end, 'nouveau', true, 'commandes', to_jsonb(v_ok));
end $$;

-- Un remboursement fait dans Stripe se retrouve dans la comptabilité
create function public.enregistrer_remboursement_stripe(p_refund_id text, p_payment_intent text, p_montant_cents integer)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare m record; v_reste integer := p_montant_cents; v_part integer;
begin
  perform pg_advisory_xact_lock(hashtext('refund:' || p_payment_intent));
  if exists (select 1 from public.comptabilite where reference_externe like 'refund\_' || replace(p_refund_id, '_', '\_') || '\_%') then return 0; end if;
  for m in
    select e.*, e.montant_cents + coalesce((select sum(r.montant_cents) from public.comptabilite r
             where r.type_mouvement = 'annulation' and r.stripe_payment_intent = p_payment_intent
               and r.commande_id is not distinct from e.commande_id), 0) as remboursable
    from public.comptabilite e
    where e.stripe_payment_intent = p_payment_intent and e.type_mouvement = 'encaissement'
    order by (select statut in ('annule', 'annulee') from public.commandes where id = e.commande_id) desc nulls last, e.ticket_num desc
  loop
    exit when v_reste <= 0;
    v_part := least(v_reste, m.remboursable);
    continue when v_part <= 0;
    insert into public.comptabilite (type_mouvement, montant_cents, moyen_paiement, commande_id, ticket_num, caisse_id, operateur_email, reference_externe, stripe_payment_intent, motif)
    values ('annulation', -v_part, m.moyen_paiement, m.commande_id, m.ticket_num, m.caisse_id, 'stripe@auto', 'refund_' || p_refund_id || '_' || m.id, p_payment_intent, 'Remboursement effectué dans Stripe');
    v_reste := v_reste - v_part;
  end loop;
  perform public.journaliser('REMBOURSEMENT', 'STRIPE', jsonb_build_object('remboursement', p_refund_id, 'montant', p_montant_cents / 100.0, 'non_affecte', v_reste / 100.0));
  return p_montant_cents - v_reste;
end $$;

-- ----------------------------------------------------------------------------
-- 7. QUI PEUT APPELER QUOI
-- ----------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as f, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname in ('a_role', 'est_staff', 'exiger_role', 'mon_email', 'journaliser', 'synchroniser_profil',
                        'statut_selon_paiement', 'maj_statut_commande', 'sync_commande_montant_paye', 'vider_commande',
                        'ma_caisse_ouverte', 'calcul_caisse', 'nettoyer_paniers_expires', 'get_creneaux_public',
                        'occupation_creneaux', 'assigner_liste_tickets', 'assigner_ticket_stock', 'retirer_ticket_stock',
                        'deplacer_stock', 'supprimer_creneau', 'decaler_jours', 'panier_ajouter', 'panier_retirer',
                        'guichet_reserver', 'changer_tarif', 'changer_place', 'annuler_commande', 'theorique_caisse',
                        'ouvrir_caisse', 'encaisser', 'annuler_encaissement', 'mouvement_caisse', 'cloturer_caisse',
                        'cloturer_caisses_urgence', 'compter_caisse', 'boucler', 'annuler_bouclage', 'changer_etape',
                        'changer_role', 'reset_application_data', 'preparer_paiement_web', 'preparer_paiement_guichet',
                        'confirmer_paiement_stripe', 'enregistrer_remboursement_stripe')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    execute format('grant execute on function %s to service_role', r.f);
    if r.proname not in ('exiger_role', 'journaliser', 'synchroniser_profil', 'sync_commande_montant_paye', 'vider_commande',
                         'ma_caisse_ouverte', 'calcul_caisse', 'preparer_paiement_web', 'preparer_paiement_guichet',
                         'confirmer_paiement_stripe', 'enregistrer_remboursement_stripe') then
      execute format('grant execute on function %s to authenticated', r.f);
    end if;
    if r.proname in ('get_creneaux_public', 'a_role', 'est_staff') then
      execute format('grant execute on function %s to anon', r.f);
    end if;
  end loop;
end $$;

-- Mises à jour en direct des écrans de l'équipe
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    foreach t in array array['commandes', 'creneaux_horaires', 'chat_messages', 'action_logs'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
