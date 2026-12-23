import { NextResponse } from "next/server";

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  hasPermission,
  normalizePermissions,
  type AccessRole,
  type AdminModule,
  type PermissionAction,
  type PermissionMap,
} from "@/lib/admin/permissions";

export type AdminProfile = {
  id: string;
  full_name: string;
  email: string;
  role: AccessRole;
  status: "active" | "inactive" | "invited";
  permissions: PermissionMap;
  created_at: string;
  updated_at: string;
  created_by: string | null;
};

type AuthorizationResult =
  | { ok: true; profile: AdminProfile }
  | { ok: false; response: NextResponse };

export async function requireAdminPermission(
  moduleKey: AdminModule,
  action: PermissionAction = "view",
): Promise<AuthorizationResult> {
  const authorization = await requireActiveAdmin();
  if (!authorization.ok) return authorization;

  if (!hasPermission(authorization.profile.permissions, moduleKey, action)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Você não possui permissão para esta operação." }, { status: 403 }),
    };
  }

  return authorization;
}

export async function requireActiveAdmin(): Promise<AuthorizationResult> {
  const sessionClient = await createServerSupabaseClient();
  const { data: claimsData, error: claimsError } = await sessionClient.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (claimsError || !userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Sessão inválida ou expirada." }, { status: 401 }),
    };
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("treinamentos_admin_profiles")
    .select("id, full_name, email, role, status, permissions, created_at, updated_at, created_by")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data || data.status !== "active") {
    return {
      ok: false,
      response: NextResponse.json({ error: "Acesso administrativo não autorizado." }, { status: 403 }),
    };
  }

  const profile: AdminProfile = {
    ...data,
    role: data.role as AccessRole,
    status: data.status as AdminProfile["status"],
    permissions: normalizePermissions(data.permissions),
  };

  return { ok: true, profile };
}

export function roleRank(role: AccessRole) {
  return { custom: 0, viewer: 1, editor: 2, admin: 3, super_admin: 4 }[role];
}

export async function writeAudit(input: {
  actorId: string;
  targetId: string;
  action: string;
  changes?: Record<string, unknown>;
}) {
  const { error } = await getSupabaseAdmin()
    .from("treinamentos_admin_audit_log")
    .insert({
      actor_id: input.actorId,
      target_id: input.targetId,
      action: input.action,
      changes: input.changes ?? {},
    });
  if (error) throw new Error(`Falha ao registrar auditoria: ${error.message}`);
}
