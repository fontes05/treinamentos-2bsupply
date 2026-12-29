import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminPermission } from "@/lib/admin/server-auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validateBlogContent } from "@/lib/blog/content";
import { BLOG_FIELDS, slugify } from "@/lib/blog/types";

const TABLE = "treinamentos_blog_posts";
const ADMIN_BLOG_FIELDS = `${BLOG_FIELDS},palavras_chave`;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalidate() {
  revalidatePath("/blog");
  revalidatePath("/blog/[slug]", "page");
  revalidatePath("/sitemap.xml");
}

function validImage(value: string) {
  if (!value) return true;
  if (/^\/blog\/[a-zA-Z0-9_/-]+\.(webp|png|jpe?g|avif)$/i.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "taydbrfqmgvjzelvablx.supabase.co" &&
      !url.username && !url.password &&
      url.pathname.startsWith("/storage/v1/object/public/treinamentos-media/");
  } catch { return false; }
}

function parsePost(raw: unknown) {
  if (!raw || typeof raw !== "object") throw new Error("Dados inválidos.");
  const body = raw as Record<string, unknown>;
  const field = (key: string, max: number, required = false) => {
    const value = body[key];
    if (value !== undefined && value !== null && typeof value !== "string") throw new Error("Campo inválido: " + key);
    const result = typeof value === "string" ? value.trim() : "";
    if (result.length > max || (required && !result)) throw new Error("Verifique o campo: " + key);
    return result;
  };
  const titulo = field("titulo", 180, true);
  const slug = slugify(field("slug", 180) || titulo);
  if (!slug || slug.length > 180) throw new Error("Slug inválido.");
  if (body.status !== "publicado" && body.status !== "rascunho") throw new Error("Status inválido.");
  const imagem = field("imagem_url", 2000);
  if (!validImage(imagem)) throw new Error("Use uma imagem de /public/blog ou do bucket treinamentos-media.");
  return {
    titulo, slug, categoria: field("categoria", 100, true),
    resumo: field("resumo", 500, true),
    conteudo: validateBlogContent(field("conteudo", 50000, true)),
    autor: field("autor", 180) || "Academia Brasileira de Suprimentos",
    imagem_url: imagem || null,
    seo_titulo: field("seo_titulo", 180) || null,
    seo_descricao: field("seo_descricao", 320) || null,
    ...(body.palavras_chave !== undefined ? { palavras_chave: field("palavras_chave", 500) || null } : {}),
    status: body.status,
  };
}

async function mutate(request: Request, action: "create" | "edit" | "delete") {
  const auth = await requireAdminPermission("content", action);
  if (!auth.ok) return auth.response;
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return fail("Formato de solicitação inválido.", 415);
  }
  let body: Record<string, unknown>;
  try {
    const value = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return fail("Dados inválidos.");
    body = value;
  } catch { return fail("JSON inválido."); }
  const id = typeof body.id === "string" ? body.id : "";
  if (action !== "create" && !uuid.test(id)) return fail("Identificador inválido.");
  const db = getSupabaseAdmin();
  if (action === "delete") {
    const { data, error } = await db.from(TABLE).delete().eq("id", id).select("id").maybeSingle();
    if (error) return fail("Não foi possível excluir o artigo.", 500);
    if (!data) return fail("Artigo não encontrado.", 404);
    invalidate();
    return NextResponse.json({ ok: true });
  }
  let post;
  try { post = parsePost(body); }
  catch (error) { return fail(error instanceof Error ? error.message : "Dados inválidos."); }
  const query = action === "create" ? db.from(TABLE).insert(post) : db.from(TABLE).update(post).eq("id", id);
  const { data, error } = await query.select(ADMIN_BLOG_FIELDS).maybeSingle();
  if (error) {
    if (error.code === "23505") return fail("Já existe um artigo com este slug.", 409);
    console.error("Erro de gravação do blog:", error.code);
    return fail("Não foi possível salvar o artigo.", 500);
  }
  if (!data) return fail("Artigo não encontrado.", 404);
  invalidate();
  return NextResponse.json({ post: data }, { status: action === "create" ? 201 : 200 });
}

export async function GET() {
  const auth = await requireAdminPermission("content", "view");
  if (!auth.ok) return auth.response;
  const { data, error } = await getSupabaseAdmin().from(TABLE)
    .select(ADMIN_BLOG_FIELDS).order("updated_at", { ascending: false });
  if (error) return fail("Não foi possível carregar os artigos.", 500);
  return NextResponse.json({
    posts: data ?? [], permissions: auth.profile.permissions.content,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export function POST(request: Request) { return mutate(request, "create"); }
export function PATCH(request: Request) { return mutate(request, "edit"); }
export function DELETE(request: Request) { return mutate(request, "delete"); }
