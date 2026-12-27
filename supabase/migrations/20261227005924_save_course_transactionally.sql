begin;

-- Stable snapshot for optimistic concurrency, including children and shared teachers.
create function public.treinamentos_curso_revisao(p_id uuid)
returns text language sql stable security invoker set search_path = '' as $$
  select pg_catalog.md5(pg_catalog.jsonb_build_array(
    to_jsonb(c),
    (select jsonb_agg(to_jsonb(x) order by x.id) from public.treinamentos_modulos x where x.curso_id = c.id),
    (select jsonb_agg(to_jsonb(x) order by x.id) from public.treinamentos_aulas_extras x where x.curso_id = c.id),
    (select jsonb_agg(to_jsonb(x) order by x.id) from public.treinamentos_beneficios x where x.curso_id = c.id),
    (select jsonb_agg(to_jsonb(x) order by x.id) from public.treinamentos_certificados x where x.curso_id = c.id),
    (select jsonb_agg(jsonb_build_array(to_jsonb(x), to_jsonb(p)) order by x.professor_id)
       from public.treinamentos_curso_professores x
       join public.treinamentos_professores p on p.id = x.professor_id
       where x.curso_id = c.id)
  )::text)
  from public.treinamentos_cursos c
  where c.id = p_id and private.has_admin_permission('trainings', 'view');
$$;

-- Only the private aggregate writer calls this helper. Every table and field
-- list comes from constants in that writer. PostgreSQL casts to the real types.
create function private.write_training_fields(target regclass, fields text[], payload jsonb, row_id text default null)
returns text language plpgsql set search_path = '' as $$
declare
  columns text;
  values_sql text;
  affected_id text;
begin
  select string_agg(format('%I', field), ', ' order by field),
         string_agg(format('incoming.%I', field), ', ' order by field)
    into columns, values_sql
    from unnest(fields) field
    where payload ? field;
  if columns is null then
    raise exception 'Dados vazios' using errcode = '22023';
  end if;
  if row_id is null then
    execute format(
      'insert into %s (%s) select %s from jsonb_populate_record(null::%s, $1) incoming returning id::text',
      target, columns, values_sql, target
    ) into affected_id using payload;
    return affected_id;
  end if;

  execute format(
    'update %s target set (%s) = (%s) from jsonb_populate_record(null::%s, $1) incoming
       where target.id::text = $2 and row(%s) is distinct from row(%s)',
    target, columns, values_sql, target,
    (select string_agg(format('target.%I', field), ', ' order by field) from unnest(fields) field where payload ? field),
    values_sql
  ) using payload, row_id;
  return row_id;
end;
$$;

