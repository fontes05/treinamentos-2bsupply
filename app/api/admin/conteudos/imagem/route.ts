import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireActiveAdmin } from "@/lib/admin/server-auth";
import { hasPermission } from "@/lib/admin/permissions";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireActiveAdmin();
  if (!auth.ok) return auth.response;
  const permissions = auth.profile.permissions;
  if (!hasPermission(permissions, "content", "create") &&
      !hasPermission(permissions, "content", "edit")) {
    return NextResponse.json({ error: "Sem permissão para enviar imagens." }, { status: 403 });
  }
  // Requer cabeçalho não simples para impedir submissão por formulário externo.
  if (request.headers.get("x-blog-upload") !== "1") {
    return NextResponse.json({ error: "Solicitação inválida." }, { status: 400 });
  }
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 4 * 1024 * 1024 + 65536) return NextResponse.json({ error: "Limite de 4 MB." }, { status: 413 });
  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ error: "Arquivo inválido." }, { status: 400 }); }
  const file = form.get("imagem");
  if (!(file instanceof File) || file.size < 12 || file.size > 4 * 1024 * 1024) {
    return NextResponse.json({ error: "Selecione uma imagem de até 4 MB." }, { status: 400 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const prefix = Array.from(bytes.slice(0, 8));
  const png = [137,80,78,71,13,10,26,10].every((v,i) => prefix[i] === v);
  const jpeg = prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255;
  const webp = String.fromCharCode(...bytes.slice(0,4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
  const ext = png ? "png" : jpeg ? "jpg" : webp ? "webp" : null;
  if (!ext) return NextResponse.json({ error: "Use PNG, JPG ou WebP." }, { status: 400 });
  const mime = png ? "image/png" : jpeg ? "image/jpeg" : "image/webp";
  const bucket = getSupabaseAdmin().storage.from("treinamentos-media");
  const path = "blog/" + randomUUID() + "." + ext;
  const { error } = await bucket.upload(path, bytes, { contentType: mime, upsert: false, cacheControl: "3600" });
  if (error) return NextResponse.json({ error: "Não foi possível enviar a imagem." }, { status: 500 });
  return NextResponse.json({ url: bucket.getPublicUrl(path).data.publicUrl });
}
