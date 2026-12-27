begin;

do $$
declare
  table_name text;
  operation text;
  suffix text;
begin
  foreach table_name in array array['treinamentos_categorias','treinamentos_depoimentos'] loop
    foreach operation in array array['insert','update','delete'] loop
      foreach suffix in array array['allow','guard','deny_anon'] loop
        execute format('drop policy %I on public.%I',
          'module_write_' || operation || '_' || suffix, table_name);
      end loop;
    end loop;
  end loop;
end
$$;

-- Original policies. This rollback reopens the legacy write exposure.
create policy "Usuarios autenticados podem criar categorias"
  on public.treinamentos_categorias for insert to authenticated with check (true);
create policy "Usuarios autenticados podem editar categorias"
  on public.treinamentos_categorias for update to authenticated using (true) with check (true);
create policy "Usuarios autenticados podem excluir categorias"
  on public.treinamentos_categorias for delete to authenticated using (true);

create policy "Authenticated can insert testimonials"
  on public.treinamentos_depoimentos for insert to authenticated with check (true);
create policy "Authenticated can update testimonials"
  on public.treinamentos_depoimentos for update to authenticated using (true) with check (true);
create policy "Authenticated can delete testimonials"
  on public.treinamentos_depoimentos for delete to authenticated using (true);

commit;
