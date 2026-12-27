import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = "http://127.0.0.1:54321";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, url, "Somente a instância isolada é permitida.");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const browserClient = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, options);
const fixtureAdmin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const run = randomUUID().slice(0, 8);
const all = { view: true, create: true, edit: true, delete: true };
const none = [false, false, false];
const cases = [
  ["super", "super_admin", "active", { categories: all, testimonials: all }, [true, true, true], [true, true, true]],
  ["scoped", "admin", "active", {
    categories: { view: true, create: true, delete: true },
    testimonials: { view: true, edit: true },
  }, [true, false, true], [false, true, false]],
  ["ungranted", "admin", "active", { users: all }, none, none],
  ["viewer", "viewer", "active", { categories: { view: true }, testimonials: { view: true } }, none, none],
  ["inactive", "admin", "inactive", { categories: all, testimonials: all }, none, none],
  ["invited", "admin", "invited", { categories: all, testimonials: all }, none, none],
  ["anonymous", null, null, null, none, none],
];
const category = (label, active = true) => ({ slug: `${run}-${label}`, nome: label, ativo: active });
const testimonial = (label) => ({ nome: label, cargo: "QA", depoimento: "Conteúdo fictício", estrelas: 5 });
const tables = [
  { name: "treinamentos_categorias", entry: category },
  { name: "treinamentos_depoimentos", entry: testimonial },
];

function required(result, label) {
  assert.equal(result.error?.code ?? null, null, label);
  return result.data;
}

async function actor(label, role, status, permissions) {
  const client = browserClient();
  if (!role) return client;
  const email = `${label}-rls-${run}@example.test`;
  const password = `QA-only!+${randomUUID()}`;
  const account = required(await fixtureAdmin.auth.admin.createUser({
    email, password, email_confirm: true,
  }), "criar conta fictícia");
  required(await fixtureAdmin.from("treinamentos_admin_profiles").insert({
    id: account.user.id, full_name: `QA ${label}`, email, role, status, permissions,
  }), "gravar perfil fictício");
  required(await client.auth.signInWithPassword({ email, password }), "sessão real da fixture");
  return client;
}

async function verifyWrites(client, table, label, expected) {
  const seed = required(await fixtureAdmin.from(table.name)
    .insert(table.entry(`${label}-seed-${run}`)).select().single(), "gravar linha inicial");
  const insertedFixture = table.entry(`${label}-insert-${run}`);
  const inserted = await client.from(table.name).insert(insertedFixture).select();
  const inDb = required(await fixtureAdmin.from(table.name)
    .select("id").eq("nome", insertedFixture.nome), "conferir inserção no banco");
  assert.equal(inDb.length, expected[0] ? 1 : 0, `${label} / ${table.name} / INSERT`);
  if (expected[0]) assert.equal(required(inserted, "INSERT permitido").length, 1);

  const editedName = `${label}-edit-${run}`;
  const updated = await client.from(table.name).update({ nome: editedName }).eq("id", seed.id).select();
  const updatedRow = required(await fixtureAdmin.from(table.name)
    .select("*").eq("id", seed.id).single(), "conferir atualização no banco");
  if (expected[1]) {
    assert.equal(required(updated, "UPDATE permitido").length, 1);
    assert.equal(updatedRow.nome, editedName);
  } else {
    assert.deepEqual(updatedRow, seed, `${label} / ${table.name} / UPDATE`);
  }

  const deleted = await client.from(table.name).delete().eq("id", seed.id).select();
  const remaining = required(await fixtureAdmin.from(table.name)
    .select("*").eq("id", seed.id).maybeSingle(), "conferir exclusão no banco");
  if (expected[2]) {
    assert.equal(required(deleted, "DELETE permitido").length, 1);
    assert.equal(remaining, null);
  } else {
    assert.deepEqual(remaining, updatedRow, `${label} / ${table.name} / DELETE`);
  }
}

for (const [label, role, status, permissions, ...expected] of cases) {
  const client = await actor(label, role, status, permissions);
  for (const [index, table] of tables.entries()) {
    await verifyWrites(client, table, label, expected[index]);
  }
  console.log(`PASS ${label}: INSERT, UPDATE e DELETE conferidos no banco em ambos os módulos`);
}

const visible = required(await fixtureAdmin.from(tables[0].name)
  .insert(category("Pública QA")).select("id").single(), "categoria pública fictícia");
const hidden = required(await fixtureAdmin.from(tables[0].name)
  .insert(category("Inativa QA", false)).select("id").single(), "categoria inativa fictícia");
const publicQuote = required(await fixtureAdmin.from(tables[1].name)
  .insert(testimonial("Público QA")).select("id").single(), "depoimento público fictício");
const visitor = browserClient();
assert.deepEqual(required(await visitor.from(tables[0].name)
  .select("id").in("id", [visible.id, hidden.id]), "categoria pública"), [visible]);
assert.deepEqual(required(await visitor.from(tables[1].name)
  .select("id").eq("id", publicQuote.id), "depoimento público"), [publicQuote]);
console.log("PASS leitura pública mostra categorias ativas e depoimentos, preservando categoria inativa");
