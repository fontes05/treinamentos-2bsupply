-- Local-only fixture. Minimal columns for permission predicates and writes.
-- Production-only constraints and external integrations are outside this fixture.
begin;
create table public.treinamentos_aulas_extras (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_beneficios (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_certificados (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_modulos (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_videos (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_receitas (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_custos (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_hotmart_vendas (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_hotmart_clientes (id uuid primary key default gen_random_uuid(), nome text not null, curso_id uuid references public.treinamentos_cursos(id), ativo boolean not null default true);
create table public.treinamentos_professores (id uuid primary key default gen_random_uuid(), nome text not null, ativo boolean not null default true);
create table public.treinamentos_curso_professores (id uuid primary key default gen_random_uuid(), curso_id uuid references public.treinamentos_cursos(id), professor_id uuid references public.treinamentos_professores(id), nome text);
create table public.treinamentos_admins (id uuid primary key default gen_random_uuid(), user_id uuid not null, ativo boolean not null default true);
create table public.treinamentos_newsletter (id uuid primary key default gen_random_uuid(), nome text not null, email text not null unique);
create table public.treinamentos_analytics (id uuid primary key default gen_random_uuid(), curso_slug text, curso_titulo text, evento text not null, origem text, created_at timestamptz not null default now());

do $$
declare t text;
begin
  foreach t in array array['treinamentos_cursos','treinamentos_banners','treinamentos_redirects','treinamentos_curso_professores','treinamentos_aulas_extras','treinamentos_beneficios','treinamentos_certificados','treinamentos_modulos','treinamentos_videos','treinamentos_professores','treinamentos_receitas','treinamentos_custos','treinamentos_hotmart_vendas','treinamentos_hotmart_clientes','treinamentos_newsletter','treinamentos_analytics','treinamentos_admins'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated, service_role',t);
    if t not in ('treinamentos_analytics','treinamentos_newsletter') then
      -- Deliberately generous legacy policy: test the restrictive intersection
      -- only after applying the migration, never against production.
      execute format('create policy qa_old_caller_access on public.%I for all to anon,authenticated using (true) with check (true)',t);
    end if;
  end loop;
end $$;

create policy qa_public_newsletter on public.treinamentos_newsletter
  for insert to anon, authenticated with check (true);
create policy qa_public_analytics on public.treinamentos_analytics
  for insert to anon, authenticated with check (evento in ('curso_click','inscricao_click','previa_click'));

create function public.treinamentos_relatorios_admin_periodo(p_data_inicio timestamptz, p_data_fim timestamptz)
returns table(curso_slug text, curso_titulo text, cliques_curso bigint, cliques_inscricao bigint, cliques_previa bigint)
language sql stable security definer set search_path = ''
as $$ select null::text,null::text,0::bigint,0::bigint,0::bigint where false $$;
create function public.treinamentos_relatorios_admin()
returns table(curso_slug text, curso_titulo text, cliques_curso bigint, cliques_inscricao bigint, cliques_previa bigint)
language sql stable security definer set search_path = ''
as $$ select null::text,null::text,0::bigint,0::bigint,0::bigint where false $$;

commit;
