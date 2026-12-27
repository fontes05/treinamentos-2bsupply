begin;

-- Preserve production predicates and grants. Restrictive guards compose with
-- permissive legacy policies without allowing those policies to override RBAC.
do $$
declare
  t record;
  op record;
  read_gate text;
  write_gate text;
  clause text;
begin
  for t in select * from (values
    ('treinamentos_categorias', 'categories', 'ativo'),
    ('treinamentos_cursos', 'trainings', 'status = ''publicado'''),
    ('treinamentos_banners', 'banners', 'true'),
    ('treinamentos_redirects', 'redirects', 'ativo'),
    ('treinamentos_curso_professores', 'trainings', 'exists (select 1 from public.treinamentos_cursos c where c.id = curso_id and c.status = ''publicado'')'),
    ('treinamentos_aulas_extras', 'trainings', 'ativo and exists (select 1 from public.treinamentos_cursos c where c.id = curso_id and c.status = ''publicado'')'),
    ('treinamentos_beneficios', 'trainings', 'ativo and exists (select 1 from public.treinamentos_cursos c where c.id = curso_id and c.status = ''publicado'')'),
    ('treinamentos_certificados', 'trainings', 'ativo and exists (select 1 from public.treinamentos_cursos c where c.id = curso_id and c.status = ''publicado'')'),
    ('treinamentos_modulos', 'trainings', 'ativo and exists (select 1 from public.treinamentos_cursos c where c.id = curso_id and c.status = ''publicado'')'),
    ('treinamentos_videos', 'trainings', 'ativo and exists (select 1 from public.treinamentos_cursos c where c.id = curso_id and c.status = ''publicado'')'),
    ('treinamentos_professores', 'trainings', 'ativo and exists (select 1 from public.treinamentos_curso_professores cp join public.treinamentos_cursos c on c.id = cp.curso_id where cp.professor_id = treinamentos_professores.id and c.status = ''publicado'')'),
    ('treinamentos_receitas', 'profitability', 'false'),
    ('treinamentos_custos', 'profitability', 'false'),
    ('treinamentos_hotmart_vendas', null, 'false'),
    ('treinamentos_hotmart_clientes', null, 'false'),
    ('treinamentos_newsletter', null, 'false'),
    ('treinamentos_analytics', null, 'false'),
    ('treinamentos_admins', null, 'false')
  ) as targets(table_name, module_name, public_read)
  loop
    execute format('alter table public.%I enable row level security', t.table_name);

    read_gate := case t.table_name
      when 'treinamentos_hotmart_vendas' then '(select private.has_admin_permission(''profitability'', ''view''))'
      when 'treinamentos_hotmart_clientes' then '(select private.has_admin_permission(''enrollments'', ''view''))'
      when 'treinamentos_newsletter' then '(select private.has_admin_permission(''enrollments'', ''view''))'
      when 'treinamentos_analytics' then '(select private.has_admin_permission(''reports'', ''view'') or private.has_admin_permission(''dashboard'', ''view''))'
      when 'treinamentos_admins' then 'false'
      else format('(select private.has_admin_permission(%L, ''view''))', t.module_name)
    end;
    read_gate := format('(%s) or (%s)', t.public_read, read_gate);

    execute format('create policy module_access_read_guard on public.%I as restrictive for select to authenticated using (%s)', t.table_name, read_gate);
    execute format('create policy module_access_read_allow on public.%I for select to authenticated using (%s)', t.table_name, read_gate);
    execute format('create policy module_access_anon_read_guard on public.%I as restrictive for select to anon using (%s)', t.table_name, t.public_read);

    -- The earlier migration already owns category write authorization.
    if t.table_name = 'treinamentos_categorias' then
      continue;
    end if;

    for op in select * from (values
      ('insert','create','with check (%s)'),
      ('update','edit','using (%s) with check (%s)'),
      ('delete','delete','using (%s)')
    ) as actions(command, action, template)
    loop
      -- Existing public intake remains available. Administrative modification of
      -- newsletter entries is not an operation offered by the application.
      if op.command = 'insert' and t.table_name in ('treinamentos_newsletter','treinamentos_analytics') then
        continue;
      end if;
      write_gate := case when t.module_name is null then 'false' else
        format('(select private.has_admin_permission(%L, ''view'') and private.has_admin_permission(%L, %L))',
               t.module_name, t.module_name, op.action)
      end;
      clause := format(op.template, write_gate, write_gate);
      execute format('create policy %I on public.%I as restrictive for %s to authenticated %s', 'module_access_' || op.command || '_guard', t.table_name, op.command, clause);
      if t.module_name is not null then
        execute format('create policy %I on public.%I for %s to authenticated %s', 'module_access_' || op.command || '_allow', t.table_name, op.command, clause);
      end if;
      execute format('create policy %I on public.%I as restrictive for %s to anon %s', 'module_access_anon_' || op.command || '_guard', t.table_name, op.command, format(op.template,'false','false'));
    end loop;
  end loop;
