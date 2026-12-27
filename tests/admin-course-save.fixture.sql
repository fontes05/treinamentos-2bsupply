-- Only for the isolated QA project. Extend the authorization fixture with the
-- fields used by the course editor, retaining earlier synthetic records.
begin;
alter table public.treinamentos_modulos
  alter column nome drop not null,
  add column titulo text,
  add column descricao text,
  add column ordem integer;
alter table public.treinamentos_aulas_extras
  alter column nome drop not null,
  add column titulo text,
  add column descricao text,
  add column ordem integer,
  add column grupo_titulo text,
  add column grupo_ordem integer;
alter table public.treinamentos_beneficios
  alter column nome drop not null,
  add column titulo text,
  add column descricao text,
  add column ordem integer,
  add column icone text;
alter table public.treinamentos_certificados
  alter column nome drop not null,
  add column titulo text,
  add column descricao text,
  add column ordem integer,
  add column imagem_url text,
  add constraint qa_certificate_failure check (titulo <> 'QA FAIL AFTER WRITES');
alter table public.treinamentos_professores
  add column cargo text,
  add column descricao text,
  add column foto_url text,
  add column linkedin_url text;
alter table public.treinamentos_curso_professores
  add column papel text,
  add column ordem integer;
commit;