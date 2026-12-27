import { redirect } from "next/navigation";
import { requireAdminPermission } from "@/lib/admin/server-auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

import ClientesHotmartClient from "./ClientesHotmartClient";

export const dynamic =
  "force-dynamic";

/* =========================================================
   TIPOS
========================================================= */

export type HotmartCliente = {
  id: string;

  buyer_ucode:
    | string
    | null;

  nome:
    | string
    | null;

  email: string;

  ultimo_produto_id:
    | string
    | null;

  ultimo_produto_nome:
    | string
    | null;

  ultima_transacao:
    | string
    | null;

  ultimo_status:
    | string
    | null;

  primeira_compra:
    | string
    | null;

  ultima_compra:
    | string
    | null;

  marketing_status: string;

  created_at: string;
};

export default async function AdminClientesPage() {
  const authorization = await requireAdminPermission("enrollments");
  if (!authorization.ok) redirect("/admin/meu-perfil?erro=sem-permissao");
  const supabase = await createServerSupabaseClient();

  const {
    data,
    error,
  } =
    await supabase
      .from(
        "treinamentos_hotmart_clientes",
      )
      .select(`
        id,
        buyer_ucode,
        nome,
        email,
        ultimo_produto_id,
        ultimo_produto_nome,
        ultima_transacao,
        ultimo_status,
        primeira_compra,
        ultima_compra,
        marketing_status,
        created_at
      `)
      .order(
        "ultima_compra",
        {
          ascending: false,
          nullsFirst: false,
        },
      );

  if (error) {
    throw new Error(
      `Erro carregando clientes Hotmart: ${error.message}`,
    );
  }

  const clientes =
    (data ??
      []) as HotmartCliente[];

  return (
    <ClientesHotmartClient
      clientes={clientes}
    />
  );
}
