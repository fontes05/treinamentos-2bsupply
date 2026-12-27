import { NextRequest, NextResponse } from "next/server";

import {
  normalizePermissions,
  permissionsWithinGrant,
  type AccessRole,
} from "@/lib/admin/permissions";
import {
  requireAdminPermission,
  roleRank,
  writeAudit,
} from "@/lib/admin/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROLES = new Set<AccessRole>([
  "super_admin",
  "admin",
  "editor",
  "viewer",
  "custom",
]);

function cleanSearch(value: string) {
  return value.replace(/[%_,()]/g, " ").trim().slice(0, 100);
}

export async function GET(request: NextRequest) {
  const authorization = await requireAdminPermission("users", "view");
  if (!authorization.ok) return authorization.response;

  const params = request.nextUrl.searchParams;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(params.get("pageSize")) || 10));
  const search = cleanSearch(params.get("search") ?? "");
  const role = params.get("role");
  const status = params.get("status");
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const admin = getSupabaseAdmin();

  let query = admin
    .from("treinamentos_admin_profiles")
    .select("id, full_name, email, role, status, permissions, created_at, updated_at, last_sign_in_at, invited_at, created_by", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (search) query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);
  if (role && ROLES.has(role as AccessRole)) query = query.eq("role", role);
  if (status && ["active", "inactive", "invited"].includes(status)) query = query.eq("status", status);

  const [{ data, error, count }, { data: totals, error: totalsError }] = await Promise.all([
    query,
    admin.from("treinamentos_admin_profiles").select("status"),
  ]);

  if (error || totalsError) {
    return NextResponse.json(
      { error: error?.message ?? totalsError?.message ?? "Não foi possível carregar os usuários." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    users: (data ?? []).map((user) => ({
      ...user,
      permissions: normalizePermissions(user.permissions),
    })),
    pagination: { page, pageSize, total: count ?? 0, pages: Math.max(1, Math.ceil((count ?? 0) / pageSize)) },
    indicators: {
      total: totals?.length ?? 0,
      active: totals?.filter((item) => item.status === "active").length ?? 0,
      inactive: totals?.filter((item) => item.status === "inactive").length ?? 0,
      invited: totals?.filter((item) => item.status === "invited").length ?? 0,
    },
  });
}

export async function POST(request: NextRequest) {
  const authorization = await requireAdminPermission("users", "create");
  if (!authorization.ok) return authorization.response;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const fullName = typeof body.fullName === "string" ? body.fullName.trim().slice(0, 160) : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 320) : "";
  const role = body.role as AccessRole;
  const permissions = normalizePermissions(body.permissions);

  if (fullName.length < 3 || !/^\S+@\S+\.\S+$/.test(email) || !ROLES.has(role)) {
    return NextResponse.json({ error: "Preencha nome, e-mail e perfil corretamente." }, { status: 400 });
  }
  if (roleRank(role) > roleRank(authorization.profile.role)) {
    return NextResponse.json({ error: "Você não pode conceder um perfil superior ao seu." }, { status: 403 });
  }
  if (!permissionsWithinGrant(permissions, authorization.profile.permissions)) {
    return NextResponse.json({ error: "Você não pode conceder permissões que não possui." }, { status: 403 });
  }

  const admin = getSupabaseAdmin();
  const { data: duplicate } = await admin
    .from("treinamentos_admin_profiles")
    .select("id")
    .ilike("email", email)
    .maybeSingle();
  if (duplicate) return NextResponse.json({ error: "Já existe um usuário com este e-mail." }, { status: 409 });

  const redirectTo = new URL("/admin/definir-senha", process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin).href;
  const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { full_name: fullName },
  });

  if (inviteError || !inviteData.user) {
    const duplicateEmail = /already|registered|exists/i.test(inviteError?.message ?? "");
    return NextResponse.json(
      { error: duplicateEmail ? "Este usuário já possui uma conta cadastrada. Utilize a opção de recuperação de acesso." : "Não foi possível solicitar o convite. Tente novamente mais tarde." },
      { status: duplicateEmail ? 409 : 502 },
    );
  }

  const userId = inviteData.user.id;
  const { error: profileError } = await admin.from("treinamentos_admin_profiles").upsert({
    id: userId,
    full_name: fullName,
    email,
    role,
    status: "invited",
    permissions,
    created_by: authorization.profile.id,
    invited_at: new Date().toISOString(),
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(userId, false);
    return NextResponse.json(
      { error: `O convite foi revertido porque o perfil não pôde ser criado: ${profileError.message}` },
      { status: 500 },
    );
  }

  try {
    await writeAudit({ actorId: authorization.profile.id, targetId: userId, action: "user_created", changes: { full_name: fullName, email, role, permissions } });
  } catch (error) {
    await admin.from("treinamentos_admin_profiles").delete().eq("id", userId);
    await admin.auth.admin.deleteUser(userId, false);
    return NextResponse.json(
      { error: `A criação foi revertida porque a auditoria falhou: ${error instanceof Error ? error.message : "erro desconhecido"}` },
      { status: 500 },
    );
  }

  return NextResponse.json({ message: "Usuário criado e convite solicitado com sucesso." }, { status: 201 });
}
