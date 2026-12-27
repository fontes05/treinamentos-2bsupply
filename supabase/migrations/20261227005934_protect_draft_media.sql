begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('treinamentos-privado', 'treinamentos-privado', false, 5242880,
  array['image/jpeg','image/png','image/webp','image/svg+xml']);

-- Uploads use the caller's session and an immutable unique path. Browser roles
-- cannot read, replace, or delete objects directly, including via signed reads.
create policy draft_media_hidden on storage.objects as restrictive for select
  to anon, authenticated using (bucket_id <> 'treinamentos-privado');
create policy draft_media_no_update on storage.objects as restrictive for update
  to anon, authenticated using (bucket_id <> 'treinamentos-privado')
  with check (bucket_id <> 'treinamentos-privado');
create policy draft_media_no_delete on storage.objects as restrictive for delete
  to anon, authenticated using (bucket_id <> 'treinamentos-privado');
create policy draft_media_no_anon_upload on storage.objects as restrictive for insert
  to anon with check (bucket_id <> 'treinamentos-privado');

create function private.can_upload_training_media(p_name text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case
    when p_name ~ '^categorias/[a-f0-9-]{36}[.]svg$' then
      private.has_admin_permission('categories','view')
      and (private.has_admin_permission('categories','create') or private.has_admin_permission('categories','edit'))
    when p_name ~ '^(cursos|professores|certificados)/[a-f0-9-]{36}[.](jpg|png|webp)$' then
      private.has_admin_permission('trainings','view')
      and (private.has_admin_permission('trainings','create') or private.has_admin_permission('trainings','edit'))
    else false
  end;
$$;
revoke all on function private.can_upload_training_media(text) from public, anon;
grant execute on function private.can_upload_training_media(text) to authenticated;
create policy draft_media_upload_guard on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'treinamentos-privado' or private.can_upload_training_media(name));
create policy draft_media_upload_allow on storage.objects for insert to authenticated
  with check (bucket_id = 'treinamentos-privado' and private.can_upload_training_media(name));

-- Freeze the old upload paths. The public bucket and its existing reads remain,
-- and banners, testimonials and unrelated media retain their existing behavior.
create policy draft_media_legacy_insert on storage.objects as restrictive for insert
  to anon, authenticated with check (
    bucket_id <> 'treinamentos-media' or (storage.foldername(name))[1] not in ('cursos','professores','certificados','categorias')
  );
create policy draft_media_legacy_update on storage.objects as restrictive for update
  to anon, authenticated using (
    bucket_id <> 'treinamentos-media' or (storage.foldername(name))[1] not in ('cursos','professores','certificados','categorias')
  ) with check (
    bucket_id <> 'treinamentos-media' or (storage.foldername(name))[1] not in ('cursos','professores','certificados','categorias')
  );

create policy draft_media_legacy_delete on storage.objects as restrictive for delete
  to anon, authenticated using (
    bucket_id <> 'treinamentos-media' or (storage.foldername(name))[1] not in ('cursos','professores','certificados','categorias')
  );
-- An object can be public when at least one live reference is public. Re-check
-- visibility on each request so unpublishing the last public reference revokes it.
create function public.treinamentos_midia_visivel(p_url text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case
    when p_url like '/api/midia/categorias/%' then
      exists (select 1 from public.treinamentos_categorias k where k.icone_svg_url = p_url and k.ativo)
    when p_url ~ '^/api/midia/(cursos|certificados|professores)/' then
      exists (select 1 from public.treinamentos_cursos c where c.imagem_url = p_url and c.status = 'publicado')
      or exists (select 1 from public.treinamentos_certificados x
        join public.treinamentos_cursos c on c.id = x.curso_id
        where x.imagem_url = p_url and x.ativo and c.status = 'publicado')
      or exists (select 1 from public.treinamentos_professores p
        join public.treinamentos_curso_professores link on link.professor_id = p.id
        join public.treinamentos_cursos c on c.id = link.curso_id
        where p.foto_url = p_url and p.ativo and c.status = 'publicado')
    else false
  end;
$$;

create function public.treinamentos_midia_administrativa(p_url text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case
    when p_url like '/api/midia/categorias/%' then
      private.has_admin_permission('categories', 'view') and exists (
        select 1 from public.treinamentos_categorias k where k.icone_svg_url = p_url)
    when p_url ~ '^/api/midia/(cursos|certificados|professores)/' then
      private.has_admin_permission('trainings', 'view') and (
        exists (select 1 from public.treinamentos_cursos c where c.imagem_url = p_url)
        or exists (select 1 from public.treinamentos_certificados x where x.imagem_url = p_url)
        or exists (select 1 from public.treinamentos_professores p where p.foto_url = p_url)
      )
    else false
  end;
$$;

revoke all on function public.treinamentos_midia_visivel(text), public.treinamentos_midia_administrativa(text)
  from public, anon, authenticated, service_role;
grant execute on function public.treinamentos_midia_visivel(text) to anon, authenticated;
grant execute on function public.treinamentos_midia_administrativa(text) to authenticated;
commit;