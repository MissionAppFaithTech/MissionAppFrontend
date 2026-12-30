# AGENTS.md

## ⚠️ CRITICAL REQUIREMENT SOURCE OF TRUTH

O site (https://mission-app-requirements-list.vercel.app/) contém todos os requisitos a serem implementados. Tais requisitos devem ser lidos e consultados antes de qualquer agente de IA ou IA fazer qualquer coisa.

Guidance for AI agents operating in this repository (Cursor, Claude Code, Codex, Copilot, Gemini, etc.).

> **Response language:** Always respond in **Brazilian Portuguese (pt-BR)**, regardless of the language used in the user's message or this file.

---

## Quality bar (mandatory on every change)

Do **not** finish a task without all three. This is the default reminder for every agent session:

1. **Unit tests** — new or changed logic/UI needs Vitest + Testing Library coverage (roles, labels, submit, errors). Run the affected specs before declaring done. See `.agents/skills/frontend-testing/SKILL.md`.
2. **Accessibility** — WCAG 2.2 AA: landmarks, localized `aria-label`, keyboard + `:focus-visible`, form errors via `aria-invalid` / `aria-describedby`. See **Accessibility** below.
3. **Mobile-First Responsiveness** — strictly mobile-first (`xs` first), button stacking on mobile, `useFlexGap` on flex containers, zero horizontal overflow, 44px touch targets. See **Mobile-First Responsiveness** below.

**Buttons:** use `PillButton` + `tone`. Shared corner is `BUTTON_BORDER_RADIUS` (`10px`) — a rounded rectangle like **Voltar**. Never `9999`, stadium, or a more rounded primary than the outline secondary.

---

## Agent skills (versioned)

Skills live in `.agents/skills/` (canonical) and are symlinked into `.claude/skills/`. Sources are pinned in `skills-lock.json`; restore with `npx skills experimental_install`, update with `npx skills update -p`. Load the matching skill before working in its area:

| Skill                                                                   | Use for                                                                       |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `nextjs`                                                                | App Router, route handlers, `proxy.ts`, caching, Server Components            |
| `vercel-react-best-practices` / `vercel-composition-patterns`           | React 19 rendering, data fetching, component APIs (no `forwardRef`)           |
| `zustand`                                                               | Stores, `persist` / `partialize`, SSR hydration, store tests                  |
| `frontend-design` / `web-design-guidelines`                             | MUI 9 + Tailwind 4 UI, tokens, interface guidelines review                    |
| `accessibility` / `modern-web-guidance`                                 | WCAG 2.2 AA, keyboard, screen readers, reduced motion, modern web APIs        |
| `frontend-testing` / `e2e-chrome-testing` / `playwright-screen-testing` | Vitest + RTL, Playwright E2E, axe and responsive checks                       |
| `format-check`                                                          | `pnpm format:check` before every commit (CI Prettier gate)                    |
| `test-check`                                                            | `pnpm test` before every commit (CI Vitest gate)                              |
| `e2e-check`                                                             | Playwright spec for the changed flow before every commit (CI `pnpm test:e2e`) |
| `preserve-button-design`                                                | Never remove or restyle Allana's buttons (`PillButton` tones) and colors      |

---

## Mandatory contribution standards

**Before creating commits, branches, or pull requests, read and follow [`CONTRIBUTING.md`](./CONTRIBUTING.md).** Load the `format-check`, `test-check`, and `e2e-check` skills. Run `pnpm format:check`, `pnpm test`, and the Playwright spec that covers the change before every commit.

Also follow the community [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) in all interactions (issues, PRs, reviews, chat). Report concerns to **missionapp.faithtech@gmail.com**.

Security vulnerabilities: follow [`SECURITY.md`](./SECURITY.md) — **do not** open a public GitHub issue. Email **missionapp.faithtech@gmail.com** with `[SECURITY]` in the subject.
`CONTRIBUTING.md` is the source of truth for:

- Branch prefixes (`feat/`, `fix/`, `docs/`, `refactor/`, `test/`, `chore/`)
- Conventional Commits (`feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`)
- Lint / format checks before PR
- PR scope and description expectations

Do **not** invent alternate commit message styles. Align with the MissionApp Backend `CONTRIBUTING.md` conventions.

### Commit format (summary)

```
<type>(<optional-scope>): <imperative description in lowercase English>
```

Examples:

```
feat(auth): add password reset screen
fix(theme): fix button contrast in dark mode
chore(deps): update next to the latest version
docs: add contributing guide and code of conduct
```

Commit messages must be in **English**. Chat replies to the user stay in **pt-BR**.

Only create a git commit when the user explicitly asks.

---

## Project

MissionApp Frontend is the **Next.js** web client for Mission App (missionaries and supporters). Maintained by FaithTech.

| Item            | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework       | Next.js 16 (App Router)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| UI              | React 19 + MUI 9 + Tailwind 4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Node.js         | Pin in `.node-version` (align with backend)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Package manager | pnpm (version pinned in `packageManager` in `package.json`, lockfile: `pnpm-lock.yaml`, 24 h `minimumReleaseAge`) — never npm/yarn in this repo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Theme / tokens  | `src/theme/theme.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| CI              | `.github/workflows/ci.yml` — lint, format:check, typecheck, build                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| E2E / a11y      | `pnpm test:e2e` / `pnpm test:a11y`; owner pages use `e2e/support/session.ts` + fake API `e2e/support/mock-api.mjs`. Without Google Chrome: `PW_BUNDLED_CHROMIUM=1`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Auth (BFF)      | one sealed httpOnly cookie (ADR-0010); only `POST /api/auth/refresh` renews it, `PrivateArea` guards the private layouts and `ensureSession()` runs before a private request; mutations are Server Actions in `src/app/actions/` (`runWithSession`)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Signed requests | sign-in, supporter sign-up, renewal, sign-out, "end all", password, e-mail, donation settings, closing the account and everything the public can see (posts, projects, uploads, churches, agencies, profile) carry an RFC 9421 signature of a key kept in IndexedDB (ADR-0012): route handlers with `withSignedEntry`/`withSignedSession`, called through `enterSigned`/`callSigned`, or `callSealed` when the form has private fields. A route does not redraw the page as a Server Action does: call `router.refresh()`. Likes, follows and reports stay Server Actions. Never tell the API a browser key without a `VerifiedBrowserRequest`, and never send a signed request twice |
| Script rules    | every page leaves `src/proxy.ts` with its rules (ADR-0011, `src/lib/security/contentPolicy.ts`): no inline script, no `style={{}}` in server HTML (use `sx`/`className`), nothing from other servers. `next dev` checks only the addresses: test script and style changes with `pnpm build`. Only `(prepared)` pages are built in advance, and never with people's text. `e2e/content-policy.spec.ts` opens every page: add new ones to `e2e/support/routes.ts`                                                                                                                                                                                                                       |
| Forms           | always `SiteForm` (`<Stack component={SiteForm}>`): it keeps what is typed before the page loads                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

**E2E against the real backend:** `pnpm test:e2e:real` (`e2e-real/`, `playwright.real.config.ts`) runs an isolated backend from `../MissionAppBackend` on :3334 with the database `app_e2e` (recreated per run, dropped after; Redis db 2, search indexes `e2e_*`, with its own queue workers: the backend never runs without `node ace queue:workers`) and `next start` on :3100. It needs `pnpm build` and the backend infra up (`just up`). New specs that depend on the API go there; the fake-API suite stays the CI gate. `.github/workflows/e2e-real.yml` runs the real one against the API branch with the same name, or its `main`, and is not a required check. `pnpm test:e2e:browsers` repeats it on Edge, Firefox and WebKit. `outages.spec.ts` runs last and cuts the API or the session writer through `e2e-real/support/faults.mjs`.

See `README.md` for setup. Env template: `.env.example`. PR/issue templates live under `.github/`.

---

## Next.js notes

This project may use Next.js APIs that differ from older training data. Prefer patterns already used in `src/app/` and the installed Next.js version in `node_modules/next`. Heed deprecation notices.

---

## Code conventions (short)

- Routes / metadata: `src/app/`
- Routes: URL segments in **English** only (`/impact-projects`, `/settings`, `/about`...); never Portuguese slugs. The page text stays pt-BR
- UI components: `src/components/`
- Forms: `src/forms/`
- API client / BFF helpers: `src/services/`, `src/app/actions/` (mutations), `src/app/api/` (reads for client islands), `src/lib/api/`
- Brand colors via theme tokens — avoid hardcoding outside `src/theme/`
- **Unit tests, accessibility, and responsiveness** are mandatory on every change (see Quality bar)
- Identifiers in code: **English**
- Commit messages: **English** (Conventional Commits)
- Contributor docs / PR discussion with the team: **pt-BR** when writing for humans; agent chat: **pt-BR**

---

## Mobile-First Responsiveness (mandatory for all UI & code)

**Mobile-First is strictly mandatory across the entire frontend.** Phone (`xs: ~360px`) is the first-class design and coding baseline, NOT an afterthought. Desktop (`md`, `lg`) is strictly a progressive enhancement layer. Every single component, layout, card, dialog, and form must be designed and coded mobile-first.

### Core Rules

1. **Mobile-first approach:** Always write default base styles targeting small mobile screens (`xs: ~360px`) first, then layer breakpoint overrides progressively for larger viewports (`sm: 600px`, `md: 900px`, `lg: 1200px`). Never design desktop-first and retrofit mobile later.
2. **Buttons & Action Groups Stacking Rule:**
   - On mobile screens, all action button groups, CTAs, and card links must stack vertically on top of each other (`direction="column"` or `width: { xs: '100%', sm: 'auto' }`).
   - Buttons must NEVER collide, squeeze, wrap with awkward horizontal indentation, or overflow. In mobile cards and dialog footers, set `width: '100%'` and `justifyContent: 'center'` on `PillButton` to ensure accessible, full-width touch targets.
3. **Mandatory `useFlexGap` on MUI `Stack`:**
   - Whenever using `flexWrap: 'wrap'` on an MUI `<Stack>`, **always** declare `useFlexGap`.
   - Without `useFlexGap`, MUI uses directional margins (`margin-left`) that do not reset when items wrap to a new line, causing wrapped items to overlap preceding rows.
4. **MUI Breakpoint Props over Fixed Units:**
   - Always use object syntax for MUI breakpoint props (`direction={{ xs: 'column', md: 'row' }}`, `sx={{ fontSize: { xs: '0.875rem', md: '1.25rem' } }}`).
   - Never hardcode desktop pixel widths (e.g., `width: 500px`). Always use responsive units (`width: { xs: '100%', md: 500 }`, `maxWidth: '100%'`).
5. **Prevent Horizontal Overflow (Zero Horizontal Scroll):**
   - The app must NEVER scroll horizontally on mobile.
   - Apply `minWidth: 0` on flex children that need to truncate (`textOverflow: 'ellipsis'`) or shrink without overflowing.
   - Wrap long text using `wordBreak: 'break-word'` or appropriate overflow clipping.
6. **Fluid Stats & Action Grids:**
   - Multi-column statistics, audience badges, or grid items must automatically reflow or stack on mobile viewports (e.g., `Grid size={{ xs: 12, sm: 6, md: 3 }}`).
7. **Touch-Friendly Controls (Minimum 44x44px):**
   - Interactive elements (buttons, icons, chips, tabs) must have adequate tap targets (minimum 44x44px touch area) and accessible labels (`aria-label`).
   - Never rely on hover-only affordances for critical interactions (touchscreens have no hover). Touch states must use `:active` and high-contrast `:focus-visible`.
8. **Double-Viewport Sanity Check:**
   - Verify every UI change at small mobile width (~360px) **first**, then verify at standard desktop width (~1280px).

### Examples in this codebase

- `ProfileSummaryCard`: on `xs`, avatar/info stack vertically or wrap cleanly; stats reflow onto mobile-friendly grids; primary action buttons wrap smoothly without clipping.
- `MaterialsHub`: on mobile, external action buttons stack vertically (`direction="column"`, `width: '100%'`) with `useFlexGap` preventing overlapping.
- `ProfileAboutSection` edit control: icon-only on `xs`, icon + “Editar” text label from `sm` up.

---

## Accessibility (mandatory — WCAG 2.2 AA/AAA)

**Accessibility (a11y) is strictly mandatory for every line of code, component, page, form, and dialog created or modified.** The app must be fully operable by blind users, screen reader users, keyboard-only users, and individuals with visual, motor, or cognitive disabilities.

### Rules

1. **Semantic HTML5 & Landmarks:** Always use semantic elements (`<main id="main-content" tabIndex={-1}>`, `<nav>`, `<header>`, `<footer>`, `<section aria-labelledby="...">`) rather than generic `<div>` wrappers. Every page must contain exactly one `<main>` landmark.
2. **Skip Links:** Provide an accessible "Pular para o conteúdo principal" (Skip to main content) link at the top of every page layout, visible upon keyboard focus.
3. **Screen Reader & Labeling Standards:**
   - All icon buttons (`IconButton`) and interactive controls without visible text **must** have an explicit, localized `aria-label`.
   - Modals and dialogs (`Dialog`) **must** declare `aria-labelledby` linking to the title and `aria-describedby` linking to descriptions.
   - All images (`next/image`) must have meaningful `alt` text or `alt=""` with `aria-hidden="true"` for purely decorative elements.
4. **Keyboard Navigation & Focus Management:**
   - Every interactive control must be reachable and actionable via keyboard (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`).
   - Visual focus indicators (`:focus-visible`) must **never** be removed (`outline: none` without replacement is strictly forbidden). Use high-contrast focus rings.
   - Dialogs and drawers must trap focus while open, close on `Escape`, and restore focus to the trigger upon dismissal.
