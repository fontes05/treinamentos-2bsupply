import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";

const loadDependency = createRequire(import.meta.url);

// Exercise the route handlers with isolated Supabase and Next adapters.
function load(file, adapters = {}) {
  const source = readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (id) => Object.hasOwn(adapters, id) ? adapters[id] : loadDependency(id), mod, mod.exports,
  );
  return mod.exports;
}

process.env.ADMIN_AUTH_FLOW_SECRET = "isolated-test-secret";
const flow = load("lib/admin/auth-flow.ts", { "server-only": {} });
const requestOrigin = load("lib/admin/request-origin.ts");

test("usa somente a origem pública configurada quando o Next.js usa host interno", () => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    process.env.NEXT_PUBLIC_SITE_URL = "http://127.0.0.1:3097";
    const nextUrl = { origin: "http://localhost:3097" };
    assert.equal(requestOrigin.isSameSiteOrigin({
      headers: new Headers({ origin: "http://127.0.0.1:3097" }), nextUrl,
    }), true);
    assert.equal(requestOrigin.isSameSiteOrigin({
      headers: new Headers({ origin: "http://localhost:3097" }), nextUrl,
    }), false);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = previous;
  }
});
const origin = "http://localhost:3000";
const password = "Símbolos!&%+=🧪123";
const response = {
  json: (body, options) => ({
    body, status: options?.status ?? 200, cookies: { set() {} },
  }),
};
const request = (body) => ({
  headers: new Headers({ origin }),
  nextUrl: new URL(origin),
  json: async () => body,
});

function setup({ userId = "recipient", sessionId = "verified", status = "invited", failActivation = false } = {}) {
  const writes = [];
  const token = flow.createAdminAuthFlowToken("recipient", "verified", "recovery");
  const profileQuery = {
    select: () => profileQuery,
    eq: () => profileQuery,
    update: (change) => { writes.push(change.status); return profileQuery; },
    maybeSingle: async () => writes.includes("active") && failActivation
      ? { error: { code: "test_failure" } } : { data: { id: "recipient", status } },
  };
  const adapters = {
    "next/server": { NextResponse: response },
    "next/headers": { cookies: async () => ({ get: () => ({ value: token }), delete() {} }) },
    "@/lib/admin/auth-flow": flow,
    "@/lib/admin/request-origin": requestOrigin,
    "@/lib/admin/server-auth": { writeAudit: async (entry) => writes.push(entry.action) },
    "@/lib/supabase/admin": { getSupabaseAdmin: () => ({ from: () => profileQuery }) },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => ({
      auth: {
        getUser: async () => ({ data: { user: { id: userId } } }),
        getClaims: async () => ({ data: { claims: { session_id: sessionId } } }),
        updateUser: async (params) => { writes.push(params.password); return {}; },
      },
    }) },
  };
  return { writes, post: load("app/api/admin/complete-password/route.ts", adapters).POST };
}

const valid = { password, confirmation: password, sessionId: "verified" };

test("rejeita uma sessão de outra conta antes de atualizar a senha", async () => {
  const { post, writes } = setup({ userId: "original-admin" });
  assert.equal((await post(request(valid))).status, 401);
  assert.deepEqual(writes, []);
});

test("rejeita uma aba desatualizada e uma sessão diferente da mesma conta", async () => {
  const { post, writes } = setup({ sessionId: "new-login" });
  assert.equal((await post(request({ ...valid, sessionId: "old-tab" }))).status, 401);
  assert.equal((await post(request(valid))).status, 401);
  assert.deepEqual(writes, []);
});

test("rejeita senha divergente e perfil inativo", async () => {
  const { post, writes } = setup({ status: "inactive" });
  assert.equal((await post(request({ ...valid, confirmation: "senha diferente" }))).status, 400);
  assert.equal((await post(request(valid))).status, 403);
  assert.deepEqual(writes, []);
});

test("preserva caracteres e ativa o perfil somente após gravar a senha", async () => {
  const { post, writes } = setup();
  assert.equal((await post(request(valid))).status, 200);
  assert.deepEqual(writes, [password, "active", "user_activated"]);
});

test("recuperação de conta ativa preserva o perfil", async () => {
  const { post, writes } = setup({ status: "active" });
  assert.equal((await post(request(valid))).status, 200);
  assert.deepEqual(writes, [password]);
});

test("falha parcial de ativação não registra sucesso", async () => {
  const { post, writes } = setup({ failActivation: true });
  assert.equal((await post(request(valid))).status, 409);
  assert.deepEqual(writes, [password, "active"]);
});

test("comprovante expirado é recusado", (context) => {
  context.mock.method(Date, "now", () => 0);
  const token = flow.createAdminAuthFlowToken("recipient", "verified", "invite");
  Date.now.mock.mockImplementation(() => 16 * 60 * 1000);
  assert.equal(flow.verifyAdminAuthFlowToken(token), null);
});

test("a confirmação exige um token e assina exclusivamente a sessão verificada", async () => {
  const calls = [];
  let signed;
  const query = {
    select: () => query,
    eq: (_column, value) => { calls.push(value); return query; },
    maybeSingle: async () => ({ data: { status: "invited" } }),
  };
  const { POST } = load("app/api/admin/auth-flow/start/route.ts", {
    "next/server": { NextResponse: { json: (body, options) => ({
      ...response.json(body, options), cookies: { set: (_name, value) => { signed = value; } },
    }) } },
    "@/lib/admin/auth-flow": flow,
    "@/lib/admin/request-origin": requestOrigin,
    "@/lib/supabase/admin": { getSupabaseAdmin: () => ({ from: () => query }) },
    "@/lib/supabase/server": { createServerSupabaseClient: async () => ({
      auth: {
        verifyOtp: async (input) => {
          calls.push(input.type);
          if (input.token_hash !== "fixture-token-valid") return { error: {}, data: {} };
          return { data: { user: { id: "recipient" }, session: { access_token: "fixture-session" } } };
        },
        getClaims: async (token) => {
          assert.equal(token, "fixture-session");
          return { data: { claims: { sub: "recipient", session_id: "verified" } } };
        },
      },
    }) },
  });
  assert.equal((await POST(request({ flow: "invite" }))).status, 400);
  assert.equal((await POST(request({ flow: "invite", tokenHash: "fixture-token-expired" }))).status, 401);
  assert.equal(signed, undefined);
  assert.equal((await POST(request({ flow: "invite", tokenHash: "fixture-token-valid" }))).status, 200);
  assert.equal(flow.verifyAdminAuthFlowToken(signed).userId, "recipient");
  assert.deepEqual(calls, ["invite", "invite", "recipient"]);
});
