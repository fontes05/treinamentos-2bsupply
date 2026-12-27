import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = "http://127.0.0.1:54321";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, url);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const browser = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, options);
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const run = randomUUID().slice(0, 8);
const folders = [
  ["treinamentos-media", "categorias", "categories"],
  ["treinamentos-media", "cursos", "trainings"],
  ["treinamentos-banners", "home", "banners"],
  ["treinamentos-depoimentos", "depoimentos", "testimonials"],
];
const contents = new Blob(["QA fixture"], { type: "text/plain" });
const replacement = new Blob(["QA replacement"], { type: "text/plain" });
const all = { view: true, create: true, edit: true, delete: true };
const viewer = { view: true };
const full = Object.fromEntries(folders.map(([, , module]) => [module, all]));
const readOnly = Object.fromEntries(folders.map(([, , module]) => [module, viewer]));

function ok(result, label) {
  assert.equal(result.error?.message ?? null, null, label);
  return result.data;
}
for (const bucket of new Set(folders.map(([name]) => name))) {
  const existing = await service.storage.getBucket(bucket);
  if (existing.error) ok(await service.storage.createBucket(bucket, { public: true }), "bucket fictício local");
}

async function signed(label, role, status, permissions) {
  const client = browser();
  if (!role) return client;
  const email = `storage-${label}-${run}@example.test`;
  const password = `QA!+${randomUUID()}`;
  const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }), "usuário isolado");
  ok(await service.from("treinamentos_admin_profiles").insert({
    id: user.id, email, full_name: `Storage QA ${label}`, role, status, permissions,
  }), "perfil isolado");
  ok(await client.auth.signInWithPassword({ email, password }), "login isolado");
  return client;
}

const cases = [
  ["super", "super_admin", "active", full],
  ["scoped", "admin", "active", { categories: { view: true, edit: true, delete: true } }],
  ["ungranted", "admin", "active", { reports: all }],
  ["viewer", "viewer", "active", readOnly],
  ["inactive", "admin", "inactive", full],
  ["invited", "admin", "invited", full],
  ["anonymous", null, null, {}],
];
for (const [label, role, status, permissions] of cases) {
  const auth = await signed(label, role, status, permissions);
  for (const [bucket, folder, module] of folders) {
    const name = `${run}-${label}.txt`;
    const key = `${folder}/${name}`;
    const allowed = status === "active" && (permissions[module]?.create || permissions[module]?.edit) || false;
    const file = auth.storage.from(bucket);
    const elevated = service.storage.from(bucket);
    const lookup = async () => ok(await elevated.list(folder, { search: name }), "estado real do objeto")
      .some((entry) => entry.name === name);
    const add = await file.upload(key, contents);
    assert.equal(!add.error, allowed, `${label} ${bucket}/${folder} upload`);
    assert.equal(await lookup(), allowed, "estado real após upload");
    if (!allowed) ok(await elevated.upload(key, contents), "objeto fictício para exclusão");
    const canEdit = status === "active" && permissions[module]?.edit === true;
    const update = await file.update(key, replacement);
    assert.equal(!update.error, canEdit, `${label} ${bucket}/${folder} edição`);
    const downloaded = ok(await elevated.download(key), "estado real após edição");
    assert.equal(await downloaded.text(), canEdit ? "QA replacement" : "QA fixture");
    await file.remove([key]);
    assert.equal(await lookup(), !allowed, `${label} ${bucket}/${folder} remoção`);
    if (!allowed) ok(await elevated.remove([key]), "limpeza da fixture");
  }
  console.log(`PASS Storage: ${label}, upload, edição e exclusão em 4 escopos`);
}
