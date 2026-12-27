begin;

-- Keep rollback scoped to new grants. Drift in the target privileges requires
-- review before applying this migration.
do $$
declare
  course_read constant text[] := array['id','titulo','slug','descricao','status','seo_titulo','seo_descricao','seo_palavra_chave'];
  course_write constant text[] := array['seo_titulo','seo_descricao','seo_palavra_chave'];
  customer_read constant text[] := array['id','buyer_ucode','nome','email','ultimo_produto_id','ultimo_produto_nome',
    'ultima_transacao','ultimo_status','primeira_compra','ultima_compra','marketing_status','created_at'];
begin
  if exists (select 1 from unnest(course_read) as c
      where has_column_privilege('service_role','public.treinamentos_cursos',c,'SELECT'))
     or exists (select 1 from unnest(course_write) as c
      where has_column_privilege('service_role','public.treinamentos_cursos',c,'UPDATE'))
     or exists (select 1 from unnest(customer_read) as c
      where has_column_privilege('authenticated','public.treinamentos_hotmart_clientes',c,'SELECT')) then
    raise exception 'Os privilégios de SEO ou Clientes mudaram desde a conferência de produção.';
  end if;
  if not exists (select 1 from pg_policies
      where schemaname='public' and tablename='treinamentos_hotmart_clientes'
        and policyname='module_access_read_guard' and permissive='RESTRICTIVE' and cmd='SELECT')
     or not (select relrowsecurity from pg_class where oid='public.treinamentos_hotmart_clientes'::regclass) then
    raise exception 'A política restritiva e a RLS de Clientes precisam estar ativas antes do GRANT.';
  end if;
end;
$$;

grant select (id, titulo, slug, descricao, status, seo_titulo, seo_descricao, seo_palavra_chave)
  on public.treinamentos_cursos to service_role;
grant update (seo_titulo, seo_descricao, seo_palavra_chave)
  on public.treinamentos_cursos to service_role;
grant select (id, buyer_ucode, nome, email, ultimo_produto_id, ultimo_produto_nome,
    ultima_transacao, ultimo_status, primeira_compra, ultima_compra, marketing_status, created_at)
  on public.treinamentos_hotmart_clientes to authenticated;

commit;