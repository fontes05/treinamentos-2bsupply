-- Read-only inventory. Export privately. No file bytes or user records.
begin read only;
with refs (tabela, registro, coluna, url, publico) as (
  select 'treinamentos_cursos', id::text, 'imagem_url', imagem_url, status = 'publicado'
    from public.treinamentos_cursos
  union all select 'treinamentos_categorias', id::text, 'icone_svg_url', icone_svg_url, ativo
    from public.treinamentos_categorias
  union all select 'treinamentos_certificados', x.id::text, 'imagem_url', x.imagem_url, x.ativo and c.status = 'publicado'
    from public.treinamentos_certificados x left join public.treinamentos_cursos c on c.id = x.curso_id
  union all select 'treinamentos_professores', p.id::text, 'foto_url', p.foto_url, p.ativo and exists (
    select 1 from public.treinamentos_curso_professores l join public.treinamentos_cursos c on c.id = l.curso_id
    where l.professor_id = p.id and c.status = 'publicado')
    from public.treinamentos_professores p
  union all select 'treinamentos_banners', b.id::text, v.coluna, v.url, true
    from public.treinamentos_banners b cross join lateral (values ('desktop_url', b.desktop_url), ('mobile_url', b.mobile_url)) v(coluna, url)
  union all select 'treinamentos_depoimentos', id::text, 'foto_url', foto_url, true
    from public.treinamentos_depoimentos
)
select tabela, registro, coluna, url, coalesce(publico, false) as publico
from refs where nullif(url, '') is not null order by url, tabela, registro, coluna;

select bucket_id, name, created_at, updated_at
from storage.objects
where bucket_id in ('treinamentos-media','treinamentos-banners','treinamentos-depoimentos','treinamentos-privado')
order by bucket_id, name;

-- Find embedded legacy references outside the dedicated URL fields. Review
-- these before deciding whether any source object can safely be removed.
with content (tabela, registro, dados) as (
  select 'treinamentos_cursos', id::text, to_jsonb(c) - 'imagem_url' from public.treinamentos_cursos c
  union all select 'treinamentos_categorias', id::text, to_jsonb(c) - 'icone_svg_url' from public.treinamentos_categorias c
  union all select 'treinamentos_certificados', id::text, to_jsonb(c) - 'imagem_url' from public.treinamentos_certificados c
  union all select 'treinamentos_professores', id::text, to_jsonb(c) - 'foto_url' from public.treinamentos_professores c
  union all select 'treinamentos_modulos', id::text, to_jsonb(c) from public.treinamentos_modulos c
  union all select 'treinamentos_aulas_extras', id::text, to_jsonb(c) from public.treinamentos_aulas_extras c
  union all select 'treinamentos_beneficios', id::text, to_jsonb(c) from public.treinamentos_beneficios c
  union all select 'treinamentos_videos', id::text, to_jsonb(c) from public.treinamentos_videos c
  union all select 'treinamentos_banners', id::text, to_jsonb(c) - 'desktop_url' - 'mobile_url' from public.treinamentos_banners c
  union all select 'treinamentos_depoimentos', id::text, to_jsonb(c) - 'foto_url' from public.treinamentos_depoimentos c
)
select tabela, registro, campo.key as coluna
from content cross join lateral jsonb_each(dados) campo
where campo.value::text ~ '(/storage/v1/(object|render)/|/api/midia/)'
order by 1,2,3;
rollback;