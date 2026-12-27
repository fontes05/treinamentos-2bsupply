import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { ADMIN_AUTH_FLOW_COOKIE, verifyAdminAuthFlowToken } from "@/lib/admin/auth-flow";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  const flow = verifyAdminAuthFlowToken((await cookies()).get(ADMIN_AUTH_FLOW_COOKIE)?.value);
  if (!flow) return NextResponse.json({ error: "Abra um link válido enviado por e-mail." }, { status: 401 });

  const client = await createServerSupabaseClient();
  const { data } = await client.auth.getUser();
  const { data: claims } = await client.auth.getClaims();
  if (data.user?.id !== flow.userId || claims?.claims.session_id !== flow.sessionId) {
    return NextResponse.json({ error: "A sessão aberta não corresponde ao destinatário do link." }, { status: 401 });
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("treinamentos_admin_profiles")
    .select("email, status")
    .eq("id", flow.userId)
    .maybeSingle();
  if (!profile || profile.status === "inactive") {
    return NextResponse.json({ error: "Esta conta não está autorizada." }, { status: 403 });
  }

  return NextResponse.json({ sessionId: flow.sessionId, email: profile.email }, {
    headers: { "Cache-Control": "no-store" },
  });
}
