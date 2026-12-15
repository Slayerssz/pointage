-- ============================================================
-- BLOC 91 — LA LANGUE DU SUPERVISEUR
-- À exécuter après le BLOC 90. Une instruction à la fois.
--
-- Un superviseur garde un poste la nuit à Tanger. Lui servir une
-- interface en français quand il lit l'arabe, c'est lui demander de
-- deviner — et une lettre devinée est une paie fausse.
--
-- LE CHOIX EST LE SIEN, pas celui de l'administrateur : c'est lui qui
-- lit l'écran. Il le change depuis son compte, et cela ne regarde
-- personne d'autre.
-- ============================================================

alter table public.profiles
  add column if not exists langue text not null default 'fr'
    check (langue in ('fr', 'ar'));

comment on column public.profiles.langue is
  'La langue de SON interface. Choisie par lui, pas par l''administrateur.';


create or replace function public.ma_langue()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select langue from public.profiles where user_id = auth.uid()), 'fr');
$$;

grant execute on function public.ma_langue() to authenticated;


create or replace function public.choisir_ma_langue(p_langue text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_langue not in ('fr', 'ar') then
    raise exception 'Langue inconnue : « % ».', p_langue;
  end if;
  -- CHACUN LA SIENNE. Pas d'identifiant en paramètre : on ne change
  -- que sa propre langue, et personne ne peut l'imposer à un autre.
  update public.profiles set langue = p_langue where user_id = auth.uid();
end;
$$;

revoke all on function public.choisir_ma_langue(text) from public;
grant execute on function public.choisir_ma_langue(text) to authenticated;


select 'comptes par langue' as quoi,
       string_agg(langue || ' : ' || n, ', ') as detail
  from (select langue, count(*)::text n from public.profiles group by langue) t;
