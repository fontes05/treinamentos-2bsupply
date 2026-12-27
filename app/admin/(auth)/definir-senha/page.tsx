"use client";

import { useEffect, useState } from "react";
import { KeyRound, LoaderCircle, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function DefinePasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [visible, setVisible] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/admin/auth-flow", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Abra um link válido enviado por e-mail.");
        setEmail(payload.email);
        setSessionId(payload.sessionId);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Não foi possível validar o link."))
      .finally(() => setChecking(false));
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (password.length < 10) return setError("A senha deve possuir ao menos 10 caracteres.");
    if (password !== confirmation) return setError("As senhas não coincidem.");
    setLoading(true);
    try {
      const response = await fetch("/api/admin/complete-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, confirmation, sessionId }),
      });
      const payload = await response.json();
      if (!response.ok) return setError(payload.error ?? "Não foi possível salvar a senha.");
      setPassword("");
      setConfirmation("");
      setSaved(true);
    } catch {
      setError("Não foi possível confirmar a alteração. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f7f8] p-5">
      <Card className="w-full max-w-md border-zinc-200 shadow-lg">
        <CardHeader><div className={`mb-2 flex size-11 items-center justify-center rounded-xl ${error && !email ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>{checking ? <LoaderCircle className="animate-spin" /> : error && !email ? <ShieldAlert /> : <KeyRound />}</div><CardTitle>Defina sua senha</CardTitle><p className="text-sm text-zinc-500">{email ? `A senha será alterada somente para ${email}.` : "Validando o destinatário do link…"}</p></CardHeader>
        <CardContent>
          {checking && <p role="status" className="text-sm text-zinc-500">Validando o acesso…</p>}
          {saved && <>
            <p role="status" className="text-sm text-emerald-700">Senha atualizada com sucesso.</p>
            <a href="/admin/meu-perfil" className="mt-4 inline-block text-sm text-emerald-700 hover:underline">Acessar o painel</a>
          </>}
          {!checking && !saved && email && (
            <form onSubmit={submit} className="space-y-4">
              <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
              <div className="space-y-2">
                <Label htmlFor="password">Nova senha</Label>
                <Input id="password" name="new-password" type={visible ? "text" : "password"} minLength={10} maxLength={128} autoComplete="new-password" aria-describedby="password-requirements" value={password} onChange={(event) => setPassword(event.target.value)} required />
                <p id="password-requirements" className="text-xs text-zinc-500">Use de 10 a 128 caracteres. Caracteres especiais são aceitos.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmation">Confirmar senha</Label>
                <Input id="confirmation" name="confirmation" type={visible ? "text" : "password"} minLength={10} maxLength={128} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
              </div>
              <button type="button" onClick={() => setVisible(!visible)} className="text-sm text-emerald-700 hover:underline">{visible ? "Ocultar senhas" : "Mostrar senhas"}</button>
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <Button type="submit" disabled={loading} className="w-full bg-[#009b69] text-white hover:bg-[#00875a]">{loading ? "Salvando…" : "Salvar senha"}</Button>
            </form>
          )}
          {!checking && !email && <>
            <p role="alert" className="text-sm text-red-700">{error}</p>
            <a href="/admin/login" className="mt-5 inline-block text-sm font-medium text-emerald-700 hover:underline">Voltar para o login</a>
          </>}
        </CardContent>
      </Card>
    </main>
  );
}
