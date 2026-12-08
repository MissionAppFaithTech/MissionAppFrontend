# Visão do visitante — implementação e validação

## Escopo e diagnóstico

Trabalho exclusivamente no frontend, na branch `feature/visao-visitante`, inicialmente sem alterações locais. Fontes consultadas por HTTP em 08/12/2026:

- [Especificação oficial](https://missionappfaithtech.github.io/MissionAppRequirementsList/).
- [Checklist oficial](https://mission-app-requirements-checklist.vercel.app/), incluindo seu conteúdo JavaScript publicado.

A pesquisa mobile e o estado vazio de postagens apontavam para `/#buscar`. O seletor de `/explore` estava sempre disponível e definia a apresentação autenticada independentemente da sessão. Ações do visitante redirecionavam diretamente ao cadastro ou abriam fluxos sem alerta. A rota pública alternativa `/profile/missionary/[username]` também permitia alterar localmente curtidas, salvos e orações.

## Alterações e arquivos

- `src/components/common/GuestActionPrompt.tsx`: mecanismo reutilizável com mensagem contextual, cadastro, login e fechamento; usa a sessão existente, MUI Dialog e PillButton. O bloqueio acontece antes dos callbacks e das alterações de estado. Não substitui autorização no servidor.
- `src/app/explore/NavigationPageContent.tsx`: sessão existente determina a apresentação normal. O seletor só aparece com `NODE_ENV=development` **e** `NEXT_PUBLIC_EXPLORE_DEMO=true`; nunca aparece em produção, mesmo com a variável habilitada. A demonstração altera somente apresentação.
- `src/components/layout/VisitorBottomNav.tsx`: pesquisa aponta para `/explore`.
- `src/components/profile/ProfileSummaryCard.tsx`: alerta para seguir e doar, preservando contato e compartilhamento; ações do visitante empilhadas no celular.
- `src/components/profile/VisitorProfilePostsSection.tsx`: alerta para curtir, salvar e orar; destino do estado vazio corrigido; ações responsivas.
- `src/components/profile/SupporterMissionaryProfileView.tsx`: mesmo bloqueio nas interações da rota pública alternativa, preservando o comportamento autenticado.
- `src/components/report/ReportKebabMenu.tsx`: alerta para denúncias de perfis, projetos e postagens antes de abrir o formulário; fechamento do menu precede o diálogo para preservar o foco.
- Testes unitários correspondentes a esses componentes, `src/app/explore/page.test.tsx` e `src/components/profile/VisitorProfileView.test.tsx`.
- `e2e/visitor-actions.spec.ts`: fluxo público direcionado, temas claro/escuro, mobile/desktop, teclado, foco, axe e observação das requisições de escrita da aplicação.

Os componentes compartilhados que leem a sessão possuem limites locais de Suspense, conforme o comportamento de Cache Components do Next.js instalado. Não foi alterado o SessionProvider.

## Requisitos e critérios de aceite

| Requisito | Evidência                                                                              |
| --------- | -------------------------------------------------------------------------------------- |
| RF 1.4    | Leitura pública preservada; nenhum bloqueio genérico de rotas adicionado.              |
| RF 1.4.1  | Alertas contextuais, links de cadastro/login e opção de continuar navegando.           |
| RF 6.3    | Links públicos preservados; pesquisa mobile corrigida e coberta por teste.             |
| RF 10.3   | Botão de doação do perfil exige login; contato e compartilhamento permanecem públicos. |
| NF 3.1    | Feedback local, sem aguardar API; não houve benchmark formal do limite de 100 ms.      |
| NF 6.1    | Ações e diálogo adaptados ao celular; validação de overflow no fluxo E2E.              |

Os testes unitários cobrem seletor desativado por padrão, bloqueio em produção mesmo com habilitação explícita, demonstração em desenvolvimento, sessões de apoiador/missionário, bloqueios sem callbacks e preservação de interações autenticadas. Os caminhos de login e cadastro continuam `/login` e `/select-role`, e o retorno à landing continua `/`.

## Limitações e dependências

- A exploração continua usando os exemplos existentes. Links de perfis fictícios podem resultar em 404 quando não houver perfil real correspondente; não foi criada integração nem endpoint para suprir essa ausência.
- Projetos, campanhas e postagens de exemplo foram preservados. A identificação de exemplos já existente no perfil público foi mantida. Nenhum dado financeiro fictício foi acrescentado.
- A validação E2E usa o backend falso já disponível no repositório; não comprova integrações reais indisponíveis.
- O axe identificou problemas dentro do iframe externo do YouTube (ARIA no desktop e nome de botão no mobile). A varredura automatizada do documento do MissionApp exclui o conteúdo interno de iframes de terceiros; esses problemas permanecem sob responsabilidade do player. Não se declara conformidade WCAG integral nem validação manual com leitor de tela.
- Sem alterações em backend, RBAC, `proxy.ts`, `rbac.ts`, `RoleGate.tsx`, `useRoleGuard.ts`, gerenciamento de sessões, tokens ou estilos de PillButton. Sem novas dependências de projeto e sem commit, push, merge ou PR.

## Validação executada

- Vitest: 6 suítes / 58 testes aprovados na rodada principal. Após corrigir Suspense e cobrir a rota alternativa, 3 suítes / 34 testes aprovados na rodada focal. Há sobreposição entre as rodadas; não se somam os totais. Ao todo, 7 suítes diretamente relacionadas foram exercitadas.
- Build de produção: aprovado após as correções; a primeira tentativa detectou a necessidade de Suspense. Reexecuções ocorreram somente após correções de código.
- `pnpm typecheck`: aprovado, executado uma vez.
- ESLint dos arquivos TypeScript/TSX alterados: aprovado.
- Playwright: `e2e/visitor-actions.spec.ts`, **2 testes aprovados em 28,6 s**, Chromium desktop (1280 × 900) e mobile (360 × 900), ambos nos temas claro e escuro. Foram usados o build de produção e o backend falso em portas isoladas 3117/3347.
- O fluxo verifica landing, exploração, pesquisa mobile, perfil público, abas públicas, campanha e perfil alternativo. Verifica todos os alertas, links para cadastro/login, dispensa por Escape/botão, foco restaurado, foco contido no diálogo e ausência de overflow horizontal nos estados examinados.
- Nenhuma requisição POST/PUT/PATCH/DELETE para a origem da aplicação foi observada durante esse fluxo. Os testes unitários também verificam que callbacks de seguir/doar e serviço de denúncia não são chamados para visitantes.
- Axe: nenhuma violação no documento da aplicação nos estados examinados, com a limitação dos iframes descrita acima. A análise aguarda o fim da transição de opacidade do diálogo para evitar falso positivo de contraste durante sua abertura.
- Chromium usou bibliotecas de sistema já disponíveis em `~/.cache/clinicas-13-tools/libs/root/usr/lib/x86_64-linux-gnu` via `LD_LIBRARY_PATH`. Nenhuma dependência de projeto foi adicionada.
- Verificação adicional de NF 6.1: o fluxo mobile foi reexecutado com verificações de overflow também em 320 px e alvos dos links do alerta de pelo menos 44 × 44 px. Resultado: 1 teste aprovado em 28,9 s. Não foram executadas suítes completas nem testes contra o backend real.

## Checklist de entrega

- [x] Landing e conteúdos públicos continuam acessíveis sem autenticação.
- [x] Pesquisa mobile direciona para `/explore`.
- [x] Login, cadastro e retorno à landing preservados.
- [x] Seletor indisponível em produção e habilitado explicitamente em desenvolvimento.
- [x] Ações protegidas bloqueadas antes de mutações, inclusive no perfil alternativo.
- [x] Alertas contextuais com login, cadastro e opção de continuar navegando.
- [x] Comportamentos autenticados cobertos por testes de regressão direcionados.
- [x] Layout e identidade visual preservados, com adaptação mobile dos controles afetados.
- [x] Teclado, foco, responsividade e axe validados nos limites documentados.
- [x] Backend, RBAC e gerenciamento de sessões inalterados.
- [x] Sem commit, push, merge ou abertura de PR.

- Prettier dos arquivos alterados e `git diff --check`: aprovados.