end
$$;

-- Preserve original RPC definitions for the coordinated rollback. Their ACLs
-- remain untouched; the replacements run under the caller and check profiles
-- and the SELECT policy on the aggregate's input table.
create table private.module_access_legacy_rpc (
  signature text primary key,
  definition text not null
);
revoke all on private.module_access_legacy_rpc from public, anon, authenticated;
insert into private.module_access_legacy_rpc
select sig, pg_get_functiondef(sig::regprocedure) from (values
  ('public.treinamentos_relatorios_admin()'),
  ('public.treinamentos_relatorios_admin_periodo(timestamp with time zone,timestamp with time zone)')
) as functions(sig);

do $replace_rpc$
declare
  arguments text := pg_get_function_arguments('public.treinamentos_relatorios_admin_periodo(timestamp with time zone,timestamp with time zone)'::regprocedure);
begin
  execute format($definition$
create or replace function public.treinamentos_relatorios_admin_periodo(%s)
returns table(curso_slug text, curso_titulo text, cliques_curso bigint, cliques_inscricao bigint, cliques_previa bigint)
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise insufficient_privilege using message = 'Acesso negado.';
  end if;
  if not (private.has_admin_permission('reports','view') or private.has_admin_permission('dashboard','view')) then
    raise insufficient_privilege using message = 'Acesso negado.';
  end if;

  return query
  select a.curso_slug, max(a.curso_titulo)::text,
         count(*) filter (where a.evento = 'curso_click'),
         count(*) filter (where a.evento = 'inscricao_click'),
         count(*) filter (where a.evento = 'previa_click')
    from public.treinamentos_analytics a
   where a.curso_slug is not null
     and (p_data_inicio is null or a.created_at >= p_data_inicio)
     and (p_data_fim is null or a.created_at <= p_data_fim)
   group by a.curso_slug
   order by 3 desc, 2 asc;
end
$$;
$definition$, arguments);
end
$replace_rpc$;

create or replace function public.treinamentos_relatorios_admin()
returns table(curso_slug text, curso_titulo text, cliques_curso bigint, cliques_inscricao bigint, cliques_previa bigint)
language sql stable security invoker set search_path = ''
as $$
  select * from public.treinamentos_relatorios_admin_periodo(null::timestamptz, null::timestamptz);
$$;

-- Keep unrelated buckets untouched. For existing public media buckets only
-- guard writes: the website still uses their public URLs.
do $$
declare
  op record;
  bucket_scope constant text := '(bucket_id in (''treinamentos-media'',''treinamentos-banners'',''treinamentos-depoimentos''))';
  module_expr constant text := $expr$case
    when bucket_id='treinamentos-banners' then 'banners'
    when bucket_id='treinamentos-depoimentos' then 'testimonials'
    when split_part(name,'/',1)='categorias' then 'categories'
    when split_part(name,'/',1) in ('cursos','professores','certificados') then 'trainings'
    else null end$expr$;
  allowed text;
begin
  execute format(
    'create policy module_media_read_allow on storage.objects for select to authenticated using ((%s) and private.has_admin_permission((%s), ''view''))',
    bucket_scope, module_expr
  );

  for op in select * from (values
    ('insert','create','with check (%s)'),
    ('update','edit','using (%s) with check (%s)'),
    ('delete','delete','using (%s)')
  ) as actions(command, action, template)
  loop
    allowed := format('(%s) and private.has_admin_permission((%s), ''view'') and (private.has_admin_permission((%s), %L)%s)',
      bucket_scope,module_expr,module_expr,op.action,
      case when op.command='insert' then format(' or private.has_admin_permission((%s), ''edit'')',module_expr) else '' end);
    execute format('create policy %I on storage.objects for %s to authenticated %s', 'module_media_' || op.command || '_allow', op.command, format(op.template,allowed,allowed));
    execute format('create policy %I on storage.objects as restrictive for %s to authenticated %s', 'module_media_' || op.command || '_guard', op.command, format(op.template,'not ' || bucket_scope || ' or (' || allowed || ')','not ' || bucket_scope || ' or (' || allowed || ')'));
    execute format('create policy %I on storage.objects as restrictive for %s to anon %s', 'module_media_anon_' || op.command || '_guard',op.command,format(op.template,'not ' || bucket_scope,'not ' || bucket_scope));
  end loop;
end
$$;

commit;
