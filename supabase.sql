-- PokeSnake : à coller en entier dans Supabase > SQL Editor > Run
-- (peut être relancé sans perdre les données)

-- ---------- Tables ----------
create table if not exists public.ps_profils (
  id uuid primary key references auth.users on delete cascade,
  pseudo text not null,
  admin boolean not null default false,
  stock int not null default 2,
  depuis timestamptz not null default now()
);

create table if not exists public.ps_packs (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(nom) between 1 and 24),
  image text not null,
  cree timestamptz not null default now()
);

create table if not exists public.ps_cartes (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references public.ps_packs on delete cascade,
  nom text not null check (char_length(nom) between 1 and 20),
  rarete text not null check (rarete in ('commune','rare','epique','legendaire')),
  image text not null,
  p1_nom text not null check (char_length(p1_nom) between 1 and 24),
  p1_attaque int not null check (p1_attaque between 0 and 500),
  p2_nom text not null check (char_length(p2_nom) between 1 and 24),
  p2_attaque int not null check (p2_attaque between 0 and 500),
  cree timestamptz not null default now()
);

create table if not exists public.ps_collection (
  joueur uuid not null references public.ps_profils on delete cascade,
  carte_id uuid not null references public.ps_cartes on delete cascade,
  nombre int not null,
  primary key (joueur, carte_id)
);

-- ---------- Profil créé automatiquement à l'inscription ----------
create or replace function public.ps_nouveau_joueur() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_base text := split_part(new.email, '@', 1);
  v_pseudo text := new.raw_user_meta_data->>'pseudo';
begin
  if new.email like '%@pokesnake.example.com' then
    insert into public.ps_profils (id, pseudo)
    values (new.id, case when lower(v_pseudo) = v_base then v_pseudo else v_base end)
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists ps_inscription on auth.users;
create trigger ps_inscription after insert on auth.users
  for each row execute function public.ps_nouveau_joueur();

create or replace function public.ps_est_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select admin from public.ps_profils where id = auth.uid()), false)
$$;

-- ---------- Réglages du jeu ----------
-- 2 boosters maximum, 1 revient toutes les 60 minutes, 5 cartes par booster.
-- Pour changer : modifie les valeurs ci-dessous et relance tout le script.

create or replace function public.ps_etat() returns json
language plpgsql security definer set search_path = '' as $$
declare
  c_max constant int := 2;
  c_minutes constant int := 60;
  j public.ps_profils;
  v_gagnes int;
  v_stock int;
  v_secondes int := 0;
begin
  select * into j from public.ps_profils where id = auth.uid();
  if not found then raise exception 'Profil introuvable'; end if;
  v_gagnes := floor(extract(epoch from now() - j.depuis) / (c_minutes * 60));
  v_stock := least(c_max, j.stock + v_gagnes);
  if v_stock < c_max then
    v_secondes := ceil(c_minutes * 60 - (extract(epoch from now() - j.depuis) - v_gagnes * c_minutes * 60));
  end if;
  return json_build_object('pseudo', j.pseudo, 'admin', j.admin,
    'stock', v_stock, 'max', c_max, 'secondes', v_secondes);
end $$;

-- Le tirage se fait sur le serveur : un joueur ne peut pas s'ajouter de cartes
create or replace function public.ps_ouvrir_booster(p_pack uuid) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  c_max constant int := 2;
  c_minutes constant int := 60;
  c_cartes constant int := 5;
  j public.ps_profils;
  v_gagnes int;
  v_stock int;
  v_rarete text;
  v_carte uuid;
  v_tirage uuid[] := '{}';
