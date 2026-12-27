begin;

-- Only replace the six observed unconditional write policies. Preserve SELECT.
drop policy if exists "Usuarios autenticados podem criar categorias" on public.treinamentos_categorias;
drop policy if exists "Usuarios autenticados podem editar categorias" on public.treinamentos_categorias;
drop policy if exists "Usuarios autenticados podem excluir categorias" on public.treinamentos_categorias;
drop policy if exists "Authenticated can insert testimonials" on public.treinamentos_depoimentos;
drop policy if exists "Authenticated can update testimonials" on public.treinamentos_depoimentos;
drop policy if exists "Authenticated can delete testimonials" on public.treinamentos_depoimentos;

do $$
declare
  target record;
  write_rule record;
  predicate text;
  authenticated_clause text;
  anonymous_clause text;
begin
  for target in select * from (values
    ('treinamentos_categorias', 'categories'),
    ('treinamentos_depoimentos', 'testimonials')
  ) as targets(table_name, module_name)
  loop
    execute format('alter table public.%I enable row level security', target.table_name);

    for write_rule in select * from (values
      ('insert', 'create', 'with check (%s)'),
      ('update', 'edit', 'using (%s) with check (%s)'),
      ('delete', 'delete', 'using (%s)')
    ) as rules(operation, action_name, clause_format)
    loop
      -- Match application permission normalization and require an active profile.
      predicate := format('(select private.has_admin_permission(%L, %L) and private.has_admin_permission(%L, %L))',
        target.module_name, 'view', target.module_name, write_rule.action_name);
      authenticated_clause := format(write_rule.clause_format, predicate, predicate);
      anonymous_clause := format(write_rule.clause_format, 'false', 'false');

      execute format('create policy %I on public.%I for %s to authenticated %s',
        'module_write_' || write_rule.operation || '_allow', target.table_name,
        write_rule.operation, authenticated_clause);

      -- A restrictive policy is ANDed even if another permissive policy grants the write.
      execute format('create policy %I on public.%I as restrictive for %s to authenticated %s',
        'module_write_' || write_rule.operation || '_guard', target.table_name,
        write_rule.operation, authenticated_clause);

      execute format('create policy %I on public.%I as restrictive for %s to anon %s',
        'module_write_' || write_rule.operation || '_deny_anon', target.table_name,
        write_rule.operation, anonymous_clause);
    end loop;
  end loop;
end
$$;

commit;
