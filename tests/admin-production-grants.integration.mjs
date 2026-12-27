import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const api = "http://127.0.0.1:54321";
const app = "http://127.0.0.1:3097";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
const authOptions = { persistSession: false, autoRefreshToken: false };
const service = createClient(api, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: authOptions });
const anon = createClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: authOptions });
const course = randomUUID();
const customer = randomUUID();
const actors = [];

function ok(result, label) {
  assert.equal(result.error?.code ?? null, null, label);
  return result.data;
}

async function actor(permissions, status = "active") {
  const email = `acl-${randomUUID()}@example.test`;
  const password = `Qa@+${randomUUID()}`;
  const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }), "fixture Auth");
  actors.push(user.id);
  ok(await service.from("treinamentos_admin_profiles").insert({
    id: user.id, email, full_name: "QA ACL", status, permissions, role: "custom",
  }), "fixture perfil");

  const cookies = new Map();
  const client = createServerClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: (items) => items.forEach(({ name, value }) => cookies.set(name, value)),
    },
  });
  ok(await client.auth.signInWithPassword({ email, password }), "autenticação fictícia");
  const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  return { client, cookie };
}

function request(path, cookie, method = "GET", body) {
  return fetch(app + path, {
    method,
    headers: { cookie, origin: app, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
}

function seedCourse(sql) {
  const result = spawnSync("docker", ["exec", "-i", "supabase_db_ab-auth-qa-1bb1bd38",
    "psql", "-X", "-U", "postgres", "-v", "ON_ERROR_STOP=1"], { input: sql, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

try {
  seedCourse(`insert into public.treinamentos_cursos (id,titulo,slug,status)
    values ('${course}','QA Curso ACL','qa-${course}','rascunho');`);
  ok(await service.from("treinamentos_hotmart_clientes").insert({
    id: customer, nome: "QA Cliente ACL", email: `qa-${customer}@example.test`,
  }), "fixture cliente");

  const granted = await actor({ seo: { view: true, edit: true }, enrollments: { view: true } });
  const readonly = await actor({ seo: { view: true } });
  const outsider = await actor({ categories: { view: true } });
  const inactive = await actor({ enrollments: { view: true } }, "inactive");

  const listing = await request("/api/admin/seo/cursos", granted.cookie);
  assert.equal(listing.status, 200);
  assert.ok((await listing.json()).data.some((row) => row.id === course));
  assert.equal((await request("/api/admin/seo/cursos", "")).status, 401);
  assert.equal((await request("/api/admin/seo/cursos", outsider.cookie)).status, 403);
  assert.equal((await request("/api/admin/seo/cursos", readonly.cookie)).status, 200);
  const patch = { id: course, seo_titulo: "QA editado", seo_descricao: null, seo_palavra_chave: "QA", status: "publicado" };
  assert.equal((await request("/api/admin/seo/cursos", readonly.cookie, "PATCH", patch)).status, 403);
  assert.equal((await request("/api/admin/seo/cursos", outsider.cookie, "PATCH", patch)).status, 403);
  assert.equal((await request("/api/admin/seo/cursos", granted.cookie, "PATCH", patch)).status, 200);
  const saved = ok(await service.from("treinamentos_cursos").select("status,seo_titulo").eq("id", course).single(), "estado final curso");
  assert.deepEqual(saved, { status: "rascunho", seo_titulo: "QA editado" });
  assert.equal((await service.from("treinamentos_cursos").update({ status: "publicado" }).eq("id", course)).error?.code, "42501");
  assert.equal((await service.from("treinamentos_cursos").select("preco_de").eq("id", course)).error?.code, "42501");

  const customerQuery = (client) => client.from("treinamentos_hotmart_clientes").select("id,nome,email").eq("id", customer);
  assert.equal(ok(await customerQuery(granted.client), "cliente autorizado").length, 1);
  assert.deepEqual(ok(await customerQuery(outsider.client), "cliente sem permissão"), []);
  assert.deepEqual(ok(await customerQuery(inactive.client), "cliente inativo"), []);
  assert.equal((await customerQuery(anon)).error?.code, "42501");
  assert.equal((await granted.client.from("treinamentos_hotmart_clientes").select("*").eq("id", customer)).error?.code, "42501");
  assert.equal((await request("/admin/clientes", granted.cookie)).status, 200);
  assert.ok([307, 308].includes((await request("/admin/clientes", outsider.cookie)).status));

  const audit = await service.from("treinamentos_admin_audit_log").select("id").limit(1);
  assert.equal(audit.error?.code, "42501", "controle da ACL real de auditoria");
  console.log("PASS: SEO HTTP, grants de coluna e RLS Hotmart; ausência de SELECT na auditoria reproduzida.");
} finally {
  seedCourse(`delete from public.treinamentos_cursos where id = '${course}';`);
  await service.from("treinamentos_hotmart_clientes").delete().eq("id", customer);
  for (const id of actors) await service.auth.admin.deleteUser(id);
}