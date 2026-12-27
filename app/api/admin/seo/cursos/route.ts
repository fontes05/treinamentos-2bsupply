import { NextRequest, NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/admin/server-auth";
import { isSameSiteOrigin } from "@/lib/admin/request-origin";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const pageSize = 1000;
const metadata = ["seo_titulo", "seo_descricao", "seo_palavra_chave"] as const;
const fields = "id,titulo,slug,descricao,status,seo_titulo,seo_descricao,seo_palavra_chave";
const badInput = () => NextResponse.json({ error: "Dados de SEO inválidos." }, { status: 400 });

export async function GET(request: NextRequest) {
  const authorization = await requireAdminPermission("seo");
  if (!authorization.ok) return authorization.response;
  const page = Number(request.nextUrl.searchParams.get("page") ?? 0);
  if (!Number.isSafeInteger(page) || page < 0 || page > 1000) return badInput();

  // The SEO module may read this projection of drafts, not the full course row.
  const { data, error } = await getSupabaseAdmin().from("treinamentos_cursos").select(fields)
    .order("titulo").order("id").range(page * pageSize, (page + 1) * pageSize - 1);
  if (error) return NextResponse.json({ error: "Não foi possível carregar os cursos." }, { status: 500 });
  return NextResponse.json({ data }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: NextRequest) {
  if (!isSameSiteOrigin(request)) return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  const authorization = await requireAdminPermission("seo", "edit");
  if (!authorization.ok) return authorization.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(body.id)) {
    return badInput();
  }
  for (const field of metadata) {
    const value = body[field];
    if (value !== null && (typeof value !== "string" || value.length > 5000)) return badInput();
  }

  // Never pass through other columns from the request to the privileged client.
  const { data, error } = await getSupabaseAdmin().from("treinamentos_cursos").update({
    seo_titulo: body.seo_titulo,
    seo_descricao: body.seo_descricao,
    seo_palavra_chave: body.seo_palavra_chave,
  }).eq("id", body.id).select("id,seo_titulo,seo_descricao,seo_palavra_chave").maybeSingle();
  if (error) return NextResponse.json({ error: "Não foi possível salvar os metadados." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Curso não encontrado." }, { status: 404 });
  return NextResponse.json({ data });
}
