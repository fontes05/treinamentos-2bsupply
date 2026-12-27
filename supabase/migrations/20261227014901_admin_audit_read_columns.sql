begin;

do $$
begin
  if not (select relrowsecurity from pg_class
      where oid = 'public.treinamentos_admin_audit_log'::regclass)
    or not exists (
      select 1 from pg_trigger
      where tgrelid = 'public.treinamentos_admin_audit_log'::regclass
        and tgname = 'treinamentos_admin_audit_immutable'
        and tgenabled in ('O', 'A')
    ) then
    raise exception 'A RLS e o trigger de imutabilidade da auditoria precisam estar ativos.';
  end if;
  if exists (select 1 from unnest(array['id','target_id','action','created_at','changes']) as col
      where has_column_privilege('service_role','public.treinamentos_admin_audit_log',col,'SELECT'))
    or has_any_column_privilege('service_role','public.treinamentos_admin_audit_log','UPDATE')
    or has_table_privilege('service_role','public.treinamentos_admin_audit_log','DELETE')
    or has_table_privilege('service_role','public.treinamentos_admin_audit_log','TRUNCATE') then
    raise exception 'Os privilégios de auditoria mudaram desde a conferência de produção.';
  end if;
end;
$$;

grant select (id, target_id, action, created_at, changes)
  on public.treinamentos_admin_audit_log to service_role;

commit;