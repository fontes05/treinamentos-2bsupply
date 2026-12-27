import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const api = "http://127.0.0.1:54321";
const site = "http://127.0.0.1:3097";
const mail = "http://127.0.0.1:54324";
const container = process.env.QA_DB_CONTAINER ?? "";
assert.match(container, /^supabase_db_ab-auth-qa-[a-f0-9]{8}$/);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
const options = { auth: { autoRefreshToken: false, persistSession: false } };
const anon = () => createClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, options);
const service = createClient(api, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const profileTable = "treinamentos_admin_profiles";
const auditTable = "treinamentos_admin_audit_log";
const redirectTo = site + "/admin/definir-senha";
const slug = randomUUID().slice(0, 8);
const address = (name) => `${name}-${slug}@example.test`;
const password = () => `QA+!&%=${randomUUID()}`;
const db = (sql) => execFileSync("docker", ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const result = ({ data, error }, label) => {
  assert.ok(!error, `${label}: ${error?.code ?? error?.status ?? "erro"}`);
  return data;
};

async function latestMail(email, type, previous) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const { messages } = await (await fetch(mail + "/api/v1/messages")).json();
    for (const message of messages ?? []) {
      if (message.ID === previous || !message.To.some((to) => to.Address === email)) continue;
      const detail = await (await fetch(`${mail}/api/v1/message/${message.ID}`)).json();
      const href = detail.HTML.match(/href="([^"]+#type=(?:invite|recovery)[^"]+)"/)?.[1];
      if (!href) continue;
      const url = new URL(href.replaceAll("&amp;", "&"));
      assert.equal(url.origin, site);
      assert.equal(url.pathname, "/admin/auth/confirm");
      const parameters = new URLSearchParams(url.hash.slice(1));
      if (parameters.get("type") !== type) continue;
      const hash = parameters.get("token_hash");
      assert.ok(hash && /^[\w-]{16,256}$/.test(hash), "template entregou um token no formato esperado");
      return { id: message.ID, subject: message.Subject, hash };
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  assert.fail("Mensagem esperada não chegou ao Mailpit.");
}

assert.equal(db("select count(*) from pg_class where relname in ('treinamentos_admin_profiles', 'treinamentos_admin_audit_log') and relrowsecurity and relforcerowsecurity"), "2");
console.log("PASS RLS e FORCE RLS nas duas tabelas");
const mainEmail = address("principal");
const mainPassword = password();
const { user: main } = result(await service.auth.admin.createUser({
  email: mainEmail, email_confirm: true, password: mainPassword,
}), "criar super administrador fictício");
const existingSuper = result(await service.from(profileTable).select("id").eq("role", "super_admin").eq("status", "active").limit(1).maybeSingle(), "localizar administrador da fixture");
const mainRole = existingSuper ? "admin" : "super_admin";
result(await service.from(profileTable).insert({
  id: main.id, email: mainEmail, full_name: "Administrador QA", role: mainRole, status: "active",
}), "criar perfil ativo");
assert.equal((await service.from(profileTable).update({ status: "inactive" }).eq("id", existingSuper?.id ?? main.id)).error?.code, "23514");
console.log("PASS trigger bloqueia desativação do último Super Administrador");

const firstEmail = address("convidado");
const inviteOptions = { redirectTo, data: { full_name: "Convidado Fictício QA" } };
const { user: invite } = result(await service.auth.admin.inviteUserByEmail(firstEmail, inviteOptions), "emitir convite");
result(await service.from(profileTable).upsert({
  id: invite.id, email: firstEmail, full_name: "Convidado Fictício QA", role: "viewer", status: "invited",
}), "salvar perfil convidado como a aplicação");
const notice = await latestMail(firstEmail, "invite");
assert.match(notice.subject, /Seu convite/);
console.log("PASS e-mail Invite user entregue no Mailpit com HTML, assunto e fragmento válidos");
await new Promise((done) => setTimeout(done, 1250));
const { user: reissued } = result(await service.auth.admin.inviteUserByEmail(firstEmail, inviteOptions), "reenviar para usuário não confirmado");
assert.equal(reissued.id, invite.id);
const renewal = await latestMail(firstEmail, "invite", notice.id);
console.log("PASS novo convite entregue para conta não confirmada com UUID preservado");

const occupied = anon();
result(await occupied.auth.signInWithPassword({ email: mainEmail, password: mainPassword }), "login principal");
const verified = result(await occupied.auth.verifyOtp({ token_hash: renewal.hash, type: "invite" }), "verificar convite sobre sessão anterior");
assert.equal(verified.user.id, invite.id);
const firstClaims = result(await occupied.auth.getClaims(verified.session.access_token), "claims verificadas");
assert.equal(firstClaims.claims.sub, invite.id);
assert.equal(typeof firstClaims.claims.session_id, "string");
assert.equal(result(await occupied.auth.getUser(), "identidade da sessão").user.id, invite.id);
const recipientPwd = password();
result(await occupied.auth.updateUser({ password: recipientPwd }), "definir senha com caracteres especiais");
result(await anon().auth.signInWithPassword({ email: firstEmail, password: recipientPwd }), "login novo usuário");
result(await anon().auth.signInWithPassword({ email: mainEmail, password: mainPassword }), "confirmar senha anterior");
assert.ok((await anon().auth.signInWithPassword({ email: mainEmail, password: recipientPwd })).error);
const mainProfile = result(await service.from(profileTable).select("role,status,permissions").eq("id", main.id).single(), "perfil principal");
assert.deepEqual(mainProfile, { role: mainRole, status: "active", permissions: {} });
console.log("PASS troca de sessão no SDK, login novo e senha/perfil anteriores preservados");
assert.equal((await anon().auth.verifyOtp({ token_hash: renewal.hash, type: "invite" })).error?.code, "otp_expired");
console.log("PASS link utilizado não pode ser reutilizado");

await new Promise((done) => setTimeout(done, 1250));
result(await anon().auth.resetPasswordForEmail(firstEmail, { redirectTo }), "solicitar recuperação");
const recovery = await latestMail(firstEmail, "recovery");
assert.match(recovery.subject, /Recuperação de senha/);
const recoveryClient = anon();
const recovered = result(await recoveryClient.auth.verifyOtp({ token_hash: recovery.hash, type: "recovery" }), "verificar recuperação");
assert.equal(recovered.user.id, invite.id);
const recoveryClaims = result(await recoveryClient.auth.getClaims(recovered.session.access_token), "claims de recuperação");
assert.notEqual(recoveryClaims.claims.session_id, firstClaims.claims.session_id);
const recoveredPwd = password();
result(await recoveryClient.auth.updateUser({ password: recoveredPwd }), "gravar senha de recuperação");
result(await anon().auth.signInWithPassword({ email: firstEmail, password: recoveredPwd }), "login após recuperação");
assert.ok((await anon().auth.signInWithPassword({ email: firstEmail, password: recipientPwd })).error);
console.log("PASS template Reset password entregue no Mailpit e recuperação concluída no mesmo UUID");
assert.equal(result(await service.from(profileTable).select("status").eq("id", invite.id).single(), "perfil pendente").status, "invited");
console.log("PASS confirmação e troca de senha isoladas do SDK não ativam o perfil por si só");
const otherDevice = anon();
result(await otherDevice.auth.signInWithPassword({ email: firstEmail, password: recoveredPwd }), "outra sessão após a redefinição");
assert.ok(!(await recoveryClient.auth.signOut({ scope: "local" })).error);
assert.equal((await recoveryClient.auth.getUser()).data.user, null);
assert.equal(result(await otherDevice.auth.getUser(), "outra sessão após logout local").user.id, invite.id);
console.log("PASS logout local encerra a sessão atual e preserva a outra sessão");

const expiredEmail = address("expirado");
const { user: expiredUser } = result(await service.auth.admin.inviteUserByEmail(expiredEmail, inviteOptions), "emitir convite para expiração");
const expired = await latestMail(expiredEmail, "invite");
db(`update auth.users set confirmation_sent_at = now() - interval '2 hours' where id = '${expiredUser.id}'`);
assert.equal((await anon().auth.verifyOtp({ token_hash: expired.hash, type: "invite" })).error?.code, "otp_expired");
console.log("PASS GoTrue recusa convite com data de emissão envelhecida na fixture");

const publicRead = await anon().from(profileTable).select("id");
assert.ok(publicRead.error || publicRead.data.length === 0);
const signed = anon();
result(await signed.auth.signInWithPassword({ email: firstEmail, password: recoveredPwd }), "sessão restrita");
const visibleProfiles = result(await signed.from(profileTable).select("id"), "RLS perfis");
assert.deepEqual(visibleProfiles.map((row) => row.id), [invite.id]);
assert.deepEqual(result(await signed.from(auditTable).select("id"), "RLS auditoria"), []);
const audit = result(await service.from(auditTable).insert({
  actor_id: main.id, target_id: invite.id, action: "user_activated",
}).select("id").single(), "criar auditoria fictícia");
assert.equal((await service.from(auditTable).update({ action: "user_updated" }).eq("id", audit.id)).error?.code, "42501");
console.log("PASS RLS separa perfis e auditoria, e o trigger impede editar auditoria");

result(await service.auth.admin.updateUserById(invite.id, { ban_duration: "876000h" }), "bloquear fixture");
assert.ok((await anon().auth.signInWithPassword({ email: firstEmail, password: recoveredPwd })).error);
console.log("PASS Auth bloqueia login da fixture banida");
