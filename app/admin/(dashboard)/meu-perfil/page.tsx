"use client";

import { useEffect, useState } from "react";
import { Mail, ShieldCheck, UserCircle } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Profile = { full_name: string; email: string; role: string; status: string };

export default function MyAdminProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    fetch("/api/admin/me", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload) => setProfile(payload.profile ?? null));
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div><p className="text-sm font-medium text-emerald-700">Conta</p><h2 className="mt-1 text-2xl font-bold text-zinc-950">Meu perfil</h2></div>
      <Card className="border-zinc-200 shadow-sm">
        <CardHeader><CardTitle className="flex items-center gap-2"><UserCircle className="text-emerald-600" /> Dados administrativos</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-zinc-50 p-4"><p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Nome</p><p className="mt-2 font-medium text-zinc-900">{profile?.full_name ?? "Carregando…"}</p></div>
          <div className="rounded-xl bg-zinc-50 p-4"><p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-zinc-500"><Mail className="size-3" /> E-mail</p><p className="mt-2 font-medium text-zinc-900">{profile?.email ?? "Carregando…"}</p></div>
          <div className="rounded-xl bg-zinc-50 p-4"><p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-zinc-500"><ShieldCheck className="size-3" /> Perfil de acesso</p><p className="mt-2 font-medium text-zinc-900">{profile?.role ?? "Carregando…"}</p></div>
          <div className="rounded-xl bg-zinc-50 p-4"><p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Status</p><p className="mt-2 font-medium text-zinc-900">{profile?.status === "active" ? "Ativo" : profile?.status ?? "Carregando…"}</p></div>
        </CardContent>
      </Card>
    </div>
  );
}
