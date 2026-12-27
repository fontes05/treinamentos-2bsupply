# Compatibilidade dos privilégios de produção

**Privilégios homologados.** SEO, Clientes e Auditoria passaram no ambiente isolado com as ACLs correspondentes às de produção.

| Área | Operações e privilégio efetivo |
| --- | --- |
| Usuários | O papel de servidor tem leitura e escrita de perfis e INSERT de auditoria. A migration de Auditoria acrescenta SELECT em id, target_id, action, created_at e changes para reativação e reenvio, preservando RLS e o trigger de imutabilidade. |
| Cursos e certificações | O cliente de sessão pode ler os campos e listas da edição. A RPC transacional executa a escrita autorizada e limita seus efeitos ao curso e registros relacionados. Leitura pública permanece sujeita a publicação e atividade. |
| Categorias, banners e depoimentos | Os privilégios de CRUD da sessão existem. As migrations anteriores os restringem por perfil e ação; mantêm a leitura pública prevista. |
| Clientes Hotmart | A sessão necessita SELECT nas 12 colunas efetivamente consultadas. A migration corretiva acrescenta esse grant com a RLS restritiva de Inscrições como pré-requisito. Não concede acesso anônimo nem escrita. |
| SEO | A nova migration acrescenta SELECT na projeção de oito colunas e UPDATE somente nos três campos SEO para o papel de servidor. A API valida sessão, perfil ativo e permissão antes da consulta. PATCH valida também a origem. |
| Relatórios e dashboard | O papel de sessão tem SELECT em analytics. Os RPCs usam a RLS e a função central de permissão; as migrations mantêm o envio público esperado de eventos. |
| Configurações e Conteúdo | As chaves aparecem no modelo de permissões, sem CRUD administrativo independente localizado para esse candidato. |
| Inscrições e integrações | O formulário público usa INSERT em newsletter. O cliente de sessão usa SELECT no painel de inscrições. Hotmart e MeetAlfred mantêm a escrita de integração no papel de servidor; DAS usa a sessão e as políticas de Rentabilidade. |
| Storage | Os papéis possuem os privilégios de tabela subjacentes. As políticas limitam caminhos, operações e os papéis; a rota revalida o vínculo público ou a permissão administrativa antes de baixar o objeto privado. |

O teste direcionado usou o Next.js local e o PostgREST real. Confirmou leitura e alteração de SEO autorizadas, negativas HTTP para visitante e usuário sem ação, preservação de campos fora do escopo, leitura Hotmart autorizada, zero registros visíveis para usuário sem acesso ou inativo, e recusa anônima direta. A [migration corretiva](../supabase/migrations/20261227014540_admin_seo_hotmart_column_grants.sql) exige a política restritiva de Clientes e precede a publicação do app. O [rollback](../supabase/rollback/20261227014540_admin_seo_hotmart_column_grants.sql) foi validado no isolado.

A [migration de Auditoria](../supabase/migrations/20261227014901_admin_audit_read_columns.sql) e seu [rollback](../supabase/rollback/20261227014901_admin_audit_read_columns.sql) passaram no Docker isolado. O teste HTTP confirmou reativação, reenvio, recuperação de conta confirmada, bloqueio de usuário sem permissão, limitação de reenvios e preservação da auditoria. Os destinatários fictícios receberam os tipos de mensagem esperados no Mailpit. A checagem SQL transacional comprovou a proteção contra desativação e exclusão do último Super Administrador.