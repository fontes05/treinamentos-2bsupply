begin;

do $$
declare
  old_rpc record;
  policy_row record;
begin
  for old_rpc in select definition from private.module_access_legacy_rpc loop
    execute old_rpc.definition;
  end loop;

  for policy_row in
    select schemaname,tablename,policyname from pg_policies
     where (schemaname='public' and tablename in ('treinamentos_categorias', 'treinamentos_cursos', 'treinamentos_banners', 'treinamentos_redirects', 'treinamentos_curso_professores', 'treinamentos_aulas_extras', 'treinamentos_beneficios', 'treinamentos_certificados', 'treinamentos_modulos', 'treinamentos_videos', 'treinamentos_professores', 'treinamentos_receitas', 'treinamentos_custos', 'treinamentos_hotmart_vendas', 'treinamentos_hotmart_clientes', 'treinamentos_newsletter', 'treinamentos_analytics', 'treinamentos_admins') and policyname like 'module\_access\_%' escape '\')
        or (schemaname='storage' and tablename='objects' and policyname like 'module\_media\_%' escape '\')
  loop
    execute format('drop policy %I on %I.%I',policy_row.policyname,policy_row.schemaname,policy_row.tablename);
  end loop;
end
$$;

drop table private.module_access_legacy_rpc;

commit;
