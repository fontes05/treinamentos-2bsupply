import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const api = "http://127.0.0.1:54321";
const app = "http://127.0.0.1:3097";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(api, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const cookies = new Map();
const client = createServerClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  cookies: {
    getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
    setAll: (items) => items.forEach(({ name, value }) => {
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }),
  },
});
const requireOk = (result, context) => {
  assert.equal(result.error?.code ?? null, null, context);
  return result.data;
};
assert.equal((await fetch(app + "/admin/login")).status, 200, "build local");
const email = `qa-content-smoke-${randomUUID().slice(0, 8)}@example.test`;
const password = `QA!+${randomUUID()}`;
const { user } = requireOk(await admin.auth.admin.createUser({
  email, password, email_confirm: true,
}), "fixture Auth");
try {
  const modules = ["dashboard", "categories", "testimonials", "trainings", "banners", "redirects", "enrollments", "profitability", "seo"];
  requireOk(await admin.from("treinamentos_admin_profiles").insert({
    id: user.id, email, full_name: "QA Content Smoke", role: "admin", status: "active",
    permissions: Object.fromEntries(modules.map((module) => [module, { view: true }])),
  }), "fixture perfil");
  requireOk(await client.auth.signInWithPassword({ email, password }), "sessão local");
  const headers = { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") };
  const routes = [
    ["/admin", "Dashboard"],
    ["/admin/categorias", "Categorias"],
    ["/admin/depoimentos", "Depoimentos"],
    ["/admin/treinamentos", "Treinamentos"],
    ["/admin/banners", "Carregando banners"],
    ["/admin/redirecionamentos", "Redirecionamentos"],
    ["/admin/clientes", "Clientes"],
    ["/admin/inscricoes", "Inscrições"],
    ["/admin/rentabilidade", "Carregando dados financeiros"],
    ["/admin/seo/cursos", "SEO"],
  ];
  for (const [path, label] of routes) {
    const response = await fetch(app + path, { headers, redirect: "manual" });
    assert.equal(response.status, 200, path);
    assert.ok((await response.text()).includes(label), path);
  }
  const draft = requireOk(await client.from("treinamentos_cursos").select("status")
    .eq("slug", "rascunho-qa-rls").single(), "leitura administrativa do rascunho");
  assert.equal(draft.status, "rascunho");
  for (const [table, filter, value] of [
    ["treinamentos_banners", "id", "home"],
    ["treinamentos_redirects", "origem", "/qa-rls-redirecionamento"],
    ["treinamentos_categorias", "nome", "Pública QA"],
    ["treinamentos_depoimentos", "nome", "Público QA"],
  ]) {
    const rows = requireOk(await client.from(table).select("id").eq(filter, value).limit(1), table);
    assert.equal(rows.length, 1, table);
  }
  for (const path of ["/", "/cursos", "/cursos/curso-qa-rls"]) {
    const response = await fetch(app + path, { redirect: "manual" });
    assert.equal(response.status, 200, path);
    const content = await response.text();
    assert.ok(content.includes("Curso Fictício QA RLS"), path);
    assert.ok(!content.includes("Rascunho Fictício QA RLS"), path);
  }
  const redirect = await fetch(app + "/qa-rls-redirecionamento", { redirect: "manual" });
  assert.equal(redirect.status, 302);
  assert.equal(new URL(redirect.headers.get("location"), app).pathname, "/cursos");
  const seo = await fetch(app + "/api/admin/seo/cursos", { headers, redirect: "manual" });
  assert.equal(seo.status, 200);
  assert.ok((await seo.json()).data.some((course) => course.slug === "curso-qa-rls"));
  const reports = requireOk(await client.rpc("treinamentos_relatorios_admin"), "RPC real de relatórios");
  assert.ok(Array.isArray(reports));
  const registration = "qa-final-" + randomUUID() + "@example.test";
  try {
    const guest = createClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, options);
    requireOk(await guest.from("treinamentos_newsletter").insert({ nome: "Inscrição fictícia", email: registration }), "inscrição pública");
    const registered = requireOk(await admin.from("treinamentos_newsletter").select("email").eq("email", registration).single(), "inscrição persistida");
    assert.equal(registered.email, registration);
  } finally {
    await admin.from("treinamentos_newsletter").delete().eq("email", registration);
  }
  console.log("PASS 10 rotas administrativas, SEO, RPC, inscrição pública, 3 páginas públicas e redirect");
} finally {
  await admin.auth.admin.deleteUser(user.id);
}