begin
  select * into j from public.ps_profils where id = auth.uid() for update;
  if not found then raise exception 'Profil introuvable'; end if;
  if not exists (select 1 from public.ps_cartes where pack_id = p_pack) then
    raise exception 'Ce booster est vide';
  end if;

  if not j.admin then
    v_gagnes := floor(extract(epoch from now() - j.depuis) / (c_minutes * 60));
    v_stock := least(c_max, j.stock + v_gagnes);
    if v_stock < 1 then raise exception 'Plus de booster, reviens plus tard'; end if;
    update public.ps_profils set
      stock = v_stock - 1,
      depuis = case when v_stock >= c_max then now()
                    else j.depuis + make_interval(mins => v_gagnes * c_minutes) end
    where id = j.id;
  end if;

  for i in 1..c_cartes loop
    -- rareté tirée au sort selon son poids (70 / 20 / 8 / 2)
    select r.rarete into v_rarete
    from (select distinct rarete from public.ps_cartes where pack_id = p_pack) r
    order by -ln(1.0 - random()) / (case r.rarete
      when 'commune' then 70 when 'rare' then 20 when 'epique' then 8 else 2 end)
    limit 1;

    select id into v_carte from public.ps_cartes
    where pack_id = p_pack and rarete = v_rarete order by random() limit 1;

    insert into public.ps_collection as col (joueur, carte_id, nombre) values (j.id, v_carte, 1)
    on conflict (joueur, carte_id) do update set nombre = col.nombre + 1;

    v_tirage := v_tirage || v_carte;
  end loop;
  return v_tirage;
end $$;

-- ---------- Droits ----------
alter table public.ps_profils enable row level security;
alter table public.ps_packs enable row level security;
alter table public.ps_cartes enable row level security;
alter table public.ps_collection enable row level security;

revoke all on public.ps_profils, public.ps_packs, public.ps_cartes, public.ps_collection from anon, authenticated;
grant select on public.ps_profils, public.ps_collection to authenticated;
grant select, insert, delete on public.ps_packs, public.ps_cartes to authenticated;

revoke all on function public.ps_etat(), public.ps_ouvrir_booster(uuid), public.ps_est_admin() from public, anon;
grant execute on function public.ps_etat(), public.ps_ouvrir_booster(uuid), public.ps_est_admin() to authenticated;

drop policy if exists ps_mon_profil on public.ps_profils;
create policy ps_mon_profil on public.ps_profils for select to authenticated using (id = auth.uid());

drop policy if exists ps_ma_collection on public.ps_collection;
create policy ps_ma_collection on public.ps_collection for select to authenticated using (joueur = auth.uid());

drop policy if exists ps_packs_lire on public.ps_packs;
create policy ps_packs_lire on public.ps_packs for select to authenticated using (true);
drop policy if exists ps_packs_ajouter on public.ps_packs;
create policy ps_packs_ajouter on public.ps_packs for insert to authenticated with check (public.ps_est_admin());
drop policy if exists ps_packs_supprimer on public.ps_packs;
create policy ps_packs_supprimer on public.ps_packs for delete to authenticated using (public.ps_est_admin());

drop policy if exists ps_cartes_lire on public.ps_cartes;
create policy ps_cartes_lire on public.ps_cartes for select to authenticated using (true);
drop policy if exists ps_cartes_ajouter on public.ps_cartes;
create policy ps_cartes_ajouter on public.ps_cartes for insert to authenticated with check (public.ps_est_admin());
drop policy if exists ps_cartes_supprimer on public.ps_cartes;
create policy ps_cartes_supprimer on public.ps_cartes for delete to authenticated using (public.ps_est_admin());

-- ---------- Photos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ps-images', 'ps-images', true, 500000, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists ps_images_lire on storage.objects;
create policy ps_images_lire on storage.objects for select to authenticated
  using (bucket_id = 'ps-images' and public.ps_est_admin());
drop policy if exists ps_images_ajouter on storage.objects;
create policy ps_images_ajouter on storage.objects for insert to authenticated
  with check (bucket_id = 'ps-images' and public.ps_est_admin());
drop policy if exists ps_images_supprimer on storage.objects;
create policy ps_images_supprimer on storage.objects for delete to authenticated
  using (bucket_id = 'ps-images' and public.ps_est_admin());
