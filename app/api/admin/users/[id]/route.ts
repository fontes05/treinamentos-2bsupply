import { NextRequest, NextResponse } from "next/server";

import {
  normalizePermissions,
  permissionsWithinGrant,
  type AccessRole,
} from "@/lib/admin/permissions";
import { requireAdminPermission, roleRank, writeAudit } from "@/lib/admin/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const ROLES = new Set<AccessRole>(["super_admin", "admin", "editor", "viewer", "custom"]);

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authorization = await requireAdminPermission("users", "edit");
  if (!authorization.ok) return authorization.response;
  const { id } = await context.params;
  const admin = getSupabaseAdmin();
  const { data: target, error: targetError } = await admin
    .from("treinamentos_admin_profiles")
    .select("id, full_name, email, role, status, permissions")
    .eq("id", id)
    .maybeSingle();
  if (targetError || !target) return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400 }); }
  const fullName = typeof body.fullName === "string" ? body.fullName.trim().slice(0, 160) : target.full_name;
  const role = (body.role ?? target.role) as AccessRole;
  let status = body.status === "active" || body.status === "inactive" ? body.status : target.status;
  if (target.status === "invited" && status === "active") {
    return NextResponse.json({ error: "A conta precisa concluir a definição de senha." }, { status: 409 });
  }
  if (target.status === "inactive" && status === "active") {
    const { data: lastChange, error: auditError } = await admin
      .from("treinamentos_admin_audit_log")
      .select("changes")
      .eq("target_id", id)
      .eq("action", "user_deactivated")
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (auditError) return NextResponse.json({ error: "Não foi possível verificar o estado anterior da conta." }, { status: 503 });
    if (lastChange?.changes?.before?.status === "invited") status = "invited";
  }
  const permissions = body.permissions ? normalizePermissions(body.permissions) : normalizePermissions(target.permissions);

  if (fullName.length < 3 || !ROLES.has(role)) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  if (id === authorization.profile.id && (role !== target.role || status !== "active" || body.permissions)) {
    return NextResponse.json({ error: "Você não pode alterar seu próprio perfil, status ou permissões." }, { status: 403 });
  }
  if (roleRank(target.role as AccessRole) > roleRank(authorization.profile.role) ||
      !permissionsWithinGrant(normalizePermissions(target.permissions), authorization.profile.permissions)) {
    return NextResponse.json({ error: "Você não pode modificar uma conta com privilégios superiores aos seus." }, { status: 403 });
  }
  if (roleRank(role) > roleRank(authorization.profile.role) || !permissionsWithinGrant(permissions, authorization.profile.permissions)) {
    return NextResponse.json({ error: "A alteração concederia privilégios superiores aos seus." }, { status: 403 });
  }

  const before = { full_name: target.full_name, role: target.role, status: target.status, permissions: target.permissions };
  const { data: updated, error: updateError } = await admin
    .from("treinamentos_admin_profiles")
    .update({ full_name: fullName, role, status, permissions, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", target.status)
    .eq("role", target.role)
    .eq("permissions", JSON.stringify(target.permissions))
    .select("id")
    .maybeSingle();
  if (updateError || !updated) return NextResponse.json({ error: "Não foi possível salvar. Verifique o status e a proteção do último Super Administrador." }, { status: 409 });

  const { error: authError } = await admin.auth.admin.updateUserById(id, {
    ban_duration: status === "inactive" ? "876000h" : "none",
    user_metadata: { full_name: fullName },
  });
  if (authError) {
    await admin.from("treinamentos_admin_profiles").update(before).eq("id", id);
    return NextResponse.json({ error: `A alteração foi revertida: ${authError.message}` }, { status: 502 });
  }

  await writeAudit({
    actorId: authorization.profile.id,
    targetId: id,
    action: status === "inactive" && status !== target.status
      ? "user_deactivated"
      : status === "active" && status !== target.status ? "user_activated" : "user_updated",
    changes: { before, after: { full_name: fullName, role, status, permissions } },
  });
  return NextResponse.json({ message: "Usuário atualizado com sucesso." });
}
