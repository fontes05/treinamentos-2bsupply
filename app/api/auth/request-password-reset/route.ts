import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { isSameSiteOrigin } from "@/lib/admin/request-origin";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { email?: string } | null;
  if (!isSameSiteOrigin(request)) {
    return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  }
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase().slice(0, 320) : "";
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const redirectTo = new URL("/admin/definir-senha", process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin).href;
  await supabase.auth.resetPasswordForEmail(email, { redirectTo });

  // Resposta deliberadamente uniforme para não revelar quais e-mails existem.
  return NextResponse.json({
    message: "Se houver uma conta elegível para este e-mail, você receberá um link em instantes.",
  }, { status: 202 });
}
