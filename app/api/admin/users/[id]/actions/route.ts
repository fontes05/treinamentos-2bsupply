import { NextRequest, NextResponse } from "next/server";

import { requireAdminPermission, writeAudit } from "@/lib/admin/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authorization = await requireAdminPermission("users", "edit");
  if (!authorization.ok) return authorization.response;
  const { id } = await context.params;
  const body = await request.json().catch(() => ({})) as { action?: string };
  if (body.action !== "password_recovery" && body.action !== "resend_invite") {
    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: target } = await admin
    .from("treinamentos_admin_profiles")
    .select("id, email, full_name, status")
    .eq("id", id)
    .maybeSingle();
  if (!target) return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });

  const redirectTo = `${process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin}/admin/definir-senha`;
  let emailError: { message: string } | null = null;
  if (body.action === "password_recovery") {
    const result = await admin.auth.resetPasswordForEmail(target.email, { redirectTo });
    emailError = result.error;
  } else {
    const result = await admin.auth.admin.inviteUserByEmail(target.email, {
      redirectTo,
      data: { full_name: target.full_name },
    });
    emailError = result.error;
  }

  if (emailError) {
    return NextResponse.json(
      { error: `O Supabase não confirmou o envio. Verifique SMTP e URLs de redirecionamento: ${emailError.message}` },
      { status: 502 },
    );
  }

  await writeAudit({
    actorId: authorization.profile.id,
    targetId: id,
    action: body.action,
    changes: { email: target.email },
  });
  return NextResponse.json({ message: body.action === "password_recovery" ? "Recuperação de senha solicitada." : "Reenvio de convite solicitado." });
}
