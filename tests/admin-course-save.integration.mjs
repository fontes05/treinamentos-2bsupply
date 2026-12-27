import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const api = "http://127.0.0.1:54321";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
const auth = { persistSession: false, autoRefreshToken: false };
const create = () => createClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth });
const service = createClient(api, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth });
const anon = create();
const run = randomUUID();
const bucket = "treinamentos-privado";
const key = `cursos/${run}.png`;
const url = `/api/midia/${key}`;
const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");
const actorIds = [];
const courseIds = [];
const teacherIds = [];
let categoryId;

function ok(result, label = "operação") {
  assert.equal(result.error?.code ?? null, null, `${label}: ${result.error?.message ?? ""}`);
  return result.data;
}

async function actor(name, status, permissions) {
  const email = `qa-save-${name}-${run}@example.test`;
  const password = `Qa@+${randomUUID()}`;
  const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }));
  actorIds.push(user.id);
  ok(await service.from("treinamentos_admin_profiles").insert({ id: user.id, email, full_name: "QA curso", status, permissions, role: "custom" }));
  const session = create();
  ok(await session.auth.signInWithPassword({ email, password }));
  return session;
}

const tables = ["modulos", "aulas_extras", "beneficios", "certificados"];
const children = async (table, id) => ok(await service.from(`treinamentos_${table}`).select("*").eq("curso_id", id).order("id"));
const revision = async (client, id) => ok(await client.rpc("treinamentos_curso_revisao", { p_id: id }), "revisão");
const save = (client, id, rev, payload) => client.rpc("treinamentos_gravar_curso", { p_id: id, p_revision: rev, p_payload: payload });
const visible = async (client) => ok(await client.rpc(client === anon ? "treinamentos_midia_visivel" : "treinamentos_midia_administrativa", { p_url: url }), "visibilidade");

