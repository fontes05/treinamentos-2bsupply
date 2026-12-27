begin;
drop function public.treinamentos_gravar_curso(uuid,text,jsonb);
drop function private.save_training(uuid,text,jsonb);
drop function private.write_training_fields(regclass,text[],jsonb,text);
drop function public.treinamentos_curso_revisao(uuid);
commit;