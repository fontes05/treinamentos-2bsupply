"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  MailPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserRoundX,
  UsersRound,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ADMIN_MODULES,
  ROLE_LABELS,
  emptyPermissions,
  hasPermission,
  permissionsForRole,
  type AccessRole,
  type PermissionAction,
  type PermissionMap,
} from "@/lib/admin/permissions";

type UserStatus = "active" | "inactive" | "invited";
type AdminUser = {
  id: string;
  full_name: string;
  email: string;
  role: AccessRole;
  status: UserStatus;
  permissions: PermissionMap;
  created_at: string;
  last_sign_in_at: string | null;
  invited_at: string | null;
};

type EditorState = {
  id?: string;
  fullName: string;
  email: string;
  role: AccessRole;
  status: UserStatus;
  permissions: PermissionMap;
};

const emptyEditor = (): EditorState => ({
  fullName: "",
  email: "",
  role: "viewer",
  status: "invited",
  permissions: permissionsForRole("viewer"),
});

const statusLabel: Record<UserStatus, string> = {
  active: "Ativo",
  inactive: "Inativo",
  invited: "Convidado",
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function PermissionEditor({ value, onChange, disabled }: { value: PermissionMap; onChange: (value: PermissionMap) => void; disabled?: boolean }) {
  const actions: { key: PermissionAction; label: string }[] = [
    { key: "view", label: "Visualizar" },
    { key: "create", label: "Criar" },
    { key: "edit", label: "Editar" },
    { key: "delete", label: "Excluir" },
  ];

  const setPermission = (moduleKey: keyof PermissionMap, action: PermissionAction, checked: boolean) => {
    const next = structuredClone(value);
    next[moduleKey][action] = checked;
    if (action === "view" && !checked) {
      next[moduleKey] = { view: false, create: false, edit: false, delete: false };
    } else if (action !== "view" && checked) {
      next[moduleKey].view = true;
    }
    onChange(next);
  };

  const toggleAll = (checked: boolean) => {
    const next = emptyPermissions();
    for (const { key } of ADMIN_MODULES) {
      next[key] = { view: checked, create: checked, edit: checked, delete: checked };
    }
    onChange(next);
  };

  const allSelected = ADMIN_MODULES.every(({ key }) => Object.values(value[key]).every(Boolean));

  return (
    <fieldset disabled={disabled} className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <legend className="text-sm font-semibold text-zinc-900">Permissões por módulo</legend>
          <p className="mt-1 text-xs text-zinc-500">Criar, editar e excluir ativam automaticamente a visualização.</p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-zinc-600">
          <input type="checkbox" checked={allSelected} onChange={(event) => toggleAll(event.target.checked)} className="size-4 accent-emerald-600" />
          Selecionar tudo
        </label>
      </div>
      <div className="max-h-[310px] overflow-auto rounded-xl border border-zinc-200">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="sticky top-0 bg-zinc-50 text-xs text-zinc-500">
            <tr><th className="px-3 py-2 text-left">Módulo</th>{actions.map(({ key, label }) => <th key={key} className="px-2 py-2 text-center font-medium">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {ADMIN_MODULES.map((module) => (
              <tr key={module.key} className="hover:bg-zinc-50/70">
                <td className="px-3 py-2 font-medium text-zinc-700">{module.label}</td>
                {actions.map(({ key }) => (
                  <td key={key} className="px-2 py-2 text-center">
                    <input aria-label={`${module.label}: ${key}`} type="checkbox" checked={value[module.key][key]} onChange={(event) => setPermission(module.key, key, event.target.checked)} className="size-4 accent-emerald-600" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </fieldset>
  );
}

export function UserManagement() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [actorPermissions, setActorPermissions] = useState<PermissionMap | null>(null);
  const [indicators, setIndicators] = useState({ total: 0, active: 0, inactive: 0, invited: 0 });
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const requestPending = useRef(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [confirmUser, setConfirmUser] = useState<AdminUser | null>(null);

  const query = useMemo(() => new URLSearchParams({
    page: String(pagination.page),
    pageSize: "10",
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(roleFilter ? { role: roleFilter } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
  }), [pagination.page, search, roleFilter, statusFilter]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersResponse, meResponse] = await Promise.all([
        fetch(`/api/admin/users?${query}`, { cache: "no-store" }),
        actorPermissions ? Promise.resolve(null) : fetch("/api/admin/me", { cache: "no-store" }),
      ]);
      const payload = await usersResponse.json();
      if (!usersResponse.ok) throw new Error(payload.error ?? "Não foi possível carregar os usuários.");
      setUsers(payload.users);
      setIndicators(payload.indicators);
      setPagination((current) => ({ ...current, ...payload.pagination }));
      if (meResponse) {
        const me = await meResponse.json();
        if (meResponse.ok) setActorPermissions(me.profile.permissions);
      }
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Erro ao carregar usuários." });
    } finally {
      setLoading(false);
    }
  }, [query, actorPermissions]);

  useEffect(() => {
    const timer = window.setTimeout(load, search ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [load, search]);

  const request = async (url: string, options: RequestInit) => {
    if (requestPending.current) return false;
    requestPending.current = true;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...options.headers } });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Não foi possível concluir a operação.");
      setNotice({ type: "success", text: payload.message });
      await load();
      return true;
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Erro inesperado." });
      return false;
    } finally {
      requestPending.current = false;
      setSaving(false);
    }
  };

  const saveEditor = async () => {
    if (!editor) return;
    const editing = Boolean(editor.id);
    const ok = await request(editing ? `/api/admin/users/${editor.id}` : "/api/admin/users", {
      method: editing ? "PATCH" : "POST",
      body: JSON.stringify(editor),
    });
    if (ok) setEditor(null);
  };

  const changeStatus = async () => {
    if (!confirmUser) return;
    const ok = await request(`/api/admin/users/${confirmUser.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: confirmUser.status === "inactive" ? "active" : "inactive" }),
    });
    if (ok) setConfirmUser(null);
  };

  const canCreate = hasPermission(actorPermissions, "users", "create");
  const canEdit = hasPermission(actorPermissions, "users", "edit");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium text-emerald-700">Administração</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-zinc-950">Usuários</h2>
          <p className="mt-2 max-w-2xl text-sm text-zinc-500">Gerencie usuários, perfis e permissões de acesso ao painel administrativo.</p>
        </div>
        {canCreate && <Button onClick={() => setEditor(emptyEditor())} className="bg-[#009b69] text-white hover:bg-[#00875a]"><Plus className="size-4" /> Novo usuário</Button>}
      </div>

      {notice && (
        <div role={notice.type === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${notice.type === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
          {notice.type === "error" ? <AlertCircle className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" />}{notice.text}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total de usuários", value: indicators.total, icon: UsersRound, color: "bg-blue-50 text-blue-700" },
          { label: "Usuários ativos", value: indicators.active, icon: UserCheck, color: "bg-emerald-50 text-emerald-700" },
          { label: "Usuários inativos", value: indicators.inactive, icon: UserRoundX, color: "bg-amber-50 text-amber-700" },
          { label: "Convites pendentes", value: indicators.invited, icon: MailPlus, color: "bg-violet-50 text-violet-700" },
        ].map(({ label, value, icon: Icon, color }) => (
          <Card key={label} className="border-zinc-200 shadow-sm"><CardContent className="flex items-center justify-between p-5"><div><p className="text-sm text-zinc-500">{label}</p><p className="mt-2 text-3xl font-bold text-zinc-950">{loading ? "—" : value}</p></div><div className={`rounded-xl p-3 ${color}`}><Icon className="size-5" /></div></CardContent></Card>
        ))}
      </div>

      <Card className="border-zinc-200 shadow-sm">
        <CardHeader className="gap-4 border-b border-zinc-100 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div><CardTitle className="text-base">Contas administrativas</CardTitle><p className="mt-1 text-sm text-zinc-500">{pagination.total} usuário(s) encontrado(s)</p></div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" /><Input aria-label="Buscar por nome ou e-mail" value={search} onChange={(event) => { setSearch(event.target.value); setPagination((current) => ({ ...current, page: 1 })); }} placeholder="Buscar nome ou e-mail" className="w-full pl-9 sm:w-64" /></div>
            <select aria-label="Filtrar por perfil" value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value); setPagination((current) => ({ ...current, page: 1 })); }} className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-700"><option value="">Todos os perfis</option>{Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            <select aria-label="Filtrar por status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPagination((current) => ({ ...current, page: 1 })); }} className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-700"><option value="">Todos os status</option><option value="active">Ativo</option><option value="inactive">Inativo</option><option value="invited">Convidado</option></select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow className="bg-zinc-50/80"><TableHead className="pl-5">Nome</TableHead><TableHead>E-mail</TableHead><TableHead>Perfil</TableHead><TableHead>Status</TableHead><TableHead>Cadastro</TableHead><TableHead>Último acesso</TableHead><TableHead className="pr-5 text-right">Ações</TableHead></TableRow></TableHeader>
            <TableBody>
              {loading ? Array.from({ length: 5 }).map((_, index) => <TableRow key={index}>{Array.from({ length: 7 }).map((__, cell) => <TableCell key={cell}><div className="h-4 animate-pulse rounded bg-zinc-100" /></TableCell>)}</TableRow>) : users.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="h-40 text-center"><UsersRound className="mx-auto size-8 text-zinc-300" /><p className="mt-3 font-medium text-zinc-700">Nenhum usuário encontrado</p><p className="mt-1 text-sm text-zinc-500">Ajuste a busca ou os filtros.</p></TableCell></TableRow>
              ) : users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="pl-5 font-medium text-zinc-900">{user.full_name}</TableCell><TableCell className="text-zinc-600">{user.email}</TableCell><TableCell><Badge variant="outline">{ROLE_LABELS[user.role]}</Badge></TableCell><TableCell><Badge className={user.status === "active" ? "bg-emerald-100 text-emerald-700" : user.status === "inactive" ? "bg-zinc-100 text-zinc-600" : "bg-amber-100 text-amber-700"}>{statusLabel[user.status]}</Badge></TableCell><TableCell className="text-zinc-500">{formatDate(user.created_at)}</TableCell><TableCell className="text-zinc-500">{formatDate(user.last_sign_in_at)}</TableCell>
                  <TableCell className="pr-5"><div className="flex justify-end gap-1">
                    {canEdit && <><Button size="icon-sm" variant="ghost" title="Editar usuário" onClick={() => setEditor({ id: user.id, fullName: user.full_name, email: user.email, role: user.role, status: user.status, permissions: user.permissions })}><Pencil /></Button><Button size="icon-sm" variant="ghost" title="Enviar recuperação de senha" onClick={() => request(`/api/admin/users/${user.id}/actions`, { method: "POST", body: JSON.stringify({ action: "password_recovery" }) })}><KeyRound /></Button>{user.status === "invited" && <Button size="icon-sm" variant="ghost" title="Reenviar convite" onClick={() => request(`/api/admin/users/${user.id}/actions`, { method: "POST", body: JSON.stringify({ action: "resend_invite" }) })}><MailPlus /></Button>}<Button size="icon-sm" variant="ghost" title={user.status === "inactive" ? "Ativar usuário" : "Desativar usuário"} onClick={() => setConfirmUser(user)}>{user.status === "inactive" ? <UserCheck /> : <UserRoundX />}</Button></>}
                    {!canEdit && <MoreHorizontal className="size-4 text-zinc-300" />}
                  </div></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t border-zinc-100 px-5 py-4 text-sm text-zinc-500"><span>Página {pagination.page} de {pagination.pages}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={pagination.page <= 1 || loading} onClick={() => setPagination((current) => ({ ...current, page: current.page - 1 }))}><ChevronLeft /> Anterior</Button><Button size="sm" variant="outline" disabled={pagination.page >= pagination.pages || loading} onClick={() => setPagination((current) => ({ ...current, page: current.page + 1 }))}>Próxima <ChevronRight /></Button></div></div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(editor)} onOpenChange={(open) => !open && setEditor(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-emerald-600" />{editor?.id ? "Editar usuário" : "Novo usuário"}</DialogTitle><DialogDescription>{editor?.id ? "Atualize o perfil, status e as permissões da conta." : "O usuário receberá um convite seguro para definir a própria senha."}</DialogDescription></DialogHeader>
          {editor && <div className="space-y-5 py-2"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="user-name">Nome completo</Label><Input id="user-name" value={editor.fullName} onChange={(event) => setEditor({ ...editor, fullName: event.target.value })} required /></div><div className="space-y-2"><Label htmlFor="user-email">E-mail</Label><Input id="user-email" type="email" value={editor.email} onChange={(event) => setEditor({ ...editor, email: event.target.value })} disabled={Boolean(editor.id)} required /></div><div className="space-y-2"><Label htmlFor="user-role">Perfil de acesso</Label><select id="user-role" value={editor.role} onChange={(event) => { const role = event.target.value as AccessRole; setEditor({ ...editor, role, permissions: permissionsForRole(role) }); }} className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm">{Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>{editor.id && <div className="space-y-2"><Label htmlFor="user-status">Status</Label><select id="user-status" value={editor.status} onChange={(event) => setEditor({ ...editor, status: event.target.value as UserStatus })} className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"><option value="active">Ativo</option><option value="inactive">Inativo</option><option value="invited">Convidado</option></select></div>}</div><PermissionEditor value={editor.permissions} onChange={(permissions) => setEditor({ ...editor, permissions })} disabled={editor.role === "super_admin"} /></div>}
          <DialogFooter><Button variant="outline" onClick={() => setEditor(null)} disabled={saving}>Cancelar</Button><Button className="bg-[#009b69] text-white hover:bg-[#00875a]" onClick={saveEditor} disabled={saving || !editor?.fullName || !editor?.email}>{saving ? "Salvando…" : editor?.id ? "Salvar alterações" : "Criar usuário"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(confirmUser)} onOpenChange={(open) => !open && setConfirmUser(null)}>
        <DialogContent><DialogHeader><DialogTitle>{confirmUser?.status === "inactive" ? "Reativar usuário?" : "Desativar usuário?"}</DialogTitle><DialogDescription>{confirmUser?.status === "inactive" ? `${confirmUser?.full_name} voltará a acessar os módulos autorizados.` : `${confirmUser?.full_name} perderá o acesso ao painel administrativo, inclusive em sessões já abertas.`}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setConfirmUser(null)} disabled={saving}>Cancelar</Button><Button variant={confirmUser?.status === "inactive" ? "default" : "destructive"} onClick={changeStatus} disabled={saving}>{saving ? "Processando…" : confirmUser?.status === "inactive" ? "Reativar" : "Desativar"}</Button></DialogFooter></DialogContent>
      </Dialog>
    </div>
  );
}