try {
  const creator = await actor("creator", "active", { trainings: { view: true, create: true } });
  const editor = await actor("editor", "active", { trainings: { view: true, edit: true } });
  const ungranted = await actor("viewer", "active", { trainings: { view: true } });
  const outsider = await actor("outsider", "active", { categories: { view: true } });
  const inactive = await actor("inactive", "inactive", { trainings: { view: true, edit: true } });
  categoryId = ok(await service.from("treinamentos_categorias").insert({ nome: "QA transacional", slug: `qa-save-${run}` }).select("id").single()).id;

  ok(await creator.storage.from(bucket).upload(key, bytes, { contentType: "image/png" }), "upload privado autorizado");
  assert.ok((await outsider.storage.from(bucket).upload(`cursos/${randomUUID()}.png`, bytes, { contentType: "image/png" })).error);
  assert.ok((await inactive.storage.from(bucket).upload(`cursos/${randomUUID()}.png`, bytes, { contentType: "image/png" })).error);
  assert.ok((await editor.storage.from(bucket).createSignedUrl(key, 60)).error);
  assert.ok((await editor.storage.from(bucket).download(key)).error);
  const { data: { publicUrl } } = anon.storage.from(bucket).getPublicUrl(key);
  assert.equal((await fetch(publicUrl)).ok, false);
  assert.equal(await visible(anon), false);

  const payload = {
    course: { titulo: "QA original", slug: `qa-save-${run}`, status: "rascunho", categoria_id: categoryId, imagem_url: url },
    teacher: { nome: "QA docente", descricao: null, cargo: null, foto_url: null },
    modules: [{ titulo: "QA módulo", ordem: 1 }],
    extras: [{ titulo: "QA extra", grupo_titulo: "QA grupo", ordem: 1, grupo_ordem: 1 }],
    benefits: [{ titulo: "QA benefício", ordem: 1, icone: "Award" }],
    certificates: [{ titulo: "QA certificado", ordem: 1 }],
  };
  const id = ok(await save(creator, null, null, payload), "criação atômica");
  courseIds.push(id);
  const link = ok(await service.from("treinamentos_curso_professores").select("professor_id").eq("curso_id", id).single());
  teacherIds.push(link.professor_id);
  const before = await Promise.all(tables.map((table) => children(table, id)));
  assert.ok(before.every((rows) => rows.length === 1));

  ok(await service.from("treinamentos_categorias").update({ icone_svg_url: url }).eq("id", categoryId));
  assert.equal(await visible(anon), false, "categoria pública não publica mídia de cursos");
  assert.equal(await visible(outsider), false, "categoria não concede leitura privada do curso");
  ok(await service.from("treinamentos_categorias").update({ icone_svg_url: null }).eq("id", categoryId));
  assert.equal(await visible(editor), true);
  assert.equal(await visible(outsider), false);
  assert.equal(await visible(inactive), false);
  assert.equal(await visible(anon), false);

  const savedRevision = await revision(editor, id);
  assert.ok(savedRevision);
  assert.equal((await save(ungranted, id, savedRevision, payload)).error?.code, "42501");
  assert.equal((await save(inactive, id, savedRevision, payload)).error?.code, "42501");
  assert.equal((await save(editor, null, null, payload)).error?.code, "42501");
  assert.equal(await revision(editor, id), savedRevision);

  const edited = structuredClone(payload);
  edited.course.titulo = "QA editado";
  [edited.modules, edited.extras, edited.benefits, edited.certificates].forEach((items, index) => {
    items[0].id = before[index][0].id;
    items[0].titulo += " atualizado";
  });
  edited.modules.push({ titulo: "QA novo módulo", ordem: 2 });
  edited.extras = [];
  const failure = structuredClone(edited);
  failure.certificates[0].titulo = "QA FAIL AFTER WRITES";
  assert.equal((await save(editor, id, savedRevision, failure)).error?.code, "23514");
  assert.equal(await revision(editor, id), savedRevision);
  assert.deepEqual(await Promise.all(tables.map((table) => children(table, id))), before);

  ok(await save(editor, id, savedRevision, edited), "edição apenas com trainings.edit");
  const after = await Promise.all(tables.map((table) => children(table, id)));
  after.forEach((rows, index) => assert.ok(rows.some((row) => row.id === before[index][0].id)));
  assert.equal(after[0].length, 2);
  assert.equal(after[1][0].ativo, false);
  edited.modules[1].id = after[0].find((row) => row.ordem === 2).id;

  const concurrentRevision = await revision(editor, id);
  const drafts = ["QA concorrente A", "QA concorrente B"].map((titulo) => ({
    ...edited, course: { ...edited.course, titulo, status: "publicado" },
  }));
  const races = await Promise.all(drafts.map((draft) => save(editor, id, concurrentRevision, draft)));
  assert.deepEqual(races.map((result) => result.error?.code ?? "OK").sort(), ["OK", "PT409"]);
  assert.equal(await visible(anon), true);

  const shared = ok(await service.from("treinamentos_cursos").insert({
    titulo: "QA compartilhado", slug: `qa-shared-${run}`, imagem_url: url, status: "publicado",
  }).select("id").single()).id;
  courseIds.push(shared);
  ok(await service.from("treinamentos_curso_professores").insert({
    curso_id: shared, professor_id: link.professor_id, papel: "Professor", ordem: 0,
  }));
  const beforeTeacherEdit = await revision(editor, id);
  ok(await save(editor, id, beforeTeacherEdit, {
    ...edited, course: { ...edited.course, status: "publicado" },
    teacher: { ...edited.teacher, nome: "QA docente editado somente neste curso" },
  }));
  const newLink = ok(await service.from("treinamentos_curso_professores").select("professor_id").eq("curso_id", id).single());
  const sharedLink = ok(await service.from("treinamentos_curso_professores").select("professor_id").eq("curso_id", shared).single());
  assert.equal(sharedLink.professor_id, link.professor_id);
  assert.notEqual(newLink.professor_id, link.professor_id);
  teacherIds.push(newLink.professor_id);
  ok(await service.from("treinamentos_cursos").update({ status: "rascunho" }).eq("id", id));
  assert.equal(await visible(anon), true);
  ok(await service.from("treinamentos_cursos").update({ status: "rascunho" }).eq("id", shared));
  assert.equal(await visible(anon), false);
  assert.equal(await visible(editor), true);
  console.log("PASS: cursos atômicos, permissões, filhos, rollback de falha SQL e 1 de 2 concorrentes");
  console.log("PASS: upload e bloqueio direto; draft → publicado → compartilhado → revogado");
} finally {
  for (const table of ["curso_professores", ...tables]) {
    if (courseIds.length) await service.from(`treinamentos_${table}`).delete().in("curso_id", courseIds);
  }
  if (courseIds.length) await service.from("treinamentos_cursos").delete().in("id", courseIds);
  if (teacherIds.length) await service.from("treinamentos_professores").delete().in("id", teacherIds);
  if (categoryId) await service.from("treinamentos_categorias").delete().eq("id", categoryId);
  await service.storage.from(bucket).remove([key]);
  for (const id of actorIds) await service.auth.admin.deleteUser(id);
}