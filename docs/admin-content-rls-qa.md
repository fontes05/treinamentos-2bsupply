# Autorização de escrita por módulo

Este relatório conserva a evidência da primeira migration. Consulte a [homologação consolidada](admin-module-authorization-qa.md) para as correções complementares e a classificação atual.

**Classificação do candidato à produção: NÃO APTO PARA PRODUÇÃO.** Categorias e Depoimentos passaram na validação isolada. As permissões por módulo no restante do painel ainda têm dependências legadas confirmadas no catálogo de produção, fora do escopo desta migration.

## Achado e correção

Em produção, as duas tabelas concediam INSERT, UPDATE e DELETE ao papel `authenticated`. As seis políticas específicas de escrita usavam predicados incondicionais, sem política restritiva. A constatação foi feita com consultas ao catálogo em transações somente leitura.

A [migration](../supabase/migrations/20261226044018_restrict_category_testimonial_writes.sql) remove as seis políticas e exige a permissão de visualização do módulo e a ação específica (`create`, `edit` ou `delete`) por meio de `private.has_admin_permission`. O helper existente exige o perfil ativo associado a `auth.uid()`. Políticas restritivas impedem que outra política permissiva conceda essas operações sem a checagem. As políticas de SELECT permanecem intactas.

| Tabela | Módulo | Leitura pública preservada |
| --- | --- | --- |
| `public.treinamentos_categorias` | `categories` | Categorias ativas |
| `public.treinamentos_depoimentos` | `testimonials` | Depoimentos |

O Super Administrador é autorizado pelas permissões cadastradas. O código das duas páginas usa o cliente Supabase da sessão, sem `service_role`. A busca no repositório não encontrou endpoint privilegiado com escrita nessas tabelas. A inspeção do catálogo não encontrou função `SECURITY DEFINER` nos schemas `public` e `private` que referencie diretamente as tabelas. Isso não elimina o poder inerente do `service_role`, nem constitui análise de dependências indiretas. [Políticas RLS no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Validação no Docker isolado

A [fixture das duas tabelas](../tests/admin-content-rls.fixture.sql) foi construída com tipos e SELECTs conferidos no catálogo, sem cópia de dados reais. A [suíte de integração](../tests/admin-content-rls.integration.mjs) usou GoTrue/PostgREST reais e conferiu as linhas pelo cliente de fixture após cada requisição. A verificação detecta mudança indevida mesmo quando UPDATE ou DELETE retorna sem erro e com zero linhas afetadas.

| Perfil | Categorias | Depoimentos |
| --- | --- | --- |
| Super Administrador ativo com permissões completas | INSERT, UPDATE e DELETE permitidos | INSERT, UPDATE e DELETE permitidos |
| Administrador com permissões diferentes por módulo | INSERT e DELETE permitidos, UPDATE bloqueado | UPDATE permitido, INSERT e DELETE bloqueados |
| Administrador sem permissão no módulo | Escritas bloqueadas | Escritas bloqueadas |
| Visualizador | Escritas bloqueadas | Escritas bloqueadas |
| Inativo com permissões preenchidas | Escritas bloqueadas | Escritas bloqueadas |
| Convidado com permissões preenchidas | Escritas bloqueadas | Escritas bloqueadas |
| Visitante | Escritas bloqueadas | Escritas bloqueadas |

A leitura anônima retornou a categoria ativa e o depoimento fictício e omitiu a categoria inativa. O [rollback SQL](../supabase/rollback/20261226044018_restrict_category_testimonial_writes.sql) foi executado apenas no ambiente isolado e a migration foi reaplicada em seguida. O rollback restaura a exposição anterior nas duas tabelas e deve ser considerado somente com uma proteção substituta ou as escritas contidas. Lint dos testes adicionados e `git diff --check` passaram.

## Smoke pendente, executado no recorte representativo

O [schema de smoke](../tests/admin-public-smoke.fixture.sql) usa colunas e tipos obtidos da descrição de schema da Data API, com somente dados fictícios e políticas locais de leitura. A [suíte HTTP](../tests/admin-content-smoke.integration.mjs) verificou as rotas de Dashboard, Categorias, Depoimentos, Treinamentos, Banners e Redirecionamentos e leituras dos respectivos dados de teste, incluindo rascunho administrativo. Home, lista de cursos e detalhe público exibiram o curso publicado sem expor o rascunho. O redirecionamento retornou 302. O teste de HTTP verificou o HTML inicial e a Data API; não cobriu interações de edição dos demais módulos, integrações externas ou réplicas das políticas legadas desses módulos.

## Achados fora de escopo

O catálogo mostrou `treinamentos_is_admin()` como condição de escrita em Banners, Cursos, Aulas extras, Benefícios, Certificados, Curso–professores, Custos, Módulos, Professores, Receitas, Redirecionamentos e Vídeos. A função consulta a tabela legada `treinamentos_admins` e seu campo `ativo`; ela não consulta permissões por ação nem o estado em `treinamentos_admin_profiles`. Assim, as regras de escrita desses módulos não garantem as permissões apresentadas pelo sistema atual. Newsletter também tem política de escrita com predicado verdadeiro, que deve ser avaliada como fluxo público separado. Nenhuma política desses módulos foi alterada.

## Sequência para publicar, após nova autorização

1. Corrigir os guardas legados dos módulos restantes em alterações separadas e validar permissões por ação no isolado.
2. Revalidar o smoke com as políticas finais, preservar os backups de templates, último deploy Ready e configurações SMTP, e negociar a janela curta de emissão.
3. Com a emissão pausada e o backup do banco conferido, aplicar a migration de RLS antes de promover o aplicativo. Verificar permissões efetivas com contas de teste autorizadas.
4. Confirmar a rota de convite e aplicar os templates na ordem do [plano original](admin-authentication.md#plano-de-publicação-controlada). Reabrir a emissão só após o aceite dos testes de produção.
