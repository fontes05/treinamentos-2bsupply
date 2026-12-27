begin;

revoke select (id, titulo, slug, descricao, status, seo_titulo, seo_descricao, seo_palavra_chave)
  on public.treinamentos_cursos from service_role;
revoke update (seo_titulo, seo_descricao, seo_palavra_chave)
  on public.treinamentos_cursos from service_role;
revoke select (id, buyer_ucode, nome, email, ultimo_produto_id, ultimo_produto_nome,
    ultima_transacao, ultimo_status, primeira_compra, ultima_compra, marketing_status, created_at)
  on public.treinamentos_hotmart_clientes from authenticated;

commit;