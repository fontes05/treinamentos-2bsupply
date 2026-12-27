import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";

const realRequire = createRequire(import.meta.url);
const origin = "http://127.0.0.1:3097";
function load(path, { authorize = () => ({ ok: false, response: { status: 403 } }), admin, seen, mocks = {}, vars = {}, fetchMock } = {}) {
  const adapters = {
    "next/server": { NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) } },
    "@/lib/admin/server-auth": {
      requireAdminPermission: async (...args) => { seen?.push(args); return authorize(...args); },
      requireActiveAdmin: async () => authorize(),
    },
    "@/lib/admin/request-origin": { isSameSiteOrigin: (request) => request.headers.get("origin") === origin },
    "@/lib/admin/permissions": { hasPermission: (permissions, module, action) => permissions?.[module]?.[action] === true },
    "@/lib/supabase/admin": { getSupabaseAdmin: admin ?? (() => assert.fail("cliente privilegiado não deveria ser chamado")) },
    "@/lib/supabase/server": { createServerSupabaseClient: () => assert.fail("cliente de sessão não deveria ser chamado") },
    "@/lib/hotmart": new Proxy({}, { get: () => () => assert.fail("integração externa não deveria ser chamada") }),
  };
  const source = readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", "fetch", "process", outputText)(
    (name) => Object.hasOwn(mocks, name) ? mocks[name] : Object.hasOwn(adapters, name) ? adapters[name] : realRequire(name),
    mod, mod.exports, fetchMock ?? (() => assert.fail("rede externa proibida neste teste")), { env: vars },
  );
  return mod.exports;
}

const request = (body, requestOrigin = origin) => ({
  headers: new Headers({ origin: requestOrigin }),
  nextUrl: new URL(origin),
  json: async () => body,
});

test("rotas de integração recusam acesso antes de chamar fornecedores ou service_role", async () => {
  for (const [path, method, scope] of [
    ["hotmart/sync", "POST", ["profitability", "edit"]],
    ["hotmart/test", "GET", ["profitability"]],
    ["hotmart/sales-test", "GET", ["profitability"]],
    ["meetalfred/campaigns", "GET", ["enrollments"]],
    ["meetalfred/leads", "POST", ["enrollments", "edit"]],
    ["admin/das/sync", "POST", ["profitability", "edit"]],
  ]) {
    const seen = [];
    const handler = load(`app/api/${path}/route.ts`, { seen })[method];
    assert.equal((await handler(request({}))).status, 403);
    assert.deepEqual(seen, [scope]);
  }
});

test("Hotmart impede a sincronização com edição sem concessão de criação", async () => {
  const api = load("app/api/hotmart/sync/route.ts", {
    authorize: () => ({ ok: true, profile: { permissions: { profitability: { view: true, edit: true } } } }),
  });
  assert.equal((await api.POST(request({}))).status, 403);
});

test("SEO grava somente as três colunas permitidas e recusa outra origem", async () => {
  const calls = [];
  const builder = {
    update: (payload) => { calls.push(payload); return builder; },
    eq: () => builder,
    select: () => builder,
    maybeSingle: async () => ({ data: { id: "fixture" }, error: null }),
  };
  const api = load("app/api/admin/seo/cursos/route.ts", {
    authorize: (module, action) => {
      assert.equal(module, "seo");
      assert.equal(action, "edit");
      return { ok: true };
    },
    admin: () => ({ from: () => builder }),
  });
  const values = {
    id: "00000000-0000-0000-0000-000000000001",
    seo_titulo: "QA", seo_descricao: null, seo_palavra_chave: "teste", status: "publicado",
  };
  assert.equal((await api.PATCH(request(values, "http://127.0.0.1:3098"))).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await api.PATCH(request(values))).status, 200);
  assert.deepEqual(calls, [{ seo_titulo: "QA", seo_descricao: null, seo_palavra_chave: "teste" }]);
});

