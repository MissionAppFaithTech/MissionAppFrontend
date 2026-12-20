# Visão do visitante e RBAC das rotas

Começou no PR #162 de [@NewFabio](https://github.com/NewFabio) (branch `feature/visao-visitante`). Os commits dele foram mantidos e o trabalho foi integrado ao que a `main` ganhou depois. As decisões de arquitetura estão no [ADR-0009](./architecture/decisions/0009-acesso-negado-por-padrao-e-portao-unico-de-login.md).

## Requisitos

| Requisito | Como ficou                                                                                                                                                                                                                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| RF 1.4    | As rotas públicas estão em `PUBLIC_ROUTES` (`src/lib/auth/rbac.ts`); qualquer outra exige conta (negar por padrão).                                                                                                                                                                                                                  |
| RF 1.4.1  | Seguir, curtir, salvar, orar e denunciar abrem "Entre para continuar". "Entrar" volta à mesma página e "Criar conta" leva a `/select-role`. "Agora não" fecha o diálogo, e o perfil, a landing e o card de convite mantêm o botão de cadastro.                                                                                       |
| RF 1.5    | O membro age de verdade: Seguir (`users/:id/follow`) e Curtir (`posts/:id/like`) gravam no backend.                                                                                                                                                                                                                                  |
| RF 6.3    | A landing tem "Cadastre-se" no cabeçalho do desktop (no celular fica no menu) e "Conhecer a plataforma", que leva a `/explore` até existir a Home do RF 24. A pesquisa da barra inferior leva a `/explore`.                                                                                                                          |
| RF 10.3   | "Ofertar" fica **aberto ao visitante**, que vê o Pix e o banco. Isso foi decidido pelo produto em 2026-12-20 e diverge da exceção do RF 10.3. Os dados de doação chegam ao modal por prop (`financialConfig`); a integração com `GET /public/missionaries/:username/donation` fica para depois. Contato e compartilhar são públicos. |
| NF 3.1    | Seguir e curtir mudam na hora (otimista) e voltam ao estado anterior se a API falhar, com aviso. O portão decide no clique sem esperar rede quando a sessão já chegou.                                                                                                                                                               |
| NF 6.1    | Ações empilhadas no celular, alvos de 44 px e nenhuma rolagem horizontal em 320, 360 e 1280 px.                                                                                                                                                                                                                                      |

## Peças

- **Rotas:** `src/lib/auth/rbac.ts` (tabela e decisão), `src/proxy.ts`, `src/lib/auth/useRoleGuard.ts` e `src/components/auth/SessionWatcher.tsx` usam a mesma tabela.
- **Portão:** `src/components/auth/useAuthGate.tsx` (`useAuthGate` e `useViewerSession`) e `src/components/common/AuthRequiredDialog.tsx`.
- **Perfil público único:** `/user/[username]` com `PublicMissionaryProfileView`. A rota antiga `/profile/missionary/[username]` redireciona (308). As peças são:
  - `MissionaryAboutSection`;
  - `PublicImpactProject`;
  - `PublicMissionaryPosts`, com postagens reais, curtidas reais, e salvar e orar só na tela;
  - `FollowButton`;
  - `ViewerChrome`, com a barra superior e a inferior conforme a sessão.
- **Dados:** `src/lib/server/publicPosts.ts` (primeira página em cache por perfil), `src/app/api/posts/route.ts` (leitura anônima sem cookies), `src/app/actions/follows.ts`, `src/app/actions/posts.ts` (curtir; expira o cache do perfil ao publicar, editar ou excluir) e `src/app/api/users/[id]/follow/route.ts`.
- **Explorar:** o seletor de visão de `/explore` só aparece com `NODE_ENV=development` **e** `NEXT_PUBLIC_EXPLORE_DEMO=true`.

## Testes

- **Unitários e integração (Vitest):**
  - tabela de rotas e `proxy()`;
  - portão (membro, visitante, sessão em trânsito, sessão com falha, sem provider);
  - Server Actions e rotas BFF de seguir e curtir;
  - `FollowButton` e postagens públicas (otimista, erro, paginação, erro de leitura);
  - perfil unificado, barras por sessão e landing.
- **E2E com API falsa:**
  - `e2e/visitor-actions.spec.ts`: o visitante lê tudo e faz ofertas sem conta; o login é pedido só para interagir. Cobre temas claro e escuro, desktop e celular, só teclado e axe, sem nenhuma escrita.
  - `e2e/visitor-profile.spec.ts`: o membro segue, curte e denuncia; o redirecionamento 308; e o acesso negado por padrão.
- **E2E com backend real:** `e2e-real/public-profile.spec.ts` e `e2e-real/impact-projects.spec.ts`.
