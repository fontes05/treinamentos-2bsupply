-- Gestão de usuários administrativos da Academia Brasileira de Suprimentos.
-- Esta migration não remove nem substitui treinamentos_is_admin, permitindo
-- publicação gradual e rollback da aplicação antes da remoção do legado.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table if not exists public.treinamentos_admin_profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null check (char_length(trim(full_name)) between 3 and 160),
  email text not null check (email = lower(trim(email)) and char_length(email) <= 320),
  role text not null check (role in ('super_admin', 'admin', 'editor', 'viewer', 'custom')),
  status text not null default 'invited' check (status in ('active', 'inactive', 'invited')),
  permissions jsonb not null default '{}'::jsonb check (jsonb_typeof(permissions) = 'object'),
  created_by uuid null references auth.users(id) on delete set null,
  invited_at timestamptz null,
  last_sign_in_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists treinamentos_admin_profiles_email_lower_uidx
  on public.treinamentos_admin_profiles (lower(email));
create index if not exists treinamentos_admin_profiles_role_status_idx
  on public.treinamentos_admin_profiles (role, status);
create index if not exists treinamentos_admin_profiles_created_at_idx
  on public.treinamentos_admin_profiles (created_at desc);

create table if not exists public.treinamentos_admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id) on delete restrict,
  target_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in (
    'user_created', 'user_updated', 'profile_changed', 'permissions_changed',
    'user_activated', 'user_deactivated', 'password_recovery', 'resend_invite'
  )),
  changes jsonb not null default '{}'::jsonb check (jsonb_typeof(changes) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists treinamentos_admin_audit_target_created_idx
  on public.treinamentos_admin_audit_log (target_id, created_at desc);
create index if not exists treinamentos_admin_audit_actor_created_idx
  on public.treinamentos_admin_audit_log (actor_id, created_at desc);

create or replace function private.admin_permissions_all()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '{
    "dashboard":{"view":true,"create":true,"edit":true,"delete":true},
    "trainings":{"view":true,"create":true,"edit":true,"delete":true},
    "categories":{"view":true,"create":true,"edit":true,"delete":true},
    "banners":{"view":true,"create":true,"edit":true,"delete":true},
    "testimonials":{"view":true,"create":true,"edit":true,"delete":true},
    "enrollments":{"view":true,"create":true,"edit":true,"delete":true},
    "reports":{"view":true,"create":true,"edit":true,"delete":true},
    "profitability":{"view":true,"create":true,"edit":true,"delete":true},
    "content":{"view":true,"create":true,"edit":true,"delete":true},
    "redirects":{"view":true,"create":true,"edit":true,"delete":true},
    "settings":{"view":true,"create":true,"edit":true,"delete":true},
    "seo":{"view":true,"create":true,"edit":true,"delete":true},
    "users":{"view":true,"create":true,"edit":true,"delete":true}
  }'::jsonb;
$$;

create or replace function private.has_admin_permission(permission_module text, permission_action text default 'view')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.treinamentos_admin_profiles profile
    where profile.id = (select auth.uid())
      and profile.status = 'active'
      and coalesce((profile.permissions -> permission_module ->> permission_action)::boolean, false)
  );
$$;

revoke all on function private.admin_permissions_all() from public, anon, authenticated;
revoke all on function private.has_admin_permission(text, text) from public, anon;
grant execute on function private.has_admin_permission(text, text) to authenticated;

create or replace function private.set_admin_profile_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists treinamentos_admin_profiles_updated_at on public.treinamentos_admin_profiles;
create trigger treinamentos_admin_profiles_updated_at
before update on public.treinamentos_admin_profiles
for each row execute function private.set_admin_profile_updated_at();

create or replace function private.protect_last_super_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  active_super_admins integer;
begin
  if old.role = 'super_admin' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'super_admin' or new.status <> 'active') then
    select count(*) into active_super_admins
    from public.treinamentos_admin_profiles
    where role = 'super_admin' and status = 'active' and id <> old.id;
    if active_super_admins = 0 then
      raise exception 'O último Super Administrador ativo não pode ser removido, desativado ou rebaixado.'
        using errcode = 'check_violation';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists treinamentos_protect_last_super_admin on public.treinamentos_admin_profiles;
create trigger treinamentos_protect_last_super_admin
before update or delete on public.treinamentos_admin_profiles
for each row execute function private.protect_last_super_admin();

create or replace function private.prevent_admin_audit_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'Registros de auditoria são imutáveis.' using errcode = 'insufficient_privilege';
end;
$$;

drop trigger if exists treinamentos_admin_audit_immutable on public.treinamentos_admin_audit_log;
create trigger treinamentos_admin_audit_immutable
before update or delete on public.treinamentos_admin_audit_log
for each row execute function private.prevent_admin_audit_mutation();

-- Contas criadas por qualquer outro fluxo nunca recebem acesso por padrão.
create or replace function private.create_restricted_admin_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Cadastros públicos comuns não criam contas administrativas. Apenas o
  -- fluxo seguro de convite do Auth preenche invited_at.
  if new.invited_at is null then
    return new;
  end if;

  insert into public.treinamentos_admin_profiles (
    id, full_name, email, role, status, permissions, invited_at, last_sign_in_at
  ) values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    lower(new.email),
    'custom',
    'inactive',
    '{}'::jsonb,
    new.invited_at,
    new.last_sign_in_at
  ) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists treinamentos_auth_user_profile_created on auth.users;
create trigger treinamentos_auth_user_profile_created
after insert on auth.users
for each row execute function private.create_restricted_admin_profile();

create or replace function private.sync_admin_auth_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.treinamentos_admin_profiles
     set email = lower(new.email),
         last_sign_in_at = new.last_sign_in_at
   where id = new.id;
  return new;
end;
$$;

drop trigger if exists treinamentos_auth_user_activity_updated on auth.users;
create trigger treinamentos_auth_user_activity_updated
after update of email, last_sign_in_at on auth.users
for each row execute function private.sync_admin_auth_activity();

alter table public.treinamentos_admin_profiles enable row level security;
alter table public.treinamentos_admin_profiles force row level security;
alter table public.treinamentos_admin_audit_log enable row level security;
alter table public.treinamentos_admin_audit_log force row level security;

revoke all on table public.treinamentos_admin_profiles from anon, authenticated;
revoke all on table public.treinamentos_admin_audit_log from anon, authenticated;
revoke all on sequence public.treinamentos_admin_audit_log_id_seq from anon, authenticated;
grant select on table public.treinamentos_admin_profiles to authenticated;
grant select on table public.treinamentos_admin_audit_log to authenticated;

drop policy if exists "admin_profiles_select_authorized" on public.treinamentos_admin_profiles;
create policy "admin_profiles_select_authorized"
on public.treinamentos_admin_profiles for select
to authenticated
using (
  id = (select auth.uid())
  or (select private.has_admin_permission('users', 'view'))
);

drop policy if exists "admin_audit_select_authorized" on public.treinamentos_admin_audit_log;
create policy "admin_audit_select_authorized"
on public.treinamentos_admin_audit_log for select
to authenticated
using ((select private.has_admin_permission('users', 'view')));

-- Preserva o administrador principal já exibido pelo painel e também contas
-- anteriormente marcadas como admin em app_metadata. Nenhum outro usuário é elevado.
insert into public.treinamentos_admin_profiles (
  id, full_name, email, role, status, permissions, last_sign_in_at
)
select
  users.id,
  coalesce(nullif(trim(users.raw_user_meta_data ->> 'full_name'), ''), split_part(users.email, '@', 1)),
  lower(users.email),
  'super_admin',
  'active',
  private.admin_permissions_all(),
  users.last_sign_in_at
from auth.users users
where lower(users.email) = 'comercial@2bsupply.com.br'
   or users.raw_app_meta_data ->> 'role' = 'super_admin'
   or users.raw_app_meta_data ->> 'is_admin' = 'true'
on conflict (id) do update set
  role = 'super_admin',
  status = 'active',
  permissions = private.admin_permissions_all(),
  updated_at = now();

-- Migra todos os administradores reconhecidos pela RPC legada sem depender
-- de conhecer a tabela ou regra interna usada por ela. Cada usuário é
-- avaliado com auth.uid() próprio; quem já tinha acesso integral mantém acesso.
do $$
declare
  existing_user record;
  legacy_is_admin boolean;
begin
  if to_regprocedure('public.treinamentos_is_admin()') is not null then
    for existing_user in
      select id, email, raw_user_meta_data, last_sign_in_at from auth.users where email is not null
    loop
      perform set_config('request.jwt.claim.sub', existing_user.id::text, true);
      execute 'select public.treinamentos_is_admin()' into legacy_is_admin;

      if legacy_is_admin is true then
        insert into public.treinamentos_admin_profiles (
          id, full_name, email, role, status, permissions, last_sign_in_at
        ) values (
          existing_user.id,
          coalesce(nullif(trim(existing_user.raw_user_meta_data ->> 'full_name'), ''), split_part(existing_user.email, '@', 1)),
          lower(existing_user.email),
          'super_admin',
          'active',
          private.admin_permissions_all(),
          existing_user.last_sign_in_at
        )
        on conflict (id) do update set
          role = 'super_admin',
          status = 'active',
          permissions = private.admin_permissions_all(),
          updated_at = now();
      end if;
    end loop;
  end if;

  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

comment on table public.treinamentos_admin_profiles is
  'Perfis, status e permissões explícitas das contas administrativas.';
comment on table public.treinamentos_admin_audit_log is
  'Auditoria append-only de operações administrativas sobre usuários.';