5. **Forms & Input Accessibility:**
   - All form inputs must have associated `<label>` elements via `htmlFor` / `id` or `aria-labelledby`.
   - Error messages must be linked to inputs via `aria-describedby` and `aria-invalid="true"`.
   - Dynamic validation updates and toast notifications must use ARIA live regions (`role="status"`, `aria-live="polite"` or `role="alert"`).
6. **Touch Targets, Contrast & Color Blindness:**
   - Minimum 44x44px touch targets on mobile viewports.
   - Color contrast must meet or exceed WCAG AA standards (minimum 4.5:1 for normal text, 3:1 for large text and UI components).
   - **Daltonism (WCAG 1.4.1):** never use color as the only cue for status, errors, success, or required fields. Always pair color with text, an icon, or a pattern so the meaning stays clear in protanopia, deuteranopia, and tritanopia.
7. **Automated Verification:**
   - Run automated accessibility tests via `@axe-core/playwright` across all routes. Zero tolerance for critical or serious accessibility violations.

---

## UI component reuse (mandatory)

**Reuse first. Create only when nothing similar exists.**

Before adding a new component or one-off MUI styling for a repeated pattern:

1. Check `src/components/common/`
2. Check the domain folder (`landing/`, `layout/`, `profile/`, `register/`, …)
3. Check `src/forms/` for form flows
4. Prefer extending an existing API (new `tone`, prop, size) over a parallel component

### Shared atoms (`src/components/common/`)

| Component                   | When to use                            | Notes                                                                                   |
| --------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------- |
| `PillButton`                | Any branded button / CTA / link-button | Prefer over raw MUI `Button`. Same `10px` radius for every tone — never a stadium pill. |
| `Logo`                      | Brand mark                             | Sizes: `sm` \| `md` \| `lg` \| `xl`. `variant`: `auto` \| `light` \| `dark`.            |
| `SectionHeader`             | Section title + optional subtitle      | Landing and content blocks.                                                             |
| `PhoneField`                | International phone inputs             | Also exports `isValidInternationalPhone`.                                               |
| `StyledTextArea`            | Multiline profile-edit fields          | Keep `RichTextEditor` for posts only.                                                   |
| `PasswordStrengthIndicator` | Password strength meter                | Pair with `validateStrongPassword` from `@/lib/passwordStrength`.                       |

### `PillButton` tones (do not reinvent)

| Tone                                         | Typical use                                                         |
| -------------------------------------------- | ------------------------------------------------------------------- |
| `cta`                                        | Primary navy CTA (header, select-role)                              |
| `mission` / `missionFlat` / `missionOutline` | Orange / landing CTAs                                               |
| `primaryOutline` / `outline`                 | Outline on light surfaces                                           |
| `ghost`                                      | On dark / gradient surfaces                                         |
| `primarySoftOutline`                         | Profile secondary actions (Contato, Compartilhar, Editar)           |
| `primaryFilled` / `missionFilled`            | Profile primary actions (Editar perfil / Seguidores) — Figma filled |

Landing/header tones must keep their current look when changing profile tones. All tones share `BUTTON_BORDER_RADIUS` (`10px`) from `src/theme/theme.ts` — do not override `borderRadius` at the call site.

### Layout / chrome

| Component                            | When to use                  |
| ------------------------------------ | ---------------------------- |
| `PageNavbar` (+ `PageNavbarActions`) | Sticky app bar shell         |
| `SiteHeader`                         | Marketing landing navigation |
| `ThemeToggle`                        | Light/dark switch            |

### Domain components

Keep page-specific UI in the matching folder; extract to `common/` only when reused in **2+** domains:

- `components/landing/` — landing sections, badges, audience cards
- `components/profile/` — summary, about, navigation, account menu
- `components/register/` — wizards / contexts
- `components/select-role/` — role selection page
- `components/user/` — public user header

### Forms (`src/forms/`)

| Area                      | Reuse                                                                  |
| ------------------------- | ---------------------------------------------------------------------- |
| Auth                      | `LoginForm`, `ForgotPasswordForm`, `ResetPasswordForm`                 |
| Register shared           | `AccessCredentialsStep`, `RegistrationEmailConfirmation`, `options.ts` |
| Missionaries / supporters | Step components under `forms/register/…`                               |

Do not duplicate password/username/email confirmation UI — extend shared steps.

### Theme

- Tokens and palette: `src/theme/theme.ts` (`colors`, `roleColors`, `createAppTheme`)
- Never hardcode brand hex (`#0D2B5C`, `#F97316`, …) in new components; use palette keys (`primary`, `mission`, `supporter`, …)

### When a new component is allowed

Create a new file only if:

- No existing component covers the interaction/visual after a reasonable prop/`tone` extension, **and**
- It is clearly a reusable unit (or you are about to copy-paste the same JSX twice)

Place shared atoms in `src/components/common/`. Name in English, PascalCase.

---

## Safety

- Do not commit secrets (`.env`, credentials).
- Do not push, force-push, or amend unless the user explicitly requests it (and amend rules are safe).
- Do not skip git hooks unless the user explicitly requests it.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
