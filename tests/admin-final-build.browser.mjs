import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const app = "http://127.0.0.1:3097";
const api = "http://127.0.0.1:54321";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
assert.ok((await fetch(app + "/admin/login")).ok, "servidor final");
const { chromium } = await import(pathToFileURL(process.env.QA_PLAYWRIGHT).href);
const service = createClient(api, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const run = randomUUID().slice(0, 8);
const title = `Curso QA final ${run}`;
const slug = `curso-qa-final-${run}`;
const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");
const localOrigins = [app, api];
const actors = [];
const browser = await chromium.launch({ channel: "chrome" });

function ok(result) {
  assert.equal(result.error?.code ?? null, null, result.error?.message);
  return result.data;
}

async function page() {
  const context = await browser.newContext();
  await context.route("**/*", (route) => {
    if (localOrigins.includes(new URL(route.request().url()).origin)) return route.continue();
    return route.abort();
  });
  return context.newPage();
}

async function login(label, permissions) {
  const email = `build-qa-${label}-${run}@example.test`;
  const password = `QA+${randomUUID()}!`;
  const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }));
  actors.push(user.id);
  ok(await service.from("treinamentos_admin_profiles").insert({
    id: user.id, email, full_name: `QA ${label}`, role: "custom", status: "active", permissions,
  }));
  const tab = await page();
  await tab.goto(app + "/admin/login");
  await tab.locator('input[type="email"]').fill(email);
  await tab.locator('input[type="password"]').fill(password);
  await Promise.all([
    tab.waitForURL((url) => url.pathname !== "/admin/login"),
    tab.getByRole("button", { name: "Entrar", exact: true }).click(),
  ]);
  return tab;
}

async function save(page, name) {
  const [response] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/rpc/treinamentos_gravar_curso")),
    page.getByRole("button", { name, exact: true }).first().click(),
  ]);
  assert.equal(response.ok(), true, `RPC do formulário retornou ${response.status()}`);
  await page.waitForURL(app + "/admin/treinamentos");
}

try {
  const create = await login("autor", { dashboard: { view: true }, trainings: { view: true, create: true } });
  assert.equal((await create.goto(app + "/admin/categorias")).status(), 200);
  assert.equal(new URL(create.url()).searchParams.get("erro"), "sem-permissao");
  await create.goto(app + "/admin/treinamentos/novo");
  await create.getByPlaceholder("Ex.: Strategic Sourcing", { exact: true }).fill(title);
  await create.getByText("Selecione uma categoria", { exact: true }).click();
  await create.getByRole("option", { name: "Pública QA", exact: true }).click();
  await create.getByPlaceholder("Nome completo do professor").fill("Docente QA final");
  await create.locator('input[type="file"]').last().setInputFiles({
    name: "qa.png", mimeType: "image/png", buffer: bytes,
  });
  await save(create, "Salvar rascunho");

  const course = ok(await service.from("treinamentos_cursos").select("id,imagem_url,status").eq("slug", slug).single());
  assert.equal(course.status, "rascunho");
  assert.match(course.imagem_url, /^\/api\/midia\/cursos\//);
  assert.equal((await create.request.get(app + course.imagem_url)).status(), 200);
  const external = await page();
  assert.equal((await external.request.get(app + course.imagem_url)).status(), 404);
  const outsider = await login("leitor", { categories: { view: true } });
  assert.equal((await outsider.request.get(app + course.imagem_url)).status(), 404);

  const edit = await login("editor", { trainings: { view: true, edit: true } });
  await edit.goto(app + `/admin/treinamentos/${course.id}/editar`);
  await edit.locator("input").filter({ visible: true }).first().fill(title + " editado");
  await save(edit, "Salvar alterações");
  assert.equal(ok(await service.from("treinamentos_cursos").select("titulo").eq("id", course.id).single()).titulo, title + " editado");

  ok(await service.from("treinamentos_cursos").update({ status: "publicado" }).eq("id", course.id));
  const publicMedia = await external.request.get(app + course.imagem_url);
  assert.equal(publicMedia.status(), 200);
  assert.match(publicMedia.headers()["cache-control"], /no-store/);
  await external.goto(app + `/cursos/${slug}`);
  await external.getByText(title + " editado", { exact: true }).first().waitFor();
  const optimizer = await external.request.get(app + "/_next/image?" + new URLSearchParams({
    url: course.imagem_url, w: "640", q: "75",
  }));
  assert.equal(optimizer.ok(), false);
  ok(await service.from("treinamentos_cursos").update({ status: "rascunho" }).eq("id", course.id));
  assert.equal((await external.request.get(app + course.imagem_url)).status(), 404);

  for (const path of ["/", "/cursos", "/cursos/curso-qa-rls"]) {
    assert.equal((await external.goto(app + path)).status(), 200);
    await external.getByText("Curso Fictício QA RLS", { exact: true }).first().waitFor();
  }
  console.log("PASS: login, navegação, criação/edição pela interface, mídia e páginas públicas no build final");
} finally {
  await browser.close();
  const { data: course } = await service.from("treinamentos_cursos")
    .select("id,imagem_url").eq("slug", slug).maybeSingle();
  if (course) {
    const { data: links } = await service.from("treinamentos_curso_professores").select("professor_id").eq("curso_id", course.id);
    for (const table of ["curso_professores", "modulos", "aulas_extras", "beneficios", "certificados"]) {
      await service.from(`treinamentos_${table}`).delete().eq("curso_id", course.id);
    }
    await service.from("treinamentos_cursos").delete().eq("id", course.id);
    for (const link of links ?? []) await service.from("treinamentos_professores").delete().eq("id", link.professor_id);
    if (course.imagem_url?.startsWith("/api/midia/")) {
      await service.storage.from("treinamentos-privado").remove([course.imagem_url.slice("/api/midia/".length)]);
    }
  }
  for (const id of actors) await service.auth.admin.deleteUser(id);
}