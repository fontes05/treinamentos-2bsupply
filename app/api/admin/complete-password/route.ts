import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { isSameSiteOrigin } from "@/lib/admin/request-origin";

import { ADMIN_AUTH_FLOW_COOKIE, verifyAdminAuthFlowToken } from "@/lib/admin/auth-flow";
import { writeAudit } from "@/lib/admin/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { password?: string; confirmation?: string; sessionId?: string } | null;
  if (!isSameSiteOrigin(request)) {
    return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  }
  if (!body || typeof body.password !== "string" || body.password.length < 10 || body.password.length > 128) {
    return NextResponse.json({ error: "A senha deve possuir entre 10 e 128 caracteres." }, { status: 400 });
  }
  if (body.password !== body.confirmation) {
    return NextResponse.json({ error: "As senhas não coincidem." }, { status: 400 });
  }

  const cookieStore = await cookies();
  const flow = verifyAdminAuthFlowToken(cookieStore.get(ADMIN_AUTH_FLOW_COOKIE)?.value);
  if (!flow || flow.sessionId !== body.sessionId) return NextResponse.json({ error: "A sessão mudou ou o link expirou. Solicite um novo link." }, { status: 401 });

  const sessionClient = await createServerSupabaseClient();
  const { data, error } = await sessionClient.auth.getUser();
  const { data: claims } = await sessionClient.auth.getClaims();
  if (error || data.user?.id !== flow.userId || claims?.claims.session_id !== flow.sessionId) {
    return NextResponse.json({ error: "A sessão não corresponde ao destinatário do link." }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  const { data: profile, error: profileError } = await admin
    .from("treinamentos_admin_profiles")
    .select("status")
    .eq("id", flow.userId)
    .maybeSingle();
  if (profileError || !profile || profile.status === "inactive") {
    return NextResponse.json({ error: "Esta conta não está autorizada." }, { status: 403 });
  }

  const { error: passwordError } = await sessionClient.auth.updateUser({ password: body.password });
  if (passwordError) {
    if (passwordError.code === "same_password") {
      return NextResponse.json({ error: "Escolha uma senha diferente da atual para concluir." }, { status: 400 });
    }
    return NextResponse.json({ error: passwordError.code === "weak_password"
      ? "A senha não atende à política de segurança. Escolha uma senha mais forte."
      : "Não foi possível atualizar a senha. Tente novamente ou solicite um novo link." }, { status: 400 });
  }

  if (profile.status === "invited") {
    const { data: activated, error: activationError } = await admin
      .from("treinamentos_admin_profiles")
      .update({ status: "active", updated_at: new Date().toISOString() })
      .eq("id", flow.userId)
      .eq("status", "invited")
      .select("id")
      .maybeSingle();
    if (activationError || !activated) {
      return NextResponse.json({ error: "A senha foi salva, mas o perfil não pôde ser ativado. Solicite um novo link se o problema persistir." }, { status: 409 });
    }
    try {
      await writeAudit({ actorId: flow.userId, targetId: flow.userId, action: "user_activated", changes: { source: flow.flow } });
    } catch {
      console.error("Falha ao registrar a auditoria de conclusão de acesso.");
      await admin.from("treinamentos_admin_profiles").update({ status: "invited" }).eq("id", flow.userId).eq("status", "active");
      return NextResponse.json({ error: "A senha foi salva. Solicite um novo link para concluir a ativação." }, { status: 503 });
    }
  }

  cookieStore.delete(ADMIN_AUTH_FLOW_COOKIE);
  return NextResponse.json({ message: "Senha atualizada com segurança." });
}
