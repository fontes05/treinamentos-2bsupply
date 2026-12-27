import { NextRequest, NextResponse } from "next/server";
import { isSameSiteOrigin } from "@/lib/admin/request-origin";

import {
  ADMIN_AUTH_FLOW_COOKIE,
  adminAuthFlowCookieOptions,
  createAdminAuthFlowToken,
  type AdminAuthFlow,
} from "@/lib/admin/auth-flow";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { flow?: AdminAuthFlow; tokenHash?: string } | null;
  if (!body || (body.flow !== "invite" && body.flow !== "recovery") ||
      typeof body.tokenHash !== "string" || !/^[\w-]{16,256}$/.test(body.tokenHash) ||
      !isSameSiteOrigin(request)) {
    return NextResponse.json({ error: "Fluxo de autenticação inválido." }, { status: 400 });
  }

  const sessionClient = await createServerSupabaseClient();
  const { data, error } = await sessionClient.auth.verifyOtp({ token_hash: body.tokenHash, type: body.flow });
  if (error || !data.user || !data.session) {
    return NextResponse.json({ error: "O link é inválido, expirou ou já foi utilizado." }, { status: 401 });
  }

  const { data: profile, error: profileError } = await getSupabaseAdmin()
    .from("treinamentos_admin_profiles")
    .select("status")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError || !profile) {
    await sessionClient.auth.signOut({ scope: "local" });
    return NextResponse.json({ error: "Esta conta não possui perfil administrativo." }, { status: 403 });
  }
  if (profile.status === "inactive") {
    await sessionClient.auth.signOut({ scope: "local" });
    return NextResponse.json({ error: "Esta conta foi desativada por um administrador." }, { status: 403 });
  }
  if (body.flow === "invite" && profile.status !== "invited") {
    await sessionClient.auth.signOut({ scope: "local" });
    return NextResponse.json({ error: "Este convite já foi concluído. Entre com sua senha ou solicite uma recuperação." }, { status: 409 });
  }

  const response = NextResponse.json({ message: "Identidade validada." });
  const { data: claims } = await sessionClient.auth.getClaims(data.session.access_token);
  const sessionId = claims?.claims.session_id;
  if (typeof sessionId !== "string" || claims?.claims.sub !== data.user.id) {
    await sessionClient.auth.signOut({ scope: "local" });
    return NextResponse.json({ error: "Não foi possível validar a sessão do link." }, { status: 401 });
  }
  response.cookies.set(
    ADMIN_AUTH_FLOW_COOKIE,
    createAdminAuthFlowToken(data.user.id, sessionId, body.flow),
    adminAuthFlowCookieOptions,
  );
  return response;
}
