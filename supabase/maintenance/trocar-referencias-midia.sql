-- Run with psql from a private folder containing midia-referencias.csv.
-- CSV columns in order: tabela,registro,coluna,anterior,nova.
-- For rollback, swap the two URL columns in the verified manifest.
\set ON_ERROR_STOP on
begin;
create temporary table media_refs (
  tabela text not null, registro text not null, coluna text not null,
  anterior text not null, nova text not null, primary key(tabela, registro, coluna)
) on commit drop;
\copy media_refs (tabela,registro,coluna,anterior,nova) FROM 'midia-referencias.csv' CSV HEADER
do $$
declare
  ref record;
  changed integer;
begin
  if not exists (select 1 from media_refs) then
    raise exception 'Manifesto de midia vazio';
  end if;
  for ref in select * from media_refs order by tabela, registro, coluna loop
    if (ref.tabela, ref.coluna) not in (
      ('treinamentos_cursos','imagem_url'), ('treinamentos_categorias','icone_svg_url'),
      ('treinamentos_certificados','imagem_url'), ('treinamentos_professores','foto_url')
    ) or ref.anterior = ref.nova or not (
      (ref.nova ~ '^/api/midia/(cursos|professores|categorias|certificados)/[a-f0-9-]{36}[.](jpg|png|webp|svg)$'
        and ref.anterior ~ '^https?://[^/]+/storage/v1/object/public/')
      or
      (ref.anterior ~ '^/api/midia/(cursos|professores|categorias|certificados)/[a-f0-9-]{36}[.](jpg|png|webp|svg)$'
        and ref.nova ~ '^https?://[^/]+/storage/v1/object/public/')
    ) then
      raise exception 'Referencia de midia fora do manifesto permitido';
    end if;
    if (ref.tabela = 'treinamentos_categorias') is distinct from
       ((case when ref.nova like '/api/midia/%' then ref.nova else ref.anterior end) like '/api/midia/categorias/%') then
      raise exception 'Referencia de midia pertence a outro modulo';
    end if;
    if ref.nova like '/api/midia/%' and not exists (
      select 1 from storage.objects where bucket_id = 'treinamentos-privado'
        and name = substr(ref.nova, length('/api/midia/') + 1)
    ) then
      raise exception 'Objeto de destino ausente';
    end if;
    execute format('update public.%I set %I = $1 where id::text = $2 and %I = $3', ref.tabela, ref.coluna, ref.coluna)
      using ref.nova, ref.registro, ref.anterior;
    get diagnostics changed = row_count;
    if changed <> 1 then
      raise exception 'Referencia alterada desde o inventario: % % %', ref.tabela, ref.registro, ref.coluna;
    end if;
  end loop;
end;
$$;
commit;