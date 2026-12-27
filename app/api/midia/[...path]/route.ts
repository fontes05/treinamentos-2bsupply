import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createPublicServerClient } from "@/lib/supabase/public-server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { trainingMediaBucket, trainingMediaTypes } from "@/lib/supabase/training-media";

const headers = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
  "X-Content-Type-Options": "nosniff",
};
const missing = () => new Response(null, { status: 404, headers });

export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const key = path.join("/");
  const match = /^(cursos|professores|certificados|categorias)\/[a-f0-9-]{36}\.(jpg|png|webp|svg)$/.exec(key);
  if (path.length !== 2 || !match || (match[1] === "categorias") !== (match[2] === "svg")) return missing();

  const args = { p_url: `/api/midia/${key}` };
  const published = await createPublicServerClient().rpc("treinamentos_midia_visivel", args);
  if (published.data !== true) {
    const session = await createServerSupabaseClient();
    const { data: { user }, error } = await session.auth.getUser();
    if (error || !user) return missing();
    const authorized = await session.rpc("treinamentos_midia_administrativa", args);
    if (authorized.data !== true) return missing();
  }

  const { data } = await getSupabaseAdmin().storage.from(trainingMediaBucket).download(key, {}, {
    cache: "no-store",
  });
  if (!data) return missing();
  return new Response(data, {
    headers: { ...headers, "Content-Type": trainingMediaTypes[match[2] as keyof typeof trainingMediaTypes] },
  });
}