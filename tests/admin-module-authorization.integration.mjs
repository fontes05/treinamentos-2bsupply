import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = "http://127.0.0.1:54321";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, url);
const options = { auth: { autoRefreshToken: false, persistSession: false } };
const client = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, options);
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const run = randomUUID().slice(0, 8);
const all = { view: true, create: true, edit: true, delete: true };
const modules = ["trainings", "banners", "redirects", "profitability", "reports", "dashboard", "enrollments"];
const full = Object.fromEntries(modules.map((key) => [key, all]));
const viewed = Object.fromEntries(modules.map((key) => [key, { view: true }]));
const scoped = { trainings: { view: true, create: true }, banners: { view: true, edit: true },
  redirects: { view: true, delete: true }, profitability: { view: true, create: true, edit: true },
  dashboard: { view: true }, enrollments: { view: true } };
const actors = [
  ["super", "super_admin", "active", full],
  ["scoped", "admin", "active", scoped],
  ["ungranted", "admin", "active", { users: all }],
  ["viewer", "viewer", "active", viewed],
  ["inactive", "admin", "inactive", full],
  ["invited", "admin", "invited", full],
  ["anonymous", null, null, {}],
];

function ok(result, label) {
  assert.equal(result.error?.code ?? null, null, label);
  return result.data;
}

const courses = {
  published: ok(await service.from("treinamentos_cursos")
    .insert({ titulo: "Publicado QA", slug: `pub-${run}`, status: "publicado" }).select("id").single(), "curso publicado").id,
  draft: ok(await service.from("treinamentos_cursos")
    .insert({ titulo: "Rascunho QA", slug: `draft-${run}`, status: "rascunho" }).select("id").single(), "curso rascunho").id,
};
const common = (name) => ({ nome: name, curso_id: courses.draft, ativo: true });
const professor = ok(await service.from("treinamentos_professores").insert({ nome: "QA Docente", ativo: true })
  .select("id").single(), "professor para a fixture").id;
const tableTests = [
  ["cursos", "trainings", "titulo", name => ({ titulo: name, slug: name, status: "rascunho" }), false],
  ...["aulas_extras", "beneficios", "certificados", "modulos", "videos"].map(name => [name, "trainings", "nome", common, false]),
  ["professores", "trainings", "nome", name => ({ nome: name, ativo: true }), false],
  ["curso_professores", "trainings", "nome", name => ({ nome: name, curso_id: courses.draft, professor_id: professor }), false],
  ["banners", "banners", "desktop_url", name => ({ id: name, desktop_url: name }), true],
  ["redirects", "redirects", "destino", name => ({ origem: `/${name}`, destino: name, ativo: false }), false],
  ["custos", "profitability", "nome", common, false],
  ["receitas", "profitability", "nome", common, false],
];

async function session(label, role, status, permissions) {
  const auth = client();
  if (!role) return auth;
  const email = `module-${label}-${run}@example.test`;
  const password = `QA!+${randomUUID()}`;
  const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }), "conta de teste");
  ok(await service.from("treinamentos_admin_profiles").insert({
    id: user.id, email, full_name: `QA ${label}`, role, status, permissions,
  }), "perfil de teste");
  ok(await auth.auth.signInWithPassword({ email, password }), "login fictício");
  return auth;
}

async function verify(auth, actor, test) {
  const [name, module, field, make, publicRead] = test;
  const table = `treinamentos_${name}`;
  const [label, , status, permissions] = actor;
  const can = (action) => status === "active" && permissions[module]?.view === true && permissions[module][action] === true;
  const prefix = `${run}-${name}-${label}`;
  const seed = ok(await service.from(table).insert(make(`${prefix}-seed`)).select().single(), "seed");
  const read = ok(await auth.from(table).select("id").eq("id", seed.id), "leitura");
  assert.equal(read.length, publicRead || can("view") ? 1 : 0, `${prefix} leitura`);
  await auth.from(table).insert(make(`${prefix}-insert`));
  const inserted = ok(await service.from(table).select("id").eq(field, `${prefix}-insert`), "conferência de inserção");
  assert.equal(inserted.length, can("create") ? 1 : 0, `${prefix} inserção`);
  await auth.from(table).update({ [field]: `${prefix}-edit` }).eq("id", seed.id);
  const updated = ok(await service.from(table).select("*").eq("id", seed.id).single(), "conferência de edição");
  if (can("edit")) assert.equal(updated[field], `${prefix}-edit`, `${prefix} edição`);
  else assert.deepEqual(updated, seed, `${prefix} edição`);
  await auth.from(table).delete().eq("id", seed.id);
  const remaining = ok(await service.from(table).select("*").eq("id", seed.id).maybeSingle(), "conferência de exclusão");
  assert.deepEqual(remaining, can("delete") ? null : updated, `${prefix} exclusão`);
}