test("Hotmart autorizado grava venda e cliente a partir de resposta fictícia", async () => {
  const persisted = [];
  const sales = {
    select: (_columns, options) => options?.head ? { count: 1 } : sales,
    gte: () => sales,
    lte: async () => ({ data: [{ gross_amount: 100, hotmart_fee: 5, net_amount: 95 }] }),
    upsert: async (rows) => { persisted.push(...rows); return {}; },
  };
  const customers = {
    select: (_columns, options) => options?.head ? { count: 1 } : customers,
    in: async () => ({ data: [] }),
    insert: async (rows) => { persisted.push(...rows); return {}; },
  };
  const hotmart = {
    getHotmartSales: async () => ({ items: [{
      buyer: { name: "QA", email: "qa@example.test" },
      purchase: { transaction: "qa-tx", price: { value: 100 }, hotmart_fee: { total: 5 } },
    }] }),
  };
  const api = load("app/api/hotmart/sync/route.ts", {
    authorize: () => ({ ok: true, profile: { permissions: { profitability: { view: true, create: true, edit: true } } } }),
    admin: () => ({ from: (table) => table === "treinamentos_hotmart_vendas" ? sales : customers }),
    mocks: { "@/lib/hotmart": hotmart },
  });
  const result = await api.POST(request({ days: 1 }));
  assert.equal(result.status, 200);
  assert.equal(result.body.clients.inserted, 1);
  assert.equal(result.body.totals.net, 95);
  assert.equal(persisted[0].transaction, "qa-tx");
  assert.equal(persisted[1].email, "qa@example.test");
});

test("MeetAlfred autorizado lista campanha e grava retorno fictício do lead", async () => {
  let processed;
  const builder = {
    select: () => builder,
    in: async () => ({ data: [{ id: "qa", nome: "QA", email: "qa@example.test" }] }),
    update: (data) => { processed = data; return builder; },
    eq: async () => ({}),
  };
  const options = {
    authorize: () => ({ ok: true }),
    vars: { MEETALFRED_API_KEY: "fixture" },
    admin: () => ({ from: () => builder }),
    fetchMock: async (input, init) => {
      const url = new URL(input);
      assert.equal(url.host, "meetalfred.com");
      if (init.method === "GET") return Response.json([{ id: 9 }]);
      assert.equal(JSON.parse(init.body).email, "qa@example.test");
      return Response.json({ id: "lead-fixture" });
    },
  };
  const campaigns = load("app/api/meetalfred/campaigns/route.ts", options);
  assert.deepEqual((await campaigns.GET(request({}))).body.data, [{ id: 9 }]);
  const leads = load("app/api/meetalfred/leads/route.ts", options);
  const lead = await leads.POST(request({ campaignId: 9, clientIds: ["qa"] }));
  assert.equal(lead.body.summary.sent, 1);
  assert.equal(processed.meetalfred_lead_id, "lead-fixture");
});

test("DAS autorizado consulta retorno fictício e confirma a gravação pelo cliente da sessão", async () => {
  let saved;
  const builder = {
    select: () => builder,
    eq: () => builder,
    gte: () => builder,
    lt: () => builder,
    limit: async () => ({ data: [] }),
    insert: (row) => { saved = row; return builder; },
    single: async () => ({ data: { id: "custo-fixture" }, error: null }),
  };
  const cnpj = "11111111111111";
  const route = load("app/api/admin/das/sync/route.ts", {
    authorize: () => ({ ok: true }),
    vars: {
      SERPRO_CONSUMER_KEY: "fixture", SERPRO_CONSUMER_SECRET: "fixture",
      SERPRO_CERT_PFX_BASE64: "ZmFrZQ==", SERPRO_CERT_PASSWORD: "fixture",
      SERPRO_CONTRATANTE_CNPJ: cnpj, SERPRO_CONTRIBUINTE_CNPJ: cnpj,
    },
    mocks: {
      "@/lib/supabase/server": { createServerSupabaseClient: async () => ({ from: () => builder }) },
      "node:https": {
        request: (_url, _init, callback) => Object.assign(new EventEmitter(), {
          write() {},
          end() {
            const response = Object.assign(new EventEmitter(), { statusCode: 200, setEncoding() {} });
            callback(response);
            response.emit("data", '{"access_token":"test","jwt_token":"test"}');
            response.emit("end");
          },
        }),
      },
    },
    fetchMock: async (url) => {
      assert.equal(new URL(url).host, "gateway.apiserpro.serpro.gov.br");
      return Response.json({ status: 200, dados: {
        cnpjCompleto: cnpj,
        detalhamentoDas: { periodoApuracao: "202401", numeroDocumento: "12345678901234567", valores: { principal: 123.45 } },
      } });
    },
  });
  const result = await route.POST(request({ competencia: "2024-01" }));
  assert.equal(result.status, 200);
  assert.equal(saved.valor, 123.45);
  assert.equal(saved.data_inicio, "2024-01-31");
});
