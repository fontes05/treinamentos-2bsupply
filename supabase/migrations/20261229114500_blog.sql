begin;

create table public.treinamentos_blog_posts (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 1 and 180),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 180),
  categoria text not null check (char_length(categoria) between 1 and 100),
  resumo text not null check (char_length(resumo) between 1 and 500),
  conteudo text not null check (char_length(conteudo) between 1 and 50000),
  imagem_url text,
  autor text not null default 'Academia Brasileira de Suprimentos',
  seo_titulo text,
  seo_descricao text,
  status text not null default 'rascunho' check (status in ('rascunho','publicado')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'publicado' or published_at is not null)
);

create or replace function public.treinamentos_blog_post_timestamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.published_at := old.published_at;
  else
    new.created_at := now();
    new.published_at := null;
  end if;
  if new.status = 'publicado' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

revoke all on function public.treinamentos_blog_post_timestamp() from public;

create trigger treinamentos_blog_post_timestamp
before insert or update on public.treinamentos_blog_posts
for each row execute function public.treinamentos_blog_post_timestamp();

create index treinamentos_blog_posts_publicados_idx
on public.treinamentos_blog_posts (published_at desc)
where status = 'publicado';

alter table public.treinamentos_blog_posts enable row level security;

revoke all on table public.treinamentos_blog_posts from public, anon, authenticated;
grant select on table public.treinamentos_blog_posts to anon, authenticated;
grant select, insert, update, delete on table public.treinamentos_blog_posts to service_role;

create policy "blog_leitura_publica"
on public.treinamentos_blog_posts
for select to anon, authenticated
using (status = 'publicado' and published_at <= now());

commit;
