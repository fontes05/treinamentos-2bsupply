import { NextRequest, NextResponse } from "next/server";

import { requireAdminPermission, roleRank, writeAudit } from "@/lib/admin/server-auth";
import { normalizePermissions, permissionsWithinGrant, type AccessRole } from "@/lib/admin/permissions";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authorization = await requireAdminPermission("users", "edit");
  if (!authorization.ok) return authorization.response;
  const { id } = await context.params;
  const body = await request.json().catch(() => null) as { action?: string } | null;
  if (body?.action !== "password_recovery" && body?.action !== "resend_invite") {
    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: target } = await admin
    .from("treinamentos_admin_profiles")
    .select("id, full_name, status, role, permissions")
    .eq("id", id)
    .maybeSingle();
  if (!target) return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
  if (roleRank(target.role as AccessRole) > roleRank(authorization.profile.role) ||
      !permissionsWithinGrant(normalizePermissions(target.permissions), authorization.profile.permissions)) {
    return NextResponse.json({ error: "Você não possui permissão para esta conta." }, { status: 403 });
  }
  if (target.status === "inactive") {
    return NextResponse.json({ error: "Reative a conta antes de enviar um link de acesso." }, { status: 409 });
  }

  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const { data: recentRequest, error: recentError } = await admin
    .from("treinamentos_admin_audit_log")
    .select("id")
    .eq("target_id", id)
    .in("action", ["user_created", "password_recovery", "resend_invite"])
    .gte("created_at", oneMinuteAgo)
    .limit(1)
    .maybeSingle();
  if (recentError) {
    return NextResponse.json({ error: "Não foi possível verificar o último envio." }, { status: 503 });
  }
  if (recentRequest) {
    return NextResponse.json({ error: "Aguarde um minuto antes de solicitar outro e-mail." }, { status: 429 });
  }

  const redirectTo = new URL("/admin/definir-senha", process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin).href;
  const { data: authData, error: authLookupError } = await admin.auth.admin.getUserById(id);
  if (authLookupError || !authData.user?.email) {
    return NextResponse.json({ error: "A conta não foi encontrada no Supabase Auth." }, { status: 404 });
  }
  if (authData.user.banned_until && Date.parse(authData.user.banned_until) > Date.now()) {
    return NextResponse.json({ error: "A conta está bloqueada." }, { status: 409 });
  }

  // Um usuário que já confirmou o e-mail não pode ser convidado novamente.
  // Se o primeiro convite foi consumido, o caminho recuperável é o reset de senha.
  const useRecovery = target.status === "active" || Boolean(authData.user.email_confirmed_at);
  const email = authData.user.email;
  let emailError: { status?: number; code?: string } | null = null;
  if (useRecovery) {
    const result = await admin.auth.resetPasswordForEmail(email, { redirectTo });
    emailError = result.error;
  } else {
    const result = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: { full_name: target.full_name },
    });
    emailError = result.error;
  }

  if (emailError) {
    if (emailError.status === 429 || emailError.code === "over_email_send_rate_limit") {
      return NextResponse.json({ error: "Limite de envio atingido. Aguarde antes de tentar novamente." }, { status: 429 });
    }
    return NextResponse.json(
      { error: "Não foi possível solicitar o e-mail de acesso. Tente novamente mais tarde." },
      { status: 502 },
    );
  }

  await writeAudit({
    actorId: authorization.profile.id,
    targetId: id,
    action: useRecovery ? "password_recovery" : "resend_invite",
    changes: { requested_action: body.action },
  });
  return NextResponse.json({
    message: useRecovery
      ? "Link de recuperação solicitado. O provedor de e-mail ainda pode aplicar fila ou limite de envio."
      : "Novo convite solicitado. O provedor de e-mail ainda pode aplicar fila ou limite de envio.",
  });
}
