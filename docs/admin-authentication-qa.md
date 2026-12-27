# Homologação do fluxo administrativo

> A classificação abaixo registra a homologação anterior do fluxo de autenticação e SMTP. A revisão posterior de autorização por módulo e a classificação atual do candidato estão no [relatório de RLS](admin-content-rls-qa.md).

**Classificação final: APTO PARA PUBLICAÇÃO CONTROLADA. Homologação SMTP APROVADA.** A regressão do build corrigido completou os cenários críticos na origem `http://127.0.0.1:3097`. Convite e recuperação gerados pelo Auth isolado foram entregues pelo SMTP do Resend ao endereço autorizado. Nenhum cadastro de produção foi usado. A promoção ainda depende da autorização expressa, do smoke com schema representativo e das verificações da janela de publicação.

## Ambiente e reprodução

A instância descartável foi criada com Supabase CLI 3.8.0 e Docker Desktop, com um projeto `ab-auth-qa-*` e a migration administrativa versionada. O GoTrue e a Data API respondem em `127.0.0.1:54321` e o Mailpit em `127.0.0.1:54324`. O candidato foi compilado em uma cópia separada sem `.env.local`, com as chaves obtidas do comando local `supabase status --workdir <diretório> -o env`. As contas usam exclusivamente `example.test`. O SMTP público e as bases de produção ficam fora do ambiente.

Para criar uma instância equivalente, use `supabase init --workdir <diretório isolado>`. Copie a migration administrativa e os dois HTML para `supabase/migrations` e `supabase/templates` dessa instância. Configure `auth.site_url` como `http://127.0.0.1:3097`, permita `http://127.0.0.1:3097/admin/definir-senha` e associe os arquivos aos templates `auth.email.template.invite` e `auth.email.template.recovery`. Use os assuntos do [guia de autenticação](admin-authentication.md) e mantenha o Mailpit local. Inicie a instância com `supabase start --workdir <diretório isolado>`.

Para servir o novo build, encerre o servidor anterior com Ctrl+C e rode novamente `& "$env:TEMP\ab-auth-qa-1bb1bd38\iniciar-candidato.ps1"`. O script lê apenas as chaves locais em memória, exige o endereço de loopback esperado e inicia o build isolado na porta 3097. A compilação usa `NODE_OPTIONS=--use-system-ca` para baixar a fonte Geist com o armazenamento de confiança do Windows.

Com o candidato pronto, execute `node tests/admin-auth.integration.mjs` com as mesmas variáveis locais do Supabase, `QA_DB_CONTAINER` apontando para o Postgres de teste, `QA_PLAYWRIGHT` com a URL de arquivo do módulo Playwright, `QA_CHROME` com o caminho do Chrome e `QA_SCREENSHOTS` com o destino das imagens. O runner limita a navegação às origens locais. A suíte de SDK pode ser executada sem o Next.js com `node tests/admin-auth.supabase.mjs` e as variáveis locais do Supabase e do contêiner.

## Matriz de 27 cenários

| Nº | Cenário | Resultado | Tipo e evidência | Pendência |
| --- | --- | --- | --- | --- |
| 1 | Login do Super Administrador | Passou | Chromium autenticou pelo formulário e `/api/admin/me` reconheceu a conta fictícia. | — |
| 2 | Menu de perfil e Meu perfil | Passou | Menu aberto e navegação pelo item Meu perfil confirmada no Chromium. Capturas disponíveis. | — |
| 3 | Logout | Passou | Menu levou ao login. API retornou 401 e uma sessão independente continuou ativa. | — |
| 4 | Proteção após logout | Passou | Voltar a uma página protegida levou ao login. Acesso direto a Usuários retornou 307. | — |
| 5 | Criação de usuário | Passou | API retornou 201. Perfil pendente e `user_created` com o autor correto foram gravados no Postgres. | — |
| 6 | Recebimento de convite | Passou | Mailpit recebeu assunto e HTML esperados. Botão continha origem, rota, tipo e fragmento corretos. | Prova de entrega no SMTP e clientes reais na janela autorizada. |
| 7 | Aceitar convite sem sessão | Passou | POST de mesma origem aceito. Outra origem recebeu 400. Chromium armazenou o cookie `HttpOnly`, `Secure`, `SameSite=Lax`; o fragmento saiu da URL. | — |
| 8 | Aceitar convite com outra conta aberta | Passou | A sessão mudou para o destinatário após confirmação. `/api/admin/me` reconheceu o convidado após ativação. | — |
| 9 | Preservar a conta anteriormente autenticada | Passou | Senha original autenticou; senha do convidado foi recusada. UUID, nome, e-mail, função, status e permissões foram preservados. | — |
| 10 | Senha com caracteres especiais | Passou | Formulário e Auth real aceitaram a senha fictícia com caracteres especiais. | — |
| 11 | Senhas divergentes | Passou | Formulário recusou a divergência; teste do handler confirmou ausência de atualização. | — |
| 12 | Convite expirado | Passou | GoTrue recusou a fixture com emissão envelhecida em duas horas. Mensagem capturada. | — |
| 13 | Convite reutilizado | Passou | O segundo uso do mesmo link foi recusado e mostrou a mensagem esperada. | — |
| 14 | Reenvio para não confirmado | Passou | Repetição imediata retornou 429. Reenvio elegível entregou outro convite no Mailpit e preservou o UUID. | Prova de entrega SMTP na janela autorizada. |
| 15 | Recuperar confirmado com perfil pendente | Passou | Reenvio administrativo expediu recuperação e o formulário ativou o mesmo UUID. | — |
| 16 | Recuperação de conta ativa | Passou | Menu enviou link; senha nova autenticou, senha antiga foi recusada e as permissões permaneceram iguais. | — |
| 17 | Transição Convidado → Ativo | Passou | Perfil ativo e evento `user_activated` no Postgres. Cookie do fluxo removido após gravação. | — |
| 18 | Login com a senha nova | Passou | Novo contexto do Chromium entrou pelo formulário com a senha recém-definida. | — |
| 19 | Permissões por módulo | Passou no recorte | Perfil restrito recebeu 200 em Categorias, 307 em Usuários e 403 na API de Usuários. | Smoke ampliado no schema representativo, conforme cenário 26. |
| 20 | Bloquear conta inativa | Passou | Mudança de status bloqueou sessão aberta na API, novo login e recuperação. | — |
| 21 | Proteger último Super Administrador | Passou no banco | Trigger recusou a desativação com `23514` dentro de transação de teste revertida. | — |
| 22 | Preservar auditoria | Passou | Eventos de criação/ativação registrados. Trigger retornou `42501` para alteração; RLS e FORCE RLS efetivas. | — |
| 23 | Acesso administrativo sem autorização | Passou | Contexto anônimo recebeu 401 na API e 307 na página. Perfil restrito recebeu 403 na API de Usuários. | — |
| 24 | Múltiplas abas | Passou | Com cookies compartilhados, formulário aberto na sessão anterior foi recusado antes da gravação. | — |
| 25 | Responsividade do menu de perfil | Passou | Menu aberto e dentro da janela de 390 px. Captura disponível. | — |
| 26 | Regressão em páginas administrativas | Parcial | Build gerou as rotas. Usuários, Meu perfil e a autorização de Categorias passaram; o schema reduzido limita validação funcional do conteúdo. | Smoke dos módulos restantes em ambiente representativo antes da promoção. |
| 27 | Falha parcial de ativação | Passou | Falha induzida no Postgres manteve perfil pendente e API 403. Removida a falha, a nova tentativa ativou a conta. | — |

## Entrega real pelo Resend

O titular confirmou **SMTP 250**, status **Delivered** no Resend e recebimento direto na caixa de entrada do Gmail para o convite de homologação. ID do envio: `01a2b091-2728-7688-acc6-b1c903768536`. Também confirmou que o template foi renderizado corretamente, o convite foi aceito e o novo login funcionou após o logout. A entrega e a renderização são evidências relatadas pelo titular.

A consulta em modo somente leitura ao PostgreSQL isolado confirmou um único cadastro, com o mesmo UUID no Auth e no perfil: `6c7b73a2-d696-42af-a0c9-39024f0172c6`. O perfil **Validação Resend QA** (`fontes05@gmail.com`) está `active`, com e-mail confirmado, função `viewer` e permissões `{}`. A auditoria contém o evento `user_activated` nº **29**, com origem `invite` e o mesmo UUID como autor e alvo, registrado em **2026-12-26 04:19:09 UTC**.

O menu administrativo vazio e o redirecionamento de `/admin` para `/admin/meu-perfil?erro=sem-permissao` são esperados para essa conta de teste. O perfil ativo pode abrir Meu perfil, enquanto a lista vazia de permissões não concede acesso ao dashboard nem visibilidade a módulos administrativos.

### Recuperação de senha

O titular confirmou **Delivered** no Resend, recebimento na caixa de entrada do Gmail, remetente correto, renderização do template, funcionamento do botão **Redefinir senha** e acesso a **Meu perfil**. O Mailpit local registrou a mensagem **Recuperação de senha | Academia Brasileira de Suprimentos** às **04:24:48 UTC**. O identificador do envio de recuperação no Resend não foi informado.

A consulta somente leitura ao PostgreSQL isolado confirmou **1 registro no Auth e 1 perfil**, ambos com o UUID original `6c7b73a2-d696-42af-a0c9-39024f0172c6`. A função `viewer`, o status `active` e as permissões `{}` permaneceram iguais. A auditoria do Auth mostrou `user_recovery_requested` às **04:24:48 UTC**, `login` às **04:25:17 UTC**, `user_updated_password` e `user_modified` às **04:25:38 UTC**, e `logout` às **04:26:22 UTC**, em **2026-12-26**. O evento administrativo `user_activated` nº **29** permaneceu como o único para a conta. A recuperação de uma conta já ativa não reativa o perfil. O envio de homologação foi solicitado diretamente ao Auth isolado, cujo log registrou o pedido.

A invalidação foi confirmada pelo campo de recuperação limpo e por **zero tokens de recuperação pendentes** para o UUID em `auth.one_time_tokens`, em conjunto com os eventos de uso e atualização da senha. A consulta retornou somente um indicador e uma contagem; não houve leitura ou reenvio do conteúdo do token. [Auditoria do Supabase Auth](https://supabase.com/docs/guides/auth/audit-logs)

### Pendências para publicação

1. Obter autorização expressa e executar o smoke dos módulos restantes em ambiente com schema representativo.
2. Registrar o deploy anterior e os templates atuais, conferir as configurações de origem HTTPS e o backup e coordenar a pausa da emissão durante a promoção e a troca dos dois templates.
3. Fazer um smoke pós-publicação autorizado pelo caminho SMTP configurado em produção e reabrir a emissão após confirmar a entrega. A homologação usou o SMTP real a partir das mensagens produzidas pelo Auth isolado, por meio do Mailpit.

Siga a [sequência de publicação e rollback](admin-authentication.md#plano-de-publicação-controlada).

## Verificações técnicas

| Verificação | Resultado |
| --- | --- |
| TypeScript | `tsc --noEmit` passou. |
| Lint dos arquivos alterados | Passou. |
| Lint completo, referência → candidato | 19 erros e 17 avisos → 18 erros e 17 avisos. Os 18 erros restantes coincidem em arquivo e contagem com a referência `f725b78`. O erro preexistente de efeito no login foi removido na implementação anterior. |
| Classificação do lint | Os erros restantes são de `no-explicit-any` e `react-hooks/set-state-in-effect` em módulos preexistentes. O erro de autenticação de efeito no login está corrigido. Os resultados do lint não evidenciam falhas de segurança específicas. Os erros preexistentes bloqueiam pipelines que exigem lint sem erros. O build executado passou. |
| Build de produção | Passou. O schema reduzido não contém tabelas de cursos, banners, categorias e depoimentos usadas para pré-renderizar páginas públicas. Validação de conteúdo requer fixtures dessas tabelas. |
| Testes unitários de handler | 9/9 com adaptadores, incluindo origem pública, identidade, expiração, divergência e falha parcial. |
| Integração Auth, e-mail e banco | Suíte real de SDK concluiu 12 verificações com GoTrue, Mailpit, PostgREST e PostgreSQL. |
| HTTP | Regressão concluída em `127.0.0.1:3097`. Origem pública aceita, origem distinta recusada e segregação de acesso, cookies e perfis verificada. |
| Navegador | Chromium executou a regressão até o último cenário no build corrigido. Capturadas as oito telas solicitadas e o menu em 390 px. |
| `git diff --check` | Passou. |

## Revisão de segurança

- O servidor verifica o token no Auth, compara a identidade do JWT à resposta de verificação, assina um contexto com prazo e exige, na gravação, o mesmo usuário e ID de sessão. O navegador recebe somente o identificador de sessão para distinguir formulários abertos anteriormente.
- O token inicial está no fragmento e é removido após a confirmação. Os logs e as capturas de teste não incluem credenciais nem tokens. O token é consumido pelo GoTrue no POST de confirmação.
- A leitura das rotas usa claims verificadas e status do perfil. A conclusão da senha também pede `getUser` ao Auth. A regressão confirmou o isolamento entre contas através dos cookies e do proxy do Next.js, além da verificação anterior no SDK real.
- A migration existente foi aplicada como está no banco isolado. A verificação confirmou RLS, FORCE RLS, proteção do último Super Administrador e imutabilidade da auditoria. O teste do bloqueio de leitura foi executado com sessões e funções reais do banco.
