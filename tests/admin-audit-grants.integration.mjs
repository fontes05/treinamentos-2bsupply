import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const api = "http://127.0.0.1:54321";
const app = "http://127.0.0.1:3097";
const mail = "http://127.0.0.1:54324";
const container = "supabase_db_ab-auth-qa-1bb1bd38";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
assert.equal(process.env.NEXT_PUBLIC_SITE_URL, app);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(api, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const profiles = "treinamentos_admin_profiles";
const audit = "treinamentos_admin_audit_log";
const accept = ({ data, error }, reason) => {
  assert.equal(error?.code ?? null, null, reason);
  return data;
};

async function account(name, { status = "active", confirmed = true, users = false, signIn = false } = {}) {
  const address = `audit-${name}-${randomUUID()}@example.test`;
  const password = `QA!+${randomUUID()}`;
  const { user } = accept(await service.auth.admin.createUser({ email: address, password, email_confirm: confirmed }), "criação fictícia");
  accept(await service.from(profiles).insert({
    id: user.id, email: address, full_name: "Teste de auditoria", role: users ? "admin" : "custom",
    status, permissions: users ? { users: { view: true, edit: true } } : {},
  }), "criação do perfil fictício");
  const cookies = new Map();
  if (signIn) {
    const client = createServerClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      cookies: {
        getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
        setAll: (items) => items.forEach(({ name, value }) => cookies.set(name, value)),
      },
    });
    accept(await client.auth.signInWithPassword({ email: address, password }), "login fictício");
  }
  return { id: user.id, address, cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") };
}

function change(actor, target, action, payload) {
  return fetch(`${app}/api/admin/users/${target.id}${action ? "/actions" : ""}`, {
    method: action ? "POST" : "PATCH",
    headers: { cookie: actor.cookie, origin: app, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function checkMail(email, type) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const { messages } = await (await fetch(mail + "/api/v1/messages")).json();
    for (const message of (messages ?? []).filter((m) => m.To.some((to) => to.Address === email))) {
      const detail = await (await fetch(mail + "/api/v1/message/" + message.ID)).json();
      if (detail.HTML?.includes(`#type=${type}`)) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.fail(`Mailpit não recebeu o tipo ${type}`);
}

const operator = await account("operator", { users: true, signIn: true });
const outsider = await account("outsider", { signIn: true });
const disabled = await account("disabled", { status: "inactive" });
const recovered = await account("confirmed", { status: "invited" });
const invited = await account("unconfirmed", { status: "invited", confirmed: false });

accept(await service.from(audit).insert({
  actor_id: operator.id, target_id: disabled.id, action: "user_deactivated", changes: { before: { status: "active" } },
}), "INSERT de auditoria preservado");
const lookup = await service.from(audit).select("id,target_id,action,created_at,changes").eq("target_id", disabled.id).single();
const entry = accept(lookup, "SELECT limitado de auditoria");
assert.equal(entry.changes.before.status, "active");
assert.equal((await service.from(audit).select("actor_id").limit(1)).error?.code, "42501");
assert.equal((await service.from(audit).update({ changes: {} }).eq("id", entry.id)).error?.code, "42501");
assert.equal((await service.from(audit).delete().eq("id", entry.id)).error?.code, "42501");
assert.equal((await change(outsider, disabled, false, { status: "active" })).status, 403);
assert.equal((await change(outsider, recovered, true, { action: "resend_invite" })).status, 403);

assert.equal((await change(operator, disabled, false, { status: "active" })).status, 200);
assert.equal(accept(await service.from(profiles).select("status").eq("id", disabled.id).single()).status, "active");

for (const [target, kind, event] of [
  [recovered, "recovery", "password_recovery"], [invited, "invite", "resend_invite"],
]) {
  const send = await change(operator, target, true, { action: "resend_invite" });
  assert.equal(send.status, 200, `HTTP para ${kind}`);
  await checkMail(target.address, kind);
  const rows = accept(await service.from(audit).select("id,action").eq("target_id", target.id), "evento de envio");
  assert.ok(rows.some((row) => row.action === event));
  assert.equal((await change(operator, target, true, { action: "resend_invite" })).status, 429);
}

const protection = `
begin;
do $$
declare last_admin uuid;
begin
  select id into strict last_admin from public.treinamentos_admin_profiles
    where role = 'super_admin' and status = 'active' order by id limit 1;
  update public.treinamentos_admin_profiles set status='inactive'
    where role='super_admin' and status='active' and id <> last_admin;
  begin
    update public.treinamentos_admin_profiles set status='inactive' where id=last_admin;
    raise exception 'Desativação do último Super Administrador foi permitida';
  exception when check_violation then null;
  end;
  begin
    delete from public.treinamentos_admin_profiles where id=last_admin;
    raise exception 'Exclusão do último Super Administrador foi permitida';
  exception when check_violation then null;
  end;
end $$;
rollback;
`;
execFileSync("docker", ["exec","-i",container,"psql","-X","-q","-U","postgres","-v","ON_ERROR_STOP=1"],
  { input: protection, encoding: "utf8" });
console.log("PASS: auditoria, imutabilidade, reativação, convite, recuperação, bloqueios e último Super Administrador.");