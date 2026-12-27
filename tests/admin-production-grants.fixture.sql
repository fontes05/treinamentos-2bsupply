-- Only in the disposable QA stack. Replace permissive test ACLs with the
-- relevant production CRUD grants captured before the release.
begin;
revoke select, insert, update, delete on public.treinamentos_cursos from service_role;
revoke select, insert, update, delete on public.treinamentos_hotmart_clientes from anon, authenticated;
revoke select, update, delete on public.treinamentos_admin_audit_log from service_role;
commit;