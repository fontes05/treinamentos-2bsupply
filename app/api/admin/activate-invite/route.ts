import { NextResponse } from "next/server";

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST() {
  const sessionClient = await createServerSupabaseClient();
  const { data, error } = await sessionClient.auth.getUser();
  if (error || !data.user) {
    return NextResponse.json({ error: "O link de convite é inválido ou expirou." }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  const { data: profile, error: profileError } = await admin
    .from("treinamentos_admin_profiles")
    .select("status")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError || !profile) {
    return NextResponse.json({ error: "Perfil administrativo não encontrado." }, { status: 403 });
  }
  if (profile.status === "inactive") {
    return NextResponse.json({ error: "Esta conta foi desativada por um administrador." }, { status: 403 });
  }
  if (profile.status === "invited") {
    const { error: updateError } = await admin
      .from("treinamentos_admin_profiles")
      .update({ status: "active", updated_at: new Date().toISOString() })
      .eq("id", data.user.id)
      .eq("status", "invited");
    if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({ message: "Conta ativada." });
}
