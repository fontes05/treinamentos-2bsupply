"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

export default function DefinePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (password.length < 10) return setError("A senha deve possuir ao menos 10 caracteres.");
    if (password !== confirmation) return setError("As senhas não coincidem.");
    setLoading(true);
    const { error: updateError } = await createClient().auth.updateUser({ password });
    if (updateError) {
      setLoading(false);
      return setError(updateError.message);
    }
    const activation = await fetch("/api/admin/activate-invite", { method: "POST" });
    const activationPayload = await activation.json();
    setLoading(false);
    if (!activation.ok) return setError(activationPayload.error ?? "Não foi possível ativar a conta.");
    router.replace("/admin");
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f7f8] p-5">
      <Card className="w-full max-w-md border-zinc-200 shadow-lg">
        <CardHeader><div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700"><KeyRound /></div><CardTitle>Defina sua senha</CardTitle><p className="text-sm text-zinc-500">Use uma senha exclusiva para acessar o painel administrativo.</p></CardHeader>
        <CardContent><form onSubmit={submit} className="space-y-4"><div className="space-y-2"><Label htmlFor="password">Nova senha</Label><Input id="password" type="password" minLength={10} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></div><div className="space-y-2"><Label htmlFor="confirmation">Confirmar senha</Label><Input id="confirmation" type="password" minLength={10} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required /></div>{error && <p role="alert" className="text-sm text-red-600">{error}</p>}<Button type="submit" disabled={loading} className="w-full bg-[#009b69] text-white hover:bg-[#00875a]">{loading ? "Salvando…" : "Salvar senha"}</Button></form></CardContent>
      </Card>
    </main>
  );
}
