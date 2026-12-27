begin;
revoke select (id, target_id, action, created_at, changes)
  on public.treinamentos_admin_audit_log from service_role;
commit;