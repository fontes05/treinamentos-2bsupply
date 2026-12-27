import type { SupabaseClient } from "@supabase/supabase-js";
import { hasPermission, normalizePermissions, type AdminModule, type PermissionAction } from "./permissions";

export async function hasClientAdminPermission(
  client: SupabaseClient,
  module: AdminModule,
  action: PermissionAction,
) {
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) return false;
  const { data, error } = await client.from("treinamentos_admin_profiles")
    .select("status, permissions").eq("id", auth.user.id).maybeSingle();
  return !error && data?.status === "active" &&
    hasPermission(normalizePermissions(data.permissions), module, action);
}
