// What has to be run once in Supabase's SQL editor. Running it again changes nothing that is there, and brings it up to date.
//
// Everything is in tables of the schema `solmu`, which can't be reached from outside. The functions called solmu_... are the
// only way in, and each of them checks who asks. That is why there are no rules (policies) on the tables themselves.

/** Goes up when the app needs something new from the database. Also change it in solmu_hello below. */
export const SETUP = 1;

const SQL = String.raw`-- Solmu's database. Run all of this once in the SQL editor. Running it again is fine.
create schema if not exists solmu;
revoke all on schema solmu from public, anon, authenticated;

create table if not exists solmu.people (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null,
  role text not null check (role in ('admin', 'editor', 'viewer')),
  guest boolean not null default false,
  made timestamptz not null default now()
);
-- Only a hash of the code in a link is kept, so whoever sees this can't use it.
create table if not exists solmu.invites (hash text primary key, role text not null, guest boolean not null default false, projects text[] not null default '{}', until timestamptz not null);
create table if not exists solmu.rows (space text not null, id text not null, rev bigint not null, gone boolean not null default false, fields json not null default '{}', primary key (space, id));
create index if not exists rows_rev on solmu.rows (rev);
create table if not exists solmu.limits (project text primary key);
create table if not exists solmu.access (project text not null, person uuid not null references solmu.people (id) on delete cascade, primary key (project, person));
-- One row, with the number of the last change. Whoever changes something holds it, so changes come one after another.
create table if not exists solmu.state (one boolean primary key default true check (one), rev bigint not null default 0);
insert into solmu.state default values on conflict do nothing;

alter table solmu.people enable row level security;
alter table solmu.invites enable row level security;
alter table solmu.rows enable row level security;
alter table solmu.limits enable row level security;
alter table solmu.access enable row level security;
alter table solmu.state enable row level security;
revoke all on all tables in schema solmu from public, anon, authenticated;

-- ---- Only used in here ----

create or replace function solmu.refuse(said text, why text default 'refused') returns void language plpgsql set search_path = '' as $$
begin raise exception using message = said, errcode = 'P0001', hint = why; end $$;

create or replace function solmu.me() returns solmu.people language plpgsql stable set search_path = '' as $$
declare found_one solmu.people;
begin
  select * into found_one from solmu.people p where p.id = auth.uid();
  if found_one.id is null then perform solmu.refuse('You are not in this team any more.', 'signed-out'); end if;
  return found_one;
end $$;

-- Checks that you manage the team, and makes others wait until you are done.
create or replace function solmu.manager() returns solmu.people language plpgsql set search_path = '' as $$
declare me solmu.people;
begin
  perform 1 from solmu.state for update;
  me := solmu.me();
  if me.role <> 'admin' then perform solmu.refuse('Only someone who manages the team can do that.'); end if;
  return me;
end $$;

create or replace function solmu.account(p solmu.people) returns json language sql stable set search_path = '' as $$
  select json_build_object('id', p.id, 'email', p.email, 'name', p.name, 'role', p.role, 'guest', p.guest) $$;

create or replace function solmu.hash(code text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(code, 'UTF8')), 'hex') $$;

create or replace function solmu.read_name(said text) returns text language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(btrim(said), '') = '' then perform solmu.refuse('Fill in your name.'); end if;
  return left(btrim(said), 100);
end $$;

create or replace function solmu.read_projects(ids text[]) returns text[] language plpgsql immutable set search_path = '' as $$
begin
  if ids is null or cardinality(ids) > 5000 or exists (select from unnest(ids) i where i is null or i !~ '^[A-Za-z0-9_-]{1,90}$') then perform solmu.refuse('That is not a list of projects.'); end if;
  return ids;
end $$;

-- The spaces are called board-PROJECT. Managers see all of them, guests only what they were chosen for.
create or replace function solmu.sees(me solmu.people, space text) returns boolean language sql stable set search_path = '' as $$
  select space = 'team' or me.role = 'admin'
    or exists (select from solmu.access a where a.person = me.id and 'board-' || a.project = space)
    or (not me.guest and not exists (select from solmu.limits l where 'board-' || l.project = space)) $$;

-- Changes when someone may see or do something else.
create or replace function solmu.view_of(me solmu.people) returns text language sql stable set search_path = '' as $$
  select md5(json_build_array(me.role, me.guest,
    case when me.role <> 'admin' and me.guest then (select string_agg(a.project, ' ' order by a.project) from solmu.access a where a.person = me.id) end,
    case when me.role <> 'admin' and not me.guest then (select string_agg(l.project, ' ' order by l.project) from solmu.limits l where not exists (select from solmu.access a where a.person = me.id and a.project = l.project)) end)::text) $$;

-- Lets every open app know that there is something new. Nothing else is in the message. Without it they find out a bit later.
create or replace function solmu.tell() returns void language plpgsql set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'change', 'solmu', true);
exception when others then null;
end $$;

create or replace function solmu.keep_a_manager() returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select from solmu.people where role = 'admin') then perform solmu.refuse('Someone has to manage the team. Make another person a manager first.'); end if;
end $$;

-- Only real changes: see readChange() in server/app.js, which says the same.
create or replace function solmu.is_change(c json) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case when json_typeof(c) <> 'object' then false else
    json_typeof(c -> 'space') = 'string' and json_typeof(c -> 'id') = 'string'
    and case when c ->> 'space' = 'team' then c ->> 'id' ~ '^(department|template):[A-Za-z0-9_-]{1,200}$'
      else c ->> 'space' ~ '^board-[A-Za-z0-9_-]{1,90}$' and c ->> 'id' ~ '^(project|board|node|wire|box|comment|history|approval):[A-Za-z0-9_:~-]{1,200}$' end
    and (c ->> 'id' not like 'project:%' or c ->> 'space' = 'board-' || substr(c ->> 'id', 9))
    and (c -> 'gone' is null or json_typeof(c -> 'gone') = 'boolean')
    and case when c -> 'set' is null then true when json_typeof(c -> 'set') <> 'object' then false
      else not exists (select from json_object_keys(c -> 'set') k where k !~ '^[a-zA-Z][a-zA-Z0-9]{0,29}$' or k in ('constructor', 'toString', 'toLocaleString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable')) end
    and case when c -> 'unset' is null then true when json_typeof(c -> 'unset') <> 'array' then false
      else not exists (select from json_array_elements(c -> 'unset') u where json_typeof(u) <> 'string') end
  end, false) $$;

-- The code for the link of the first manager. It does nothing once someone manages the team.
create or replace function solmu.first_manager(code text) returns text language plpgsql set search_path = '' as $$
begin
  if exists (select from solmu.people where role = 'admin') then return 'Up to date. The team has a manager already.'; end if;
  insert into solmu.invites (hash, role, until) values (solmu.hash(code), 'admin', now() + interval '7 days') on conflict (hash) do update set until = excluded.until;
  return 'Done. Go back to Solmu and test the connection.';
end $$;

revoke all on all functions in schema solmu from public, anon, authenticated;

-- ---- What the app asks ----

-- Before signing in: whether this is here, whether the team has a manager, and whether a code can still be used.
create or replace function public.solmu_hello(code text default null) returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('version', 1, 'hasManager', exists (select from solmu.people where role = 'admin'),
    'isCode', exists (select from solmu.invites i where i.hash = solmu.hash(code) and i.until > now())) $$;

-- Your account, or null when you are not in the team.
create or replace function public.solmu_me() returns json language sql stable security definer set search_path = '' as $$
  select solmu.account(p) from solmu.people p where p.id = auth.uid() $$;

create or replace function public.solmu_is_member() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from solmu.people p where p.id = auth.uid()) $$;

create or replace function public.solmu_join(code text, name text) returns json language plpgsql security definer set search_path = '' as $$
declare link solmu.invites; me solmu.people;
begin
  if auth.uid() is null then perform solmu.refuse('Sign in first.', 'signed-out'); end if;
  perform 1 from solmu.state for update;
  select * into me from solmu.people p where p.id = auth.uid();
  if me.id is not null then return solmu.account(me); end if;
  delete from solmu.invites i where i.hash = solmu.hash(code) and i.until > now() returning * into link;
  if link.hash is null then perform solmu.refuse('This link was used before or is too old. Ask for a new one.'); end if;
  insert into solmu.people (id, email, name, role, guest) select u.id, coalesce(u.email, ''), solmu.read_name(solmu_join.name), link.role, link.guest from auth.users u where u.id = auth.uid() returning * into me;
  insert into solmu.access (project, person) select distinct p, me.id from unnest(link.projects) p;
  delete from solmu.invites i where i.until < now();
  return solmu.account(me);
end $$;

create or replace function public.solmu_rename(name text) returns void language plpgsql security definer set search_path = '' as $$
declare me solmu.people := solmu.me();
begin update solmu.people p set name = solmu.read_name(solmu_rename.name) where p.id = me.id; end $$;

-- Everything that changed after "since". Or everything there is, when you see other projects than before.
create or replace function public.solmu_news(since bigint default null, seen text default null) returns json language plpgsql stable security definer set search_path = '' as $$
declare
  me solmu.people := solmu.me();
  sight text := solmu.view_of(me);
  last bigint;
  is_all boolean;
  news json := '[]';
begin
  select s.rev into last from solmu.state s;
  is_all := since is null or since > last or seen is distinct from sight;
  if is_all or since < last then
    select coalesce(json_agg(case when r.gone then json_build_object('space', r.space, 'id', r.id, 'gone', true) else json_build_object('space', r.space, 'id', r.id, 'fields', r.fields) end), '[]') into news
    from solmu.rows r
    where r.rev > case when is_all then -1 else since end and not (is_all and r.gone)
      and (r.space = 'team' or me.role = 'admin'
        or r.space in (select 'board-' || a.project from solmu.access a where a.person = me.id)
        or (not me.guest and r.space not in (select 'board-' || l.project from solmu.limits l)));
  end if;
  return json_build_object('rev', last, 'view', sight, 'me', solmu.account(me), 'all', is_all, 'rows', news);
end $$;

-- Carries out all changes, or none. They are explained at the top of src/lib/team/rows.js.
create or replace function public.solmu_change(changes json) returns json language plpgsql security definer set search_path = '' as $$
declare
  me solmu.people;
  next_rev bigint;
  c json;
  was solmu.rows;
  is_there boolean;
  place text;
  item text;
  part text[];
  approvers json;
  made jsonb := '{}'; -- Approval nodes that are in the same message.
  fields json;
  added json;
begin
  update solmu.state set rev = rev + 1 returning rev into next_rev;
  me := solmu.me();
  if changes is null or json_typeof(changes) <> 'array' or json_array_length(changes) > 1000 then perform solmu.refuse('That is not a list of changes.'); end if;
  if exists (select from json_array_elements(changes) x where not solmu.is_change(x)) then perform solmu.refuse('That is not a change.'); end if;
  -- Someone who can only view, can still be asked to approve something.
  if me.role = 'viewer' and exists (select from json_array_elements(changes) x where x ->> 'id' not like 'approval:%' or split_part(x ->> 'id', ':', 4) <> me.id::text) then perform solmu.refuse('You can view this, but not change it.'); end if;
  for place in select distinct x ->> 'space' from json_array_elements(changes) x loop
    if solmu.sees(me, place) then continue; end if;
    -- A guest sees the projects they make themselves.
    if exists (select from solmu.rows r where r.space = place) or exists (select from solmu.access a where 'board-' || a.project = place) or exists (select from solmu.limits l where 'board-' || l.project = place) then
      perform solmu.refuse('You don’t have access to that project.');
    end if;
    insert into solmu.access (project, person) values (substr(place, 7), me.id);
  end loop;

  for c in select x from json_array_elements(changes) x loop
    place := c ->> 'space';
    item := c ->> 'id';
    added := coalesce(c -> 'set', '{}');
    if item like 'node:%' and added -> 'approvers' is not null then made := made || jsonb_build_object(place || ' ' || item, (added -> 'approvers')::jsonb); end if;
    if item like 'approval:%' and not coalesce((c ->> 'gone')::boolean, false) then
      if c ->> 'gone' is not null or exists (select from json_object_keys(added)) then
        part := string_to_array(item, ':');
        approvers := made -> (place || ' node:' || part[2] || ':' || part[3]);
        if approvers is null then select r.fields -> 'approvers' into approvers from solmu.rows r where r.space = place and r.id = 'node:' || part[2] || ':' || part[3] and not r.gone; end if;
        if cardinality(part) <> 4 or part[4] <> me.id::text or approvers is null or json_typeof(approvers) <> 'array' or not exists (select from json_array_elements(approvers) a where json_typeof(a) = 'object' and a ->> 'id' = me.id::text) then
          perform solmu.refuse('Only the people who were chosen can approve this, each for themselves.');
        end if;
        select coalesce(json_object_agg(k, to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), '{}') into added from json_object_keys(added) k;
      end if;
    end if;

    select * into was from solmu.rows r where r.space = place and r.id = item;
    is_there := was.id is not null and not was.gone;
    if not is_there and c ->> 'gone' is distinct from 'false' then continue; end if;
    if c ->> 'gone' = 'true' then
      -- A row that is gone stays as a mark, for people who were away when it went.
      update solmu.rows r set gone = true, rev = next_rev, fields = '{}' where r.space = place and r.id = item;
      continue;
    end if;
    select coalesce(json_object_agg(f.key, f.value), '{}') into fields from (
      select o.key, o.value from json_each(case when c ->> 'gone' = 'false' then '{}' else was.fields end) o where not exists (select from json_object_keys(added) k where k = o.key)
      union all select n.key, n.value from json_each(added) n
    ) f where not exists (select from json_array_elements_text(coalesce(c -> 'unset', '[]')) u where u = f.key);
    insert into solmu.rows as r (space, id, rev, gone, fields) values (place, item, next_rev, false, fields)
      on conflict (space, id) do update set rev = excluded.rev, gone = false, fields = excluded.fields;
  end loop;
  perform solmu.tell();
  return json_build_object('rev', next_rev);
end $$;

create or replace function public.solmu_people() returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform solmu.me();
  return (select coalesce(json_agg(solmu.account(p) order by lower(p.name), p.id), '[]') from solmu.people p);
end $$;

-- Who was chosen for the projects that you see.
create or replace function public.solmu_access() returns json language plpgsql stable security definer set search_path = '' as $$
declare me solmu.people := solmu.me();
begin
  return (select coalesce(json_agg(json_build_object('id', x.project, 'limited', exists (select from solmu.limits l where l.project = x.project),
      'people', (select coalesce(json_agg(a.person order by a.person), '[]') from solmu.access a where a.project = x.project))), '[]')
    from (select project from solmu.limits union select project from solmu.access) x where solmu.sees(me, 'board-' || x.project));
end $$;

create or replace function public.solmu_invite(role text, guest boolean default false, projects text[] default '{}') returns text language plpgsql security definer set search_path = '' as $$
declare code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  perform solmu.manager();
  if role is null or role not in ('admin', 'editor', 'viewer') then perform solmu.refuse('There is no such role.'); end if;
  insert into solmu.invites (hash, role, guest, projects, until) values (solmu.hash(code), solmu_invite.role, coalesce(solmu_invite.guest, false), solmu.read_projects(solmu_invite.projects), now() + interval '7 days');
  return code;
end $$;

create or replace function public.solmu_set_role(who uuid, role text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform solmu.manager();
  if role is null or role not in ('admin', 'editor', 'viewer') then perform solmu.refuse('There is no such role.'); end if;
  update solmu.people p set role = solmu_set_role.role where p.id = who;
  if not found then perform solmu.refuse('That person is not in the team.'); end if;
  perform solmu.keep_a_manager();
  perform solmu.tell();
end $$;

create or replace function public.solmu_remove(who uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform solmu.manager();
  delete from solmu.people p where p.id = who;
  perform solmu.keep_a_manager();
  perform solmu.tell();
end $$;

create or replace function public.solmu_set_project(project text, is_limited boolean, chosen uuid[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform solmu.manager();
  perform solmu.read_projects(array[project]);
  if is_limited is null or chosen is null then perform solmu.refuse('Choose who sees it.'); end if;
  delete from solmu.limits l where l.project = solmu_set_project.project;
  if is_limited then insert into solmu.limits values (solmu_set_project.project); end if;
  delete from solmu.access a where a.project = solmu_set_project.project;
  insert into solmu.access (project, person) select solmu_set_project.project, p.id from solmu.people p where p.id = any (chosen);
  perform solmu.tell();
end $$;

create or replace function public.solmu_set_person(who uuid, is_guest boolean, chosen text[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform solmu.manager();
  if is_guest is null then perform solmu.refuse('Choose what they see.'); end if;
  update solmu.people p set guest = is_guest where p.id = who;
  if not found then perform solmu.refuse('That person is not in the team.'); end if;
  delete from solmu.access a where a.person = who;
  insert into solmu.access (project, person) select distinct p, who from unnest(solmu.read_projects(chosen)) p;
  perform solmu.tell();
end $$;

-- Who may ask what. Only solmu_hello answers someone who is not signed in.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'solmu\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant usage on schema public to anon, authenticated;
grant execute on function public.solmu_hello(text) to anon;

-- Only the team hears that something changed. Without Realtime the app looks every few seconds instead.
do $$
begin
  if not exists (select from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'Solmu: the team hears changes') then
    create policy "Solmu: the team hears changes" on realtime.messages for select to authenticated
      using (realtime.topic() = 'solmu' and realtime.messages.extension = 'broadcast' and public.solmu_is_member());
  end if;
exception when others then raise notice 'Realtime was not set up: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
`;

/** The text to run. `code` is for the link that makes the first manager. */
export function setupText(code) {
  if (!/^[\w-]{20,}$/.test(code)) throw new Error('Not a code');
  return `${SQL}select solmu.first_manager('${code}') as "Solmu";\n`;
}
