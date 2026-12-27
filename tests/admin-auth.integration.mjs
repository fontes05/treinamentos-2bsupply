import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

// This runner only accepts the isolated fixture stack described in the runbook.
const mailSite = "http://127.0.0.1:3097";
const app = process.env.QA_APP_ORIGIN ?? mailSite;
assert.ok([mailSite, "http://localhost:3097"].includes(app));
const flowCookie = async (context) => (await context.cookies()).find(({ name, domain }) =>
  name === "treinamentos-admin-auth-flow" && domain === new URL(app).hostname,
);
const api = "http://127.0.0.1:54321";
const mail = "http://127.0.0.1:54324";
const container = process.env.QA_DB_CONTAINER ?? "";
assert.match(container, /^supabase_db_ab-auth-qa-[a-f0-9]{8}$/);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
assert.ok(process.env.QA_PLAYWRIGHT && process.env.QA_CHROME && process.env.QA_SCREENSHOTS);
const { chromium } = await import(process.env.QA_PLAYWRIGHT);
const storage = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(api, process.env.SUPABASE_SERVICE_ROLE_KEY, storage);
const publicClient = () => createClient(api, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, storage);
const run = randomUUID().slice(0, 8);
const email = (user) => `${user.toLowerCase()}-${run}@example.test`;
const password = () => `Qa!+&%=${randomUUID()}`;
const profileTable = "treinamentos_admin_profiles";
const auditTable = "treinamentos_admin_audit_log";
const roles = { dashboard: { view: true }, categories: { view: true }, users: { view: true, create: true, edit: true } };
const minimal = { categories: { view: true } };
const shots = resolve(process.env.QA_SCREENSHOTS);
const checked = (result, label) => {
  assert.ok(!result.error, `${label}: ${result.error?.code ?? result.error?.status ?? "erro"}`);
  return result.data;
};
const note = (scenario, evidence) => console.log(`PASS ${scenario} — ${evidence}`);
const db = (sql) => execFileSync("docker", ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-Atq", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const profile = async (id) => checked(await admin.from(profileTable).select("*").eq("id", id).single(), "ler perfil");
const waitFor = async (check) => {
  for (let index = 0; index < 40; index += 1) {
    const value = await check();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error("Condição esperada não observada no ambiente isolado.");
};
const received = async (recipient, type, previous = new Set()) => waitFor(async () => {
  const list = await (await fetch(`${mail}/api/v1/messages`)).json();
  for (const message of list.messages ?? []) {
    if (previous.has(message.ID) || !message.To.some((to) => to.Address === recipient)) continue;
    const detail = await (await fetch(`${mail}/api/v1/message/${message.ID}`)).json();
    const href = detail.HTML.match(/href="([^"]+#type=(?:invite|recovery)[^"]+)"/)?.[1];
    if (!href) continue;
    const url = new URL(href.replaceAll("&amp;", "&"));
    assert.equal(url.origin, mailSite);
    assert.equal(url.pathname, "/admin/auth/confirm");
    if (new URLSearchParams(url.hash.slice(1)).get("type") === type) {
      // The optional localhost diagnostic uses the same loopback listener.
      return { url: app + url.pathname + url.hash, id: message.ID, subject: message.Subject };
    }
  }
  return null;
});
const seedActive = async (name, role, granted) => {
  const pwd = password();
  const address = email(name);
  const { user } = checked(await admin.auth.admin.createUser({ email: address, email_confirm: true, password: pwd }), "criar fixture");
  checked(await admin.from(profileTable).insert({ id: user.id, full_name: `${name} Teste QA`, email: address, status: "active", role, permissions: granted }), "gravar fixture");
  return { address, pwd, id: user.id };
};
const inviteFixture = async (name) => {
  const address = email(name);
  const { user } = checked(await admin.auth.admin.inviteUserByEmail(address, { redirectTo: `${app}/admin/definir-senha`, data: { full_name: `${name} Teste QA` } }), "convidar fixture");
  checked(await admin.from(profileTable).upsert({
    id: user.id, email: address, full_name: `${name} Teste QA`,
    status: "invited", role: "viewer", permissions: minimal,
  }), "preparar perfil pendente");
  return { address, id: user.id, mail: await received(address, "invite") };
};
const snapshot = async (page, file) => {
  // Capture only rendered content. The browser address bar and raw tokens are excluded.
  await page.screenshot({ path: resolve(shots, `${file}.png`), animations: "disabled" });
};
const requestAction = (context, id, action) => context.request.post(`${app}/api/admin/users/${id}/actions`, { data: { action } });
const me = async (context) => (await (await context.request.get(`${app}/api/admin/me`)).json()).profile;
const navigateConfirm = async (page, link) => {
  await page.goto(link);
  await page.getByRole("button", { name: "Confirmar acesso" }).waitFor();
};
const confirm = async (page) => {
  const response = page.waitForResponse((entry) => entry.url() === app + "/api/admin/auth-flow/start");
  await page.getByRole("button", { name: "Confirmar acesso" }).click();
  const confirmed = await response;
  assert.equal(confirmed.status(), 200, (await confirmed.json()).error);
  await page.waitForURL("**/admin/definir-senha");
  await page.locator("#password").waitFor();
  // Playwright's HTTP URL filter omits Secure cookies on 127.0.0.1, even when Chromium stores them.
  const cookie = await flowCookie(page.context());
  assert.ok(cookie?.httpOnly && cookie.secure && cookie.sameSite === "Lax", "cookie do fluxo precisa ser HttpOnly, Secure e SameSite=Lax");
  assert.equal(new URL(page.url()).hash, "");
};
const fillPassword = async (page, pwd, confirmation = pwd) => {
  await page.locator("#password").fill(pwd);
  await page.locator("#confirmation").fill(confirmation);
};
const submitPassword = (page) => page.getByRole("button", { name: "Salvar senha" }).click();
const login = async (page, fixture, target = "/admin/meu-perfil") => {
  await page.goto(`${app}/admin/login?next=${target}`);
  await page.locator("#email").fill(fixture.address);
  await page.locator("#senha").fill(fixture.pwd);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(`${app}${target}`);
};

async function runSuite() {
  await mkdir(shots, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.QA_CHROME });
  try {
    const browserContext = async (viewport = { width: 1280, height: 900 }) => {
      const context = await browser.newContext({ viewport });
      await context.route("**/*", (route) => {
        const origin = new URL(route.request().url()).origin;
        return [app, api].includes(origin) ? route.continue() : route.abort();
      });
      return context;
    };
    if (process.env.QA_PARTIAL_ONLY === "1") {
      await verifyPartialFailure(browserContext);
      return;
    }
    const superUser = await seedActive("Admin", "super_admin", roles);
    const management = await browserContext();
    const mgmtPage = await management.newPage();
    await login(mgmtPage, superUser);
    if (process.env.QA_STABLE_ONLY === "1") {
      const limited = await seedActive("Limitado", "viewer", minimal);
      const restricted = await browserContext();
      const restrictedPage = await restricted.newPage();
      await login(restrictedPage, limited);
      assert.equal((await restricted.request.get(`${app}/api/admin/users`)).status(), 403);
      assert.equal((await restricted.request.get(`${app}/admin/categorias`, { maxRedirects: 0 })).status(), 200);
      assert.equal((await restricted.request.get(`${app}/admin/usuarios`, { maxRedirects: 0 })).status(), 307);
      note(19, "perfil fictício com acesso a Categorias, página e API de Usuários bloqueadas");
      const blocked = await management.request.patch(`${app}/api/admin/users/${limited.id}`, { data: { status: "inactive" } });
      assert.equal(blocked.status(), 200, (await blocked.json()).error);
      assert.equal((await restricted.request.get(`${app}/api/admin/me`)).status(), 403);
      assert.equal((await restricted.request.get(`${app}/admin/meu-perfil`, { maxRedirects: 0 })).status(), 307);
      assert.ok((await publicClient().auth.signInWithPassword({ email: limited.address, password: limited.pwd })).error);
      assert.equal((await requestAction(management, limited.id, "password_recovery")).status(), 409);
      note(20, "inativação bloqueia sessão aberta, login e recuperação");
      const mobile = await browserContext({ width: 390, height: 844 });
      const mobilePage = await mobile.newPage();
      await login(mobilePage, superUser);
      await mobilePage.getByRole("button", { name: "Abrir menu do perfil" }).click();
      const signOut = mobilePage.getByRole("menuitem", { name: "Sair desta sessão" });
      await signOut.waitFor();
      const bounds = await signOut.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390);
      await snapshot(mobilePage, "09-menu-mobile");
      note(25, "menu visível e utilizável em 390 px");
      await signOut.click();
      await mobilePage.getByRole("button", { name: "Entrar" }).waitFor();
      assert.match(mobilePage.url(), /\/admin\/login/);
      assert.equal((await mobile.request.get(`${app}/api/admin/me`)).status(), 401);
      assert.equal((await me(management)).email, superUser.address);
      note(3, "logout no menu encerra somente a sessão do contexto móvel");
      await mobilePage.goBack();
      await mobilePage.waitForURL("**/admin/login*");
      assert.equal((await mobile.request.get(`${app}/admin/usuarios`, { maxRedirects: 0 })).status(), 307);
      note(4, "histórico e acesso direto conduzem ao login");
      await mobilePage.goto(`${app}/admin/login`);
      await mobilePage.getByRole("button", { name: "Esqueci minha senha" }).click();
      await mobilePage.getByRole("button", { name: "Enviar link de recuperação" }).waitFor();
      await snapshot(mobilePage, "06-recuperacao-login");
      return;
    }
    assert.equal((await me(management)).email, superUser.address);
    note(1, "login pelo navegador e identidade confirmada por /api/admin/me");
    await mgmtPage.getByText(superUser.address, { exact: true }).last().waitFor();
    await snapshot(mgmtPage, "02-meu-perfil");
    await mgmtPage.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await mgmtPage.getByRole("menuitem", { name: "Meu perfil" }).waitFor();
    await snapshot(mgmtPage, "01-menu-perfil");
    note(2, "menu aberto e página Meu perfil renderizada");
    await mgmtPage.keyboard.press("Escape");

    const clean = await browserContext();
    const mismatchedOrigin = await clean.request.post(`${app}/api/admin/auth-flow/start`, {
      headers: { origin: "http://127.0.0.1:3098" },
      data: { flow: "invite", tokenHash: "fixture-invalid-origin" },
    });
    assert.equal(mismatchedOrigin.status(), 400);
    assert.match((await mismatchedOrigin.json()).error, /Fluxo de autenticação inválido/);
    note("7a", "requisição de outra origem recusada; o convite real usa a origem pública configurada");
    assert.equal((await clean.request.get(`${app}/api/admin/users`)).status(), 401);
    const denied = await clean.request.get(`${app}/admin/usuarios`, { maxRedirects: 0 });
    assert.equal(denied.status(), 307);
    assert.match(denied.headers().location, /\/admin\/login/);
    note(23, "HTTP anônimo responde 401 na API e 307 para login na página");

    const recipient = email("Novo");
    const create = await management.request.post(`${app}/api/admin/users`, { data: { fullName: "Novo Usuário QA", email: recipient, role: "viewer", permissions: minimal } });
    assert.equal(create.status(), 201, (await create.json()).error);
    const created = checked(await admin.from(profileTable).select("*").eq("email", recipient).single(), "inspecionar criado");
    assert.equal(created.status, "invited");
    const creation = checked(await admin.from(auditTable).select("action, actor_id").eq("target_id", created.id).eq("action", "user_created").single(), "auditoria de criação");
    assert.equal(creation.actor_id, superUser.id);
    note(5, "POST 201 e perfil convidado no banco, com autor registrado em user_created");
    const invite = await received(recipient, "invite");
    assert.match(invite.subject, /Seu convite/);
    note(6, "mensagem HTML de convite no Mailpit com link local");
    await mgmtPage.goto(`${app}/admin/usuarios`);
    await mgmtPage.getByText(recipient, { exact: true }).waitFor();
    await mgmtPage.getByText("Convites pendentes", { exact: true }).waitFor();
    await snapshot(mgmtPage, "08-usuarios-convidados");
    await mgmtPage.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await mgmtPage.getByRole("menuitem", { name: "Meu perfil" }).click();
    await mgmtPage.waitForURL(`${app}/admin/meu-perfil`);
    assert.equal((await requestAction(management, created.id, "resend_invite")).status(), 429);
    note("14a", "API bloqueia repetição imediata após o primeiro convite");

    const recipientPage = await clean.newPage();
    await navigateConfirm(recipientPage, invite.url);
    await snapshot(recipientPage, "04-confirmacao-convite");
    await confirm(recipientPage);
    await recipientPage.getByText(recipient, { exact: false }).waitFor();
    note(7, "convite real aceito em navegador sem sessão anterior");
    const newPwd = password();
    await fillPassword(recipientPage, newPwd, password());
    await submitPassword(recipientPage);
    await recipientPage.getByText("As senhas não coincidem.").waitFor();
    note(11, "divergência recusada no formulário");
    await fillPassword(recipientPage, "", "");
    await snapshot(recipientPage, "05-definir-senha");
    await fillPassword(recipientPage, newPwd);
    await submitPassword(recipientPage);
    await recipientPage.getByText("Senha atualizada com sucesso.").waitFor();
    assert.equal(await flowCookie(clean), undefined);
    note(10, "senha com !+&%= aceita pelo Auth real");
    assert.equal((await profile(created.id)).status, "active");
    const activated = checked(await admin.from(auditTable).select("id").eq("target_id", created.id).eq("action", "user_activated").single(), "auditoria de ativação");
    note(17, "status ativo e evento user_activated gravados");

    const fresh = await browserContext();
    const freshPage = await fresh.newPage();
    await login(freshPage, { address: recipient, pwd: newPwd });
    note(18, "login independente com a nova senha");
    const savedPermissions = (await profile(created.id)).permissions;
    assert.equal(savedPermissions.categories.view, true);
    assert.equal(savedPermissions.users.view, false);
    assert.equal((await fresh.request.get(`${app}/api/admin/users`)).status(), 403);
    assert.equal((await fresh.request.get(`${app}/admin/categorias`, { maxRedirects: 0 })).status(), 200);
    assert.equal((await fresh.request.get(`${app}/admin/usuarios`, { maxRedirects: 0 })).status(), 307);
    note(19, "permissão de categorias preservada e acesso a Usuários recusado");

    const alreadyUsed = await browserContext();
    const usedPage = await alreadyUsed.newPage();
    await navigateConfirm(usedPage, invite.url);
    await usedPage.getByRole("button", { name: "Confirmar acesso" }).click();
    await usedPage.getByText(/inválido, expirou ou já foi utilizado/).waitFor();
    note(13, "mesmo link recusado por GoTrue depois da aceitação");

    const expired = await inviteFixture("Expirado");
    db(`update auth.users set confirmation_sent_at = now() - interval '2 hours' where id = '${expired.id}'`);
    await navigateConfirm(usedPage, expired.mail.url);
    await usedPage.getByRole("button", { name: "Confirmar acesso" }).click();
    await usedPage.getByText(/inválido, expirou ou já foi utilizado/).waitFor();
    await snapshot(usedPage, "07-link-expirado");
    note(12, "token com emissão histórica simulada no banco local recusado pelo GoTrue real");

    const pending = await inviteFixture("Conflito");
    const resend = await requestAction(management, pending.id, "resend_invite");
    assert.equal(resend.status(), 200, (await resend.json()).error);
    const renewed = await received(pending.address, "invite", new Set([pending.mail.id]));
    const { user: unconfirmed } = checked(await admin.auth.admin.getUserById(pending.id), "verificar UUID do convite");
    assert.equal(unconfirmed.email, pending.address);
    assert.equal(unconfirmed.email_confirmed_at, undefined);
    note(14, "segundo e-mail emitido para o mesmo UUID ainda não confirmado");

    const occupied = await browserContext();
    const occupiedPage = await occupied.newPage();
    await login(occupiedPage, superUser);
    const previous = await profile(superUser.id);
    await navigateConfirm(occupiedPage, renewed.url);
    await confirm(occupiedPage);
    await occupiedPage.getByText(pending.address, { exact: false }).waitFor();
    const stale = await occupied.newPage();
    await stale.goto(`${app}/admin/definir-senha`);
    await stale.locator("#password").waitFor();
    const pendingReset = await inviteFixture("Pendente");
    const pendingContext = await browserContext();
    const pendingPage = await pendingContext.newPage();
    await navigateConfirm(pendingPage, pendingReset.mail.url);
    await confirm(pendingPage);
    assert.equal((await profile(pendingReset.id)).status, "invited");
    const recovery = await requestAction(management, pendingReset.id, "resend_invite");
    assert.equal(recovery.status(), 200, (await recovery.json()).error);
    const recoveryMail = await received(pendingReset.address, "recovery");
    await navigateConfirm(occupiedPage, recoveryMail.url);
    await confirm(occupiedPage);
    const pendingPassword = password();
    await fillPassword(stale, password());
    await submitPassword(stale);
    await stale.getByText(/sessão mudou ou o link expirou/).waitFor();
    note(24, "segunda aba com sessão antiga recusada antes da troca de senha");
    await fillPassword(occupiedPage, pendingPassword);
    await submitPassword(occupiedPage);
    await occupiedPage.getByText("Senha atualizada com sucesso.").waitFor();
    assert.equal((await profile(pendingReset.id)).status, "active");
    note(15, "confirmado pendente recebeu recuperação e foi ativado no mesmo UUID");
    const acceptedAgain = await requestAction(management, pending.id, "resend_invite");
    assert.equal(acceptedAgain.status(), 429);
    const verifiedPassword = password();
    // Complete the already verified invite in a separate browser that kept its own session.
    const conflictFixture = await inviteFixture("ConflitoFinal");
    const conflictContext = await browserContext();
    const conflictPage = await conflictContext.newPage();
    await login(conflictPage, superUser);
    await navigateConfirm(conflictPage, conflictFixture.mail.url);
    await confirm(conflictPage);
    await fillPassword(conflictPage, verifiedPassword);
    await submitPassword(conflictPage);
    await conflictPage.getByText("Senha atualizada com sucesso.").waitFor();
    assert.equal((await me(conflictContext)).email, conflictFixture.address);
    note(8, "convite aceito e concluído no navegador antes autenticado como administrador");
    checked(await publicClient().auth.signInWithPassword({ email: superUser.address, password: superUser.pwd }), "validar senha original");
    assert.ok((await publicClient().auth.signInWithPassword({ email: superUser.address, password: verifiedPassword })).error);
    const current = await profile(superUser.id);
    for (const key of ["id", "email", "full_name", "permissions", "role", "status"]) assert.deepEqual(current[key], previous[key]);
    note(9, "senha original autentica, senha do convidado falha e dados/permissões coincidem");

    await freshPage.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await freshPage.getByRole("menuitem", { name: "Alterar senha" }).click();
    await freshPage.getByRole("status").filter({ hasText: /receberá um link/ }).waitFor();
    const activeRecovery = await received(recipient, "recovery");
    assert.match(activeRecovery.subject, /Recuperação de senha/);
    await navigateConfirm(freshPage, activeRecovery.url);
    await confirm(freshPage);
    await snapshot(freshPage, "03-alteracao-senha");
    const changedPwd = password();
    await fillPassword(freshPage, changedPwd);
    await submitPassword(freshPage);
    await freshPage.getByText("Senha atualizada com sucesso.").waitFor();
    const activeProfile = await profile(created.id);
    assert.equal(activeProfile.status, "active");
    assert.deepEqual(activeProfile.permissions, savedPermissions);
    checked(await publicClient().auth.signInWithPassword({ email: recipient, password: changedPwd }), "login após recuperação");
    assert.ok((await publicClient().auth.signInWithPassword({ email: recipient, password: newPwd })).error);
    note(16, "recuperação de conta ativa via menu, com senha nova e permissões preservadas");

    await freshPage.goto(`${app}/admin/meu-perfil`);
    await freshPage.goto(`${app}/admin/meu-perfil?qa=logout`);
    await freshPage.getByRole("button", { name: "Abrir menu do perfil" }).click();
    await freshPage.getByRole("menuitem", { name: "Sair desta sessão" }).click();
    await freshPage.getByRole("button", { name: "Entrar" }).waitFor();
    assert.match(freshPage.url(), /\/admin\/login/);
    assert.equal((await fresh.request.get(`${app}/api/admin/me`)).status(), 401);
    assert.equal((await me(management)).email, superUser.address);
    note(3, "logout pelo menu, sessão HTTP encerrada e outro navegador permanece autenticado");
    await freshPage.goBack();
    await freshPage.waitForURL("**/admin/login*");
    assert.equal((await fresh.request.get(`${app}/admin/usuarios`, { maxRedirects: 0 })).status(), 307);
    note(4, "Voltar e URL protegida conduzem ao login");
    await freshPage.goto(`${app}/admin/login`);
    await freshPage.getByRole("button", { name: "Esqueci minha senha" }).click();
    await freshPage.getByRole("button", { name: "Enviar link de recuperação" }).waitFor();
    await snapshot(freshPage, "06-recuperacao-login");

    const block = await management.request.patch(`${app}/api/admin/users/${created.id}`, { data: { status: "inactive" } });
    assert.equal(block.status(), 200, (await block.json()).error);
    assert.equal((await clean.request.get(`${app}/api/admin/me`)).status(), 403);
    assert.ok((await publicClient().auth.signInWithPassword({ email: recipient, password: changedPwd })).error);
    assert.equal((await requestAction(management, created.id, "password_recovery")).status(), 409);
    note(20, "conta inativa tem sessão aberta, login e recuperação bloqueados");

    assert.equal(db(`begin;
      update public.treinamentos_admin_profiles set role = 'admin' where role = 'super_admin' and id <> '${superUser.id}';
      do $$ begin
        begin
          update public.treinamentos_admin_profiles set status = 'inactive' where id = '${superUser.id}';
          raise exception 'O trigger deveria recusar a desativação';
        exception when check_violation then null;
        end;
      end $$;
      select 'protected';
      rollback;`), "protected");
    note(21, "trigger impede desativar o último Super Administrador");
    const auditEdit = await admin.from(auditTable).update({ action: "user_updated" }).eq("id", activated.id);
    assert.equal(auditEdit.error?.code, "42501");
    const publicDb = publicClient();
    const publicRead = await publicDb.from(profileTable).select("id");
    assert.ok(publicRead.error || publicRead.data.length === 0);
    const limitedDb = publicClient();
    checked(await limitedDb.auth.signInWithPassword({ email: pendingReset.address, password: pendingPassword }), "sessão de permissões limitadas");
    const limitedProfiles = checked(await limitedDb.from(profileTable).select("id"), "consulta RLS de perfis");
    assert.deepEqual(limitedProfiles.map((row) => row.id), [pendingReset.id]);
    const limitedAudit = checked(await limitedDb.from(auditTable).select("id"), "consulta RLS de auditoria");
    assert.deepEqual(limitedAudit, []);
    assert.equal(db("select count(*) from pg_class where relname in ('treinamentos_admin_profiles', 'treinamentos_admin_audit_log') and relrowsecurity and relforcerowsecurity"), "2");
    note(22, "trigger de auditoria imutável, acesso anônimo bloqueado e RLS efetiva");
    const mobile = await browserContext({ width: 390, height: 844 });
    const mobilePage = await mobile.newPage();
    await login(mobilePage, superUser);
    await mobilePage.getByRole("button", { name: "Abrir menu do perfil" }).click();
    const mobileMenu = mobilePage.getByRole("menuitem", { name: "Sair desta sessão" });
    await mobileMenu.waitFor();
    const bounds = await mobileMenu.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
    await snapshot(mobilePage, "09-menu-mobile");
    note(25, "menu acessível dentro da largura de 390 px");

    await verifyPartialFailure(browserContext);
  } finally {
    await browser.close();
  }
}

async function verifyPartialFailure(browserContext) {
    const failed = await inviteFixture("FalhaParcial");
    const failureContext = await browserContext();
    const failurePage = await failureContext.newPage();
    await navigateConfirm(failurePage, failed.mail.url);
    await confirm(failurePage);
    db(`create function public.qa_force_activation_error() returns trigger language plpgsql as $$ begin if new.id = '${failed.id}' and new.status = 'active' then raise exception 'isolated activation error'; end if; return new; end $$;
        create trigger qa_force_activation_error before update on public.treinamentos_admin_profiles for each row execute function public.qa_force_activation_error()`);
    try {
      await fillPassword(failurePage, password());
      await submitPassword(failurePage);
      await failurePage.getByText(/perfil não pôde ser ativado/).waitFor();
      assert.equal((await profile(failed.id)).status, "invited");
      assert.equal((await failureContext.request.get(`${app}/api/admin/me`)).status(), 403);
    } finally {
      db("drop trigger qa_force_activation_error on public.treinamentos_admin_profiles; drop function public.qa_force_activation_error()");
    }
    await fillPassword(failurePage, password());
    await submitPassword(failurePage);
    await failurePage.getByText("Senha atualizada com sucesso.").waitFor();
    assert.equal((await profile(failed.id)).status, "active");
    note(27, "falha induzida com Auth/banco reais mantém acesso bloqueado; nova tentativa conclui ativação");
}

await runSuite().catch((error) => {
  // Playwright call logs can contain URLs supplied to navigation.
  console.error(String(error.stack ?? error).replace(/token_hash=[^\s"'&]+/gi, "token_hash=[oculto]"));
  process.exitCode = 1;
});
