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
  const status = body.status === "active" || body.status === "inactive" || body.status === "invited" ? body.status : target.status;
  const permissions = body.permissions ? normalizePermissions(body.permissions) : normalizePermissions(target.permissions);

  if (fullName.length < 3 || !ROLES.has(role)) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  if (id === authorization.profile.id && (role !== target.role || status !== "active" || body.permissions)) {
    return NextResponse.json({ error: "Você não pode alterar seu próprio perfil, status ou permissões." }, { status: 403 });
  }
  if (target.role === "super_admin" && authorization.profile.role !== "super_admin") {
    return NextResponse.json({ error: "Somente um Super Administrador pode alterar outro Super Administrador." }, { status: 403 });
  }
  if (roleRank(role) > roleRank(authorization.profile.role) || !permissionsWithinGrant(permissions, authorization.profile.permissions)) {
    return NextResponse.json({ error: "A alteração concederia privilégios superiores aos seus." }, { status: 403 });
  }

  const before = { full_name: target.full_name, role: target.role, status: target.status, permissions: target.permissions };
  const { error: updateError } = await admin
    .from("treinamentos_admin_profiles")
    .update({ full_name: fullName, role, status, permissions, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 409 });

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
    action: status !== target.status ? (status === "active" ? "user_activated" : "user_deactivated") : "user_updated",
    changes: { before, after: { full_name: fullName, role, status, permissions } },
  });
  return NextResponse.json({ message: "Usuário atualizado com sucesso." });
}
