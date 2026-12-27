"use client";

import { useState } from "react";
import { MailCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function ConfirmEmailActionPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const flow = params.get("type");
    const tokenHash = params.get("token_hash");
    if (!tokenHash || (flow !== "invite" && flow !== "recovery")) {
      setError("Este link não está mais disponível. Solicite um novo link de acesso.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/auth-flow/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flow, tokenHash }),
      });
      const payload = await response.json();
      window.history.replaceState(null, "", window.location.pathname);
      if (!response.ok) {
        setError(payload.error ?? "Este link não está mais disponível. Solicite um novo link.");
        return;
      }
      window.location.replace("/admin/definir-senha");
    } catch {
      setError("Não foi possível confirmar o acesso. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f7f8] p-5">
      <Card className="w-full max-w-md border-zinc-200 shadow-lg">
        <CardHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700"><MailCheck /></div>
          <CardTitle>Confirme a ação</CardTitle>
          <p className="text-sm text-zinc-500">Ao continuar, a conta deste link substituirá qualquer sessão administrativa aberta neste navegador.</p>
        </CardHeader>
        <CardContent>
          <Button onClick={confirm} disabled={busy} className="w-full bg-[#009b69] text-white hover:bg-[#00875a]">{busy ? "Validando…" : "Confirmar acesso"}</Button>
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
          <a href="/admin/login" className="mt-4 inline-block text-sm text-emerald-700 hover:underline">Voltar para o login</a>
        </CardContent>
      </Card>
    </main>
  );
}
