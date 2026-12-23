-- Executar somente após reverter a aplicação e exportar perfis/auditoria.
begin;

drop trigger if exists treinamentos_auth_user_activity_updated on auth.users;
drop trigger if exists treinamentos_auth_user_profile_created on auth.users;
drop trigger if exists treinamentos_admin_audit_immutable on public.treinamentos_admin_audit_log;
drop trigger if exists treinamentos_protect_last_super_admin on public.treinamentos_admin_profiles;
drop trigger if exists treinamentos_admin_profiles_updated_at on public.treinamentos_admin_profiles;

drop table if exists public.treinamentos_admin_audit_log;
drop table if exists public.treinamentos_admin_profiles;

drop function if exists private.sync_admin_auth_activity();
drop function if exists private.create_restricted_admin_profile();
drop function if exists private.prevent_admin_audit_mutation();
drop function if exists private.protect_last_super_admin();
drop function if exists private.set_admin_profile_updated_at();
drop function if exists private.has_admin_permission(text, text);
drop function if exists private.admin_permissions_all();

-- O schema private pode conter objetos de outros módulos; não o removemos.
commit;