const visible = ok(await service.from("treinamentos_videos")
  .insert({ nome: `visible-${run}`, curso_id: courses.published, ativo: true }).select("id").single(), "vídeo público");
const privateVideo = ok(await service.from("treinamentos_videos")
  .insert({ nome: `private-${run}`, curso_id: courses.draft, ativo: true }).select("id").single(), "vídeo de rascunho");
const guest = client();
assert.deepEqual(ok(await guest.from("treinamentos_videos").select("id").in("id", [visible.id, privateVideo.id]), "vídeo visitante"), [visible]);
const newsletterAddress = `newsletter-${run}@example.test`;
ok(await guest.from("treinamentos_newsletter").insert({ nome: "QA", email: newsletterAddress }), "inscrição pública");
ok(await guest.from("treinamentos_analytics").insert({ curso_slug: run, curso_titulo: "QA", evento: "curso_click" }), "evento público");
const badEvent = await guest.from("treinamentos_analytics").insert({ curso_slug: run, evento: "unexpected" });
assert.ok(badEvent.error, "Evento não previsto deve falhar.");
const privateRecords = [];
for (const [table, module] of [["treinamentos_hotmart_vendas", "profitability"], ["treinamentos_hotmart_clientes", "enrollments"]]) {
  privateRecords.push([table, module, ok(await service.from(table).insert({ nome: `Compra QA ${run}` })
    .select("id,nome").single(), "dado fictício privado")]);
}
console.log("PASS: inscrição e eventos públicos, vídeo publicado visível, vídeo de rascunho protegido");

const only = process.env.QA_ONLY_ACTORS?.split(",");
for (const actor of actors.filter(([label]) => !only || only.includes(label))) {
  const [label, , status, permissions] = actor;
  const auth = await session(...actor);
  for (const t of tableTests) await verify(auth, actor, t);
  const reports = [
    ["treinamentos_relatorios_admin", {}],
    ["treinamentos_relatorios_admin_periodo", { p_data_inicio: null, p_data_fim: null }],
  ];
  const allowReport = status === "active" && (permissions.dashboard?.view || permissions.reports?.view);
  for (const [name, args] of reports) {
    const report = await auth.rpc(name, args);
    if (allowReport) assert.equal(ok(report, name).find((row) => row.curso_slug === run)?.cliques_curso, 1);
    else assert.ok(report.error, `${label}: ${name} deve recusar`);
  }
  const newsletters = ok(await auth.from("treinamentos_newsletter").select("email").eq("email", newsletterAddress), "leitura de inscrições");
  assert.equal(newsletters.length, status === "active" && permissions.enrollments?.view ? 1 : 0);
  await auth.from("treinamentos_newsletter").update({ nome: "Não autorizado" }).eq("email", newsletterAddress);
  const kept = ok(await service.from("treinamentos_newsletter").select("nome").eq("email", newsletterAddress).single(), "preservação do cadastro");
  assert.equal(kept.nome, "QA");
  for (const [table, module, fixture] of privateRecords) {
    const visible = ok(await auth.from(table).select("id").eq("id", fixture.id), "acesso à integração");
    assert.equal(visible.length, status === "active" && permissions[module]?.view ? 1 : 0);
    await auth.from(table).update({ nome: "Não autorizado" }).eq("id", fixture.id);
    const stored = ok(await service.from(table).select("id,nome").eq("id", fixture.id).single(), "integridade da integração");
    assert.deepEqual(stored, fixture);
  }
  console.log(`PASS ${label}: CRUD de ${tableTests.length} tabelas, relatórios e inscrições`);
}
