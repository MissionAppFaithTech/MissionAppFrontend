# [ADR-0009]: Acesso às Rotas Negado por Padrão e Portão Único de Login para o Visitante

## Dados

- **Status:** 🟢 Aceito
- **Data:** 2026-12-20
- **Proponentes:** [@Amaro-peter](https://github.com/Amaro-peter), com base no PR #162 de [@NewFabio](https://github.com/NewFabio)

---

## Contexto e Problema

O RF 1.4 lista as rotas que o visitante lê sem conta. O RF 1.4.1 manda pedir cadastro ou login quando ele tenta uma ação que exige conta. Três problemas apareceram ao implementar a visão do visitante:

1. **RBAC permissivo.** `lib/auth/rbac.ts` tratava como pública toda rota fora de `/profile` e `/admin`. Uma página nova nascia aberta ao visitante, e o arquivo guardava uma versão antiga de `accessDecision` comentada ao lado da atual.
2. **Vários portões de login.** O PR #162 criou o `GuestActionPrompt` ("Entre para participar", login sem retorno à página). O PR #168 já tinha o `AuthRequiredDialog` ("Entre para continuar", login com `next`). Havia ainda três formas de saber se a pessoa era visitante: a prop `guestReturnTo`, a prop `onRequireAuth` e o hook `useGuestAction`, que lia a sessão durante o render.
3. **Componentes sumindo do HTML estático.** Ler a sessão no render suspende (ADR-0005). Por isso o #162 envolveu o cabeçalho do perfil e o kebab em `<Suspense fallback={null}>`, e eles saíam do HTML pré-renderizado, com pior LCP e conteúdo ausente para buscadores.

Além disso, o perfil público tinha duas rotas para a mesma pessoa: `/user/[username]` para o visitante e `/profile/missionary/[username]` para o apoiador. Cada uma tinha a sua tela, e as curtidas e os salvos da segunda existiam só no estado local.

## Decisão

### 1. Rotas: negar por padrão

- `PUBLIC_ROUTES` em `lib/auth/rbac.ts` é a única lista de rotas públicas (RF 1.4). `/*` abre tudo abaixo do prefixo; as demais entradas são caminhos exatos. Incluir uma rota ali é decisão de produto.
- Rota fora da lista e fora das áreas de papel (`/profile/**` do missionário, `/profile/supporter/**` do apoiador, `/admin/**` do admin) é da área `member`. Qualquer papel logado entra nela; o visitante vai para `/login?next=…`. Isso vale também para um endereço que não existe, e assim o visitante não distingue página privada de página inexistente.
- As pastas de `public/` (`/logos`, `/icons`, `/images`, `/landing-page`) também são públicas. O matcher do proxy não pega toda grafia de extensão, como `logo_light.PNG`.
- O proxy, o guard de cliente (`useRoleGuard`) e o `SessionWatcher` usam a mesma tabela.

### 2. Um portão de login: `useAuthGate`

- `useAuthGate()` (`components/auth/useAuthGate.tsx`) devolve `guard(ação, executar)` e o diálogo. Para um membro, executa. Para um visitante, abre o `AuthRequiredDialog` ("Entre para continuar"); o "Entrar" leva a `/login?next=<página atual>`.
- A sessão é lida **no clique**, não no render. Se ela já chegou, a decisão é síncrona; se ainda está em trânsito, o portão espera a promessa. Uma falha ao ler a sessão conta como visitante. Os componentes protegidos não suspendem e ficam no HTML pré-renderizado.
- `useViewerSession()` dá a sessão sem suspender (`null` enquanto chega), para o que pode esperar: o estado de "Seguindo", a barra de convite ao cadastro.
- Ações protegidas: seguir, curtir, salvar, orar e denunciar. **Ofertar não é protegida:** o visitante vê os dados de Pix e banco. Isso é decisão do produto (2026-12-20) e diverge da exceção do RF 10.3.
- Saem o `GuestActionPrompt`, as props `guestReturnTo`, `onRequireAuth`, `followHref`, `supportHref` e `viewerRole`, e os `<Suspense fallback={null}>`.

### 3. Um perfil público

- `/user/[username]` é a única página do perfil público, para visitante e membro (`PublicMissionaryProfileView`). `/profile/missionary/[username]` redireciona para ela com 308 (`next.config.ts`).
- A barra superior acompanha a sessão (`ViewerChrome`): o visitante vê "Entrar" e "Cadastre-se"; o membro vê a busca e o menu da conta, com o próprio perfil. A barra de visitante é o fallback pré-renderizado.
- Seguir (`users/:id/follow`) e curtir (`posts/:id/like`) usam a API de verdade, com atualização otimista (NF 3.1). As postagens são lidas anonimamente, com cache do perfil público (ADR-0004); o membro relê com a sessão para saber o que curtiu. Salvar e orar continuam só na tela até existir API.

## Justificativa

- **Segurança por padrão:** esquecer uma rota na tabela deixa a página fechada, não aberta.
- **Um lugar para a regra do visitante:** cada nova ação protegida é uma linha (`guard`), com o mesmo texto e o mesmo retorno à página.
- **HTML estático completo:** o portão não depende da sessão no render, então o perfil inteiro continua pré-renderizado.
- **Um perfil para todos:** o mesmo endereço é compartilhado, indexado e usado por quem está logado.

## Alternativas Consideradas

1. **Manter "aberto por padrão" e só listar rotas privadas.** Descartada: uma página nova sem guard ficaria exposta.
2. **404 direto para o visitante em endereço inexistente**, com o proxy consultando as rotas reais. Descartada pelo produto: exigiria manter a lista de rotas em sincronia e revelaria quais áreas existem.
3. **Ler a sessão no render com `<Suspense>` local** (abordagem do #162). Descartada: os componentes saem do HTML pré-renderizado.
4. **Manter as duas rotas de perfil.** Descartada: duplicava a tela e o portão, e a rota do apoiador simulava curtidas e salvos.

## Consequências (Trade-offs)

### Positivas / Benefícios

- Testes no seam certo: `accessDecision` para a tabela, `proxy()` para a integração, `guard` para o portão.
- Um único texto de login e retorno à página em todas as ações.

### Negativas / Riscos

- **Toda página pública nova precisa entrar em `PUBLIC_ROUTES`**, senão o visitante vai para o login.
- **O visitante vê o login, e não o 404, em endereços inexistentes.** Depois de entrar, vê o 404.
- **Um membro que clica antes de a sessão chegar** espera essa leitura antes de a ação acontecer, o que normalmente leva milissegundos.
- **Divergência com o RF 10.3:** ofertar ficou aberto ao visitante por decisão do produto.

## Referências

- [Lista de requisitos do MissionApp](https://mission-app-requirements-list.vercel.app/): RF 1.4, RF 1.4.1, RF 1.5, RF 6.3, RF 10.3, NF 3.1, NF 6.1
- [ADR-0004 — Rotas Públicas com Server Components e `use cache`](./0004-rotas-publicas-com-server-components-e-use-cache.md)
- [ADR-0005 — Renderização Server-First com Cache Components](./0005-renderizacao-server-first-com-cache-components.md)
- [ADR-0006 — Mutações em Server Actions e Renovação de Sessão no Proxy](./0006-mutacoes-em-server-actions-e-renovacao-de-sessao-no-proxy.md)
- PRs: frontend #162 (visão do visitante) e #168 (projeto de impacto público); backend #198 (projeto público) e #199 (postagens públicas)
