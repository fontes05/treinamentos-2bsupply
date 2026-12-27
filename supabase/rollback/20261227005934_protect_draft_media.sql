begin;
-- Reconcile the application references before rolling back this schema.
-- Move or retain the bytes in a separate private backup through the Storage API.
do $$
begin
  if exists (select 1 from storage.buckets where id = 'treinamentos-privado') then
    raise exception 'Preserve os arquivos e remova o bucket vazio pela API de Storage antes do rollback';
  end if;
  if exists (select 1 from public.treinamentos_cursos where imagem_url like '/api/midia/%')
    or exists (select 1 from public.treinamentos_professores where foto_url like '/api/midia/%')
    or exists (select 1 from public.treinamentos_certificados where imagem_url like '/api/midia/%')
    or exists (select 1 from public.treinamentos_categorias where icone_svg_url like '/api/midia/%')
    or exists (select 1 from public.treinamentos_banners where desktop_url like '/api/midia/%' or mobile_url like '/api/midia/%')
    or exists (select 1 from public.treinamentos_depoimentos where foto_url like '/api/midia/%') then
    raise exception 'Reconcilie as referências à mídia privada antes do rollback';
  end if;
end;
$$;
drop function public.treinamentos_midia_administrativa(text);
drop function public.treinamentos_midia_visivel(text);
drop policy draft_media_legacy_insert on storage.objects;
drop policy draft_media_legacy_update on storage.objects;
drop policy draft_media_legacy_delete on storage.objects;
drop policy draft_media_hidden on storage.objects;
drop policy draft_media_no_update on storage.objects;
drop policy draft_media_no_delete on storage.objects;
drop policy draft_media_no_anon_upload on storage.objects;
drop policy draft_media_upload_guard on storage.objects;
drop policy draft_media_upload_allow on storage.objects;
drop function private.can_upload_training_media(text);
commit;