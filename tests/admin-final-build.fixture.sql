-- Local-only. Add the projection that Clientes reads through the session client.
begin;
alter table public.treinamentos_hotmart_clientes
  add column if not exists buyer_ucode text,
  add column if not exists email text,
  add column if not exists ultimo_produto_id text,
  add column if not exists ultimo_produto_nome text,
  add column if not exists ultima_transacao text,
  add column if not exists ultimo_status text,
  add column if not exists primeira_compra timestamptz,
  add column if not exists ultima_compra timestamptz,
  add column if not exists marketing_status text default 'pendente',
  add column if not exists created_at timestamptz default now();
notify pgrst, 'reload schema';
commit;