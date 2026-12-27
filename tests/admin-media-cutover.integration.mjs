import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const api = "http://127.0.0.1:54321";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
const admin = createClient(api, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const legacy = admin.storage.from("treinamentos-media");
const managed = admin.storage.from("treinamentos-privado");
const key = `cursos/${randomUUID()}.png`;
const url = legacy.getPublicUrl(key).data.publicUrl;
const target = `/api/midia/${key}`;
const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");
let course;

function ok(result) {
  assert.equal(result.error?.code ?? null, null, result.error?.message);
  return result.data;
}

function replaceReferences(from, to, extra = "") {
  const script = readFileSync(new URL("../supabase/maintenance/trocar-referencias-midia.sql", import.meta.url), "utf8")
    .replace("FROM 'midia-referencias.csv' CSV HEADER", `FROM STDIN CSV HEADER
tabela,registro,coluna,anterior,nova
treinamentos_cursos,${course},imagem_url,${from},${to}
${extra}\\.`);
  return spawnSync("docker", ["exec", "-i", "supabase_db_ab-auth-qa-1bb1bd38", "psql", "-X", "-U", "postgres"], {
    input: script, encoding: "utf8", windowsHide: true,
  });
}

const reference = async () => ok(await admin.from("treinamentos_cursos").select("imagem_url").eq("id", course).single()).imagem_url;

try {
  ok(await legacy.upload(key, bytes, { contentType: "image/png", cacheControl: "0" }));
  course = ok(await admin.from("treinamentos_cursos").insert({
    titulo: "QA migração de mídia", slug: `media-qa-${randomUUID()}`, status: "rascunho", imagem_url: url,
  }).select("id").single()).id;
  assert.equal((await fetch(url)).status, 200);

  ok(await legacy.copy(key, key, { destinationBucket: "treinamentos-privado" }));
  assert.deepEqual(Buffer.from(await ok(await managed.download(key)).arrayBuffer()), bytes);
  const badRef = `treinamentos_cursos,ffffffff-ffff-ffff-ffff-ffffffffffff,imagem_url,${url},${target}\n`;
  assert.notEqual(replaceReferences(url, target, badRef).status, 0);
  assert.equal(await reference(), url);
  const forward = replaceReferences(url, target);
  assert.equal(forward.status, 0, forward.stderr);
  assert.equal(await reference(), target);

  ok(await legacy.remove([key]));
  assert.equal((await fetch(url)).ok, false);
  assert.equal((await fetch(managed.getPublicUrl(key).data.publicUrl)).ok, false);

  // The private copy stands in for the independently saved verified backup.
  ok(await managed.copy(key, key, { destinationBucket: "treinamentos-media" }));
  const reverse = replaceReferences(target, url);
  assert.equal(reverse.status, 0, reverse.stderr);
  assert.equal(await reference(), url);
  assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), bytes);
  console.log("PASS: cópia real, bytes conferidos, troca atômica, URL antigo revogado, restauração");
} finally {
  if (course) await admin.from("treinamentos_cursos").delete().eq("id", course);
  await legacy.remove([key]);
  await managed.remove([key]);
}