# Autenticação administrativa

## Fluxo implementado

Convites e recuperações apontam para `/admin/auth/confirm`, com `token_hash` e tipo no fragmento. O GET da página não consome o link. O botão envia o token por POST e o servidor chama `verifyOtp`, substitui a sessão neste navegador e grava um cookie `HttpOnly` assinado, vinculado ao usuário e à sessão por 15 minutos. A API recusa um formulário aberto antes de uma troca de sessão em outra aba.

`/admin/definir-senha` não chama mais `updateUser` no navegador. A API compara, antes da alteração, três identidades: sessão validada pelo Supabase, usuário do comprovante assinado e perfil administrativo. O perfil `invited` só muda para `active` depois que a senha foi gravada.

## Templates de e-mail

No Supabase, abra **Authentication → Email Templates** e copie o assunto e o HTML completos:

| Template | Assunto | HTML |
| --- | --- | --- |
| Invite user | Seu convite para a Academia Brasileira de Suprimentos | [invite.html](../supabase/templates/invite.html) |
| Reset password | Recuperação de senha \| Academia Brasileira de Suprimentos | [recovery.html](../supabase/templates/recovery.html) |

Os arquivos usam o nome institucional como marca textual e dispensam imagens, estilos e fontes externos. O layout usa tabelas de apresentação, estilos inline e largura fluida. A entrega e os links foram verificados no Mailpit. Faça uma prova com Gmail e Outlook em contas de homologação para validar renderização e eventuais reescritas de links. [Documentação do Supabase sobre templates](https://supabase.com/docs/guides/auth/auth-email-templates)

Configure **Site URL** com a origem canônica HTTPS do painel, sem caminho ou barra final. Confira se `NEXT_PUBLIC_SITE_URL` usa essa mesma origem. Mantenha `https://<domínio>/admin/definir-senha` na lista **Redirect URLs**, pois os envios da aplicação passam essa URL ao Auth. O botão dos novos e-mails aponta diretamente para `https://<domínio>/admin/auth/confirm`, com o tipo e o token no fragmento. A prova de entrega deve confirmar que o fragmento sobrevive ao processamento do e-mail. Use a configuração SMTP atual. Se for provisionado, `ADMIN_AUTH_FLOW_SECRET` deve ficar somente no servidor e ser estável entre instâncias da mesma versão.

## Plano de publicação controlada

O build final está apto para publicação controlada. Com autorização expressa, siga a ordem de migrations, deployment e migração de mídia do [relatório final](admin-course-release-qa.md) antes de executar a troca de templates abaixo.

1. **Registrar o ponto de restauração.** Salve no armazenamento privado da equipe o ID do deploy atual, Site URL, Redirect URLs, assuntos e HTML atuais dos dois templates. Registre as opções relevantes de Auth e e-mail sem exportar senhas, segredos, tokens ou corpos de convites em aberto.
2. **Conferir a integridade.** Após autorização, faça uma leitura do UUID, status, função e permissões de `fontes05@gmail.com` e `comercial@2bsupply.com.br`. Confirme que existe pelo menos um Super Administrador ativo e que as políticas RLS e os triggers de proteção estão presentes.
3. **Liberar a janela de publicação.** Os fluxos críticos passaram no build corrigido a partir da origem configurada no ambiente isolado. Antes da promoção, confira o build e o smoke das páginas restantes num schema representativo. Verifique a renderização dos templates nos clientes usados pela equipe e confirme que `NEXT_PUBLIC_SITE_URL` e a Site URL do Supabase correspondem à mesma origem HTTPS. A configuração exata de Redirect URLs deve incluir `/admin/definir-senha`. [Configuração de URLs de redirecionamento](https://supabase.com/docs/guides/auth/redirect-urls)
4. **Coordenar uma janela curta apenas para emissão de links.** Mantenha o painel regular disponível. Pause operacionalmente a emissão de convites e recuperações durante a troca, inclusive o uso de «Esqueci minha senha». Se não houver como interromper a emissão, agende o período de menor tráfego para que os dois passos aconteçam em sequência e trate qualquer envio desse intervalo como sujeito a reemissão.
5. **Atualizar aplicação e templates.** Promova o candidato e verifique que `/admin/auth/confirm` abre no domínio de produção. Com a emissão ainda pausada, aplique primeiro **Invite user** com o HTML de `invite.html` e depois **Reset password** com o HTML de `recovery.html`, com os assuntos da tabela. Reemita os links antigos baseados em `ConfirmationURL` somente após validar o novo fluxo. [Templates de e-mail do Supabase](https://supabase.com/docs/guides/auth/auth-email-templates)
6. **Confirmar após a troca.** Com usuários de teste autorizados, verifique um convite e uma recuperação completos. Confirme domínio, link, identidade exibida, UUID, status, auditoria e permissões. Verifique login normal, logout e proteção de rotas. Só então reabra a emissão usual.
7. **Recuperar a conta pendente.** Siga a seção abaixo para `fontes05@gmail.com`. Compare novamente o UUID, a função, o status e as permissões de `comercial@2bsupply.com.br` com o registro anterior. O titular pode verificar seu login normal, sem usar os links da conta pendente.
8. **Reverter se necessário.** Suspenda a emissão, restaure o deploy registrado e restaure ambos os assuntos e HTML anteriores na mesma janela. Se a versão anterior contiver o fluxo vulnerável, mantenha a emissão e a aceitação de links administrativas suspensas até disponibilizar uma versão corrigida. Reemita links incompatíveis apenas após a correção. Se a reversão das migrations de autorização for necessária, siga a ordem e a contenção descritas no relatório consolidado. A reversão do deployment preserva as senhas já trocadas corretamente e os cadastros existentes.

## Recuperação segura de uma conta confirmada que continua `invited`

1. Depois da publicação autorizada e validada, confira o UUID original de `fontes05@gmail.com` no Auth e mantenha o mesmo cadastro.
2. No painel de usuários, use **Reenviar convite** uma única vez. A API consulta o Auth; se o e-mail já estiver confirmado, envia recuperação de senha em vez de tentar `inviteUserByEmail` novamente.
3. Aguarde pelo menos um minuto antes de repetir a solicitação.
4. Abra somente o link mais recente. A página mostra o e-mail da identidade que receberá a nova senha.
5. Ao salvar a senha, o perfil pendente é ativado e a operação `user_activated` é registrada na auditoria.
6. Peça ao titular que teste o login em janela privativa. Confira o UUID original, o status `active` e o evento `user_activated`. A sessão administrativa que solicitou a recuperação em outro navegador continua independente.

Se a gravação da senha tiver ocorrido antes de uma falha na ativação, solicite um novo link e use uma senha diferente da tentativa anterior.

Mensagens de “envio solicitado” significam que o Supabase aceitou a solicitação; não constituem confirmação de entrega pelo SMTP.

## Homologação e riscos residuais

Consulte a [matriz individual dos 27 testes e o procedimento local](admin-authentication-qa.md).

Os envios observam os limites do Supabase. A checagem por auditoria não é uma trava para requisições concorrentes de navegadores diferentes. Auth e banco são operações separadas durante a ativação. Se a auditoria e a compensação falharem juntas, a conta pode permanecer ativa sem o evento correspondente. Esse evento deve ser apurado pelo time operacional antes de repetir tentativas de ativação.