-- The definer is confined to this aggregate and is never exposed in the Data API schema.
-- An editor may maintain the children of this course, without general child INSERT/DELETE.
create function private.save_training(p_id uuid, p_revision text, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  course_fields constant text[] := array[
    'titulo','slug','categoria_id','descricao','titulo_pagina_individual','descricao_pagina_individual',
    'linha_destaque_card','voce_vai_aprender','publico_alvo','porque_aprender','objetivo_geral',
    'beneficios_curso','competencias_desenvolvidas','metodologia_aprendizagem','avaliacao_certificacao',
    'resultado_esperado','seo_titulo','seo_descricao','seo_palavra_chave','imagem_url',
    'video_introdutorio_url','preco_de','preco_para','parcelamento','link_inscricao',
    'nome_botao_curso','botao_compra_html','status'
  ];
  teacher_fields constant text[] := array['nome','cargo','descricao','foto_url','linkedin_url','ativo'];
  course jsonb := p_payload->'course';
  teacher jsonb := p_payload->'teacher';
  teacher_row public.treinamentos_professores;
  course_row public.treinamentos_cursos;
  teacher_id text;
  new_teacher_id text;
  course_id uuid := p_id;
  current_revision text;
  collection record;
  item jsonb;
  item_id text;
  kept text[];
  belongs boolean;
  field text;
begin
  if auth.uid() is null or not private.has_admin_permission('trainings', 'view')
     or not private.has_admin_permission('trainings', case when p_id is null then 'create' else 'edit' end) then
    raise exception 'Sem permissão para gravar treinamento' using errcode = '42501';
  end if;

  if p_payload is null or octet_length(p_payload::text) > 1500000
     or jsonb_typeof(course) is distinct from 'object' or jsonb_typeof(teacher) is distinct from 'object'
     or coalesce(btrim(course->>'titulo'), '') = '' or coalesce(btrim(teacher->>'nome'), '') = ''
     or coalesce(course->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     or coalesce(course->>'status', '') not in ('rascunho','publicado','inativo')
     or coalesce(course->>'categoria_id', '') !~ '^[1-9][0-9]*$'
     or exists (select 1 from jsonb_object_keys(course) k where not k = any(course_fields))
     or exists (select 1 from jsonb_object_keys(teacher) k where not k = any(teacher_fields)) then
    raise exception 'Dados do treinamento inválidos' using errcode = '22023';
  end if;
  course_row := jsonb_populate_record(null::public.treinamentos_cursos, course);
  if not exists (select 1 from public.treinamentos_categorias k where k.id = course_row.categoria_id) then
    raise exception 'Categoria inexistente' using errcode = '22023';
  end if;

  -- Lock ordinary writers too, including other entry points that still update
  -- course metadata. There is one consistent lock order across form saves.
  lock table public.treinamentos_cursos, public.treinamentos_curso_professores,
    public.treinamentos_professores, public.treinamentos_modulos, public.treinamentos_aulas_extras,
    public.treinamentos_beneficios, public.treinamentos_certificados in share row exclusive mode;

  if p_id is not null then
    current_revision := public.treinamentos_curso_revisao(p_id);
    if current_revision is null or current_revision is distinct from p_revision then
      raise sqlstate 'PT409' using message = 'O treinamento mudou. Recarregue a página antes de salvar.';
    end if;
  end if;

  for collection in
    select * from (values
      ('modules', 'public.treinamentos_modulos'::regclass, array['titulo','descricao','ordem']),
      ('extras', 'public.treinamentos_aulas_extras'::regclass, array['titulo','descricao','ordem','grupo_titulo','grupo_ordem']),
      ('benefits', 'public.treinamentos_beneficios'::regclass, array['titulo','descricao','ordem','icone']),
      ('certificates', 'public.treinamentos_certificados'::regclass, array['titulo','descricao','ordem','imagem_url'])
    ) t(key, target, fields)
  loop
    if jsonb_typeof(p_payload->collection.key) is distinct from 'array'
       or jsonb_array_length(p_payload->collection.key) > 300 then
      raise exception 'Coleção de curso inválida' using errcode = '22023';
    end if;
    kept := array[]::text[];
    for item in select value from jsonb_array_elements(p_payload->collection.key) loop
      if jsonb_typeof(item) <> 'object' or coalesce(btrim(item->>'titulo'), '') = ''
         or exists (select 1 from jsonb_object_keys(item) k where k <> 'id' and not k = any(collection.fields)) then
        raise exception 'Item de curso inválido' using errcode = '22023';
      end if;
      execute format('select jsonb_populate_record(null::%s, $1 - ''id'')', collection.target) using item;
      item_id := item->>'id';
      if item_id is not null then
        execute format('select exists (select 1 from %s where id::text = $1 and curso_id = $2 and ativo)', collection.target)
          into belongs using item_id, course_id;
        if not belongs or item_id = any(kept) then
          raise exception 'Item fora do escopo do curso ou repetido' using errcode = '22023';
        end if;
        kept := array_append(kept, item_id);
      end if;
    end loop;
  end loop;

  if p_id is null then
    course_id := private.write_training_fields('public.treinamentos_cursos', course_fields || array['ordem','destaque'],
      course || '{"ordem":0,"destaque":false}')::uuid;
  else
    perform private.write_training_fields('public.treinamentos_cursos', course_fields, course, p_id::text);
  end if;

  select p.* into teacher_row
    from public.treinamentos_curso_professores link
    join public.treinamentos_professores p on p.id = link.professor_id
    where link.curso_id = course_id
    order by link.ordem, link.professor_id limit 1;
  teacher_id := teacher_row.id::text;
  if teacher_id is null then
    new_teacher_id := private.write_training_fields('public.treinamentos_professores', teacher_fields, teacher || '{"ativo":true}');
    insert into public.treinamentos_curso_professores(curso_id, professor_id, papel, ordem)
      select course_id, p.id, 'Professor', 0 from public.treinamentos_professores p where p.id::text = new_teacher_id;
  elsif exists (select 1 from jsonb_each(teacher) e where e.value is distinct from to_jsonb(teacher_row)->e.key) then
    if exists (select 1 from public.treinamentos_curso_professores link
       where link.professor_id = teacher_row.id and link.curso_id <> course_id) then
      new_teacher_id := private.write_training_fields('public.treinamentos_professores', teacher_fields, to_jsonb(teacher_row) || teacher);
      update public.treinamentos_curso_professores link
      set professor_id = (select p.id from public.treinamentos_professores p where p.id::text = new_teacher_id)
      where link.professor_id = teacher_row.id and link.curso_id = course_id;
    else
      perform private.write_training_fields('public.treinamentos_professores', teacher_fields, teacher, teacher_id);
    end if;
  end if;

  for collection in
    select * from (values
      ('modules', 'public.treinamentos_modulos'::regclass, array['titulo','descricao','ordem']),
      ('extras', 'public.treinamentos_aulas_extras'::regclass, array['titulo','descricao','ordem','grupo_titulo','grupo_ordem']),
      ('benefits', 'public.treinamentos_beneficios'::regclass, array['titulo','descricao','ordem','icone']),
      ('certificates', 'public.treinamentos_certificados'::regclass, array['titulo','descricao','ordem','imagem_url'])
    ) t(key, target, fields)
  loop
    kept := array[]::text[];
    for item in select value from jsonb_array_elements(p_payload->collection.key) loop
      item_id := private.write_training_fields(collection.target, collection.fields || array['curso_id','ativo'],
        item - 'id' || jsonb_build_object('curso_id', course_id, 'ativo', true), item->>'id');
      kept := array_append(kept, item_id);
    end loop;
    -- Deactivate removed items so foreign keys and historic identifiers survive.
    execute format('update %s set ativo = false where curso_id = $1 and ativo and not (id::text = any($2))', collection.target)
      using course_id, kept;
  end loop;
  return course_id;
end;
$$;

create function public.treinamentos_gravar_curso(p_id uuid, p_revision text, p_payload jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.save_training(p_id, p_revision, p_payload);
$$;

revoke all on function private.write_training_fields(regclass,text[],jsonb,text) from public, anon, authenticated, service_role;
revoke all on function private.save_training(uuid,text,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.treinamentos_gravar_curso(uuid,text,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.treinamentos_curso_revisao(uuid) from public, anon, authenticated, service_role;
grant execute on function private.save_training(uuid,text,jsonb), public.treinamentos_gravar_curso(uuid,text,jsonb),
  public.treinamentos_curso_revisao(uuid) to authenticated;

commit;