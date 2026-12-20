import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import NavigationPageContent from './NavigationPageContent';
import NavigationPage from './page';

// The mobile bottom bar is `display: none` at jsdom's fixed 1024px-wide screen (`md` up): it is
// found by its label (a hidden element has no accessible name) and its links with `hidden: true`.

const session = vi.hoisted(() => ({
  status: 'anonymous',
  role: null as string | null,
  userId: null,
}));
vi.mock('@/components/auth/SessionProvider', () => ({ useSession: () => session }));
afterEach(() => {
  vi.unstubAllEnvs();
  session.status = 'anonymous';
  session.role = null;
});

// Mock next/navigation
vi.mock('next/navigation', () => ({
  usePathname: () => '/explore',
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

describe('NavigationPage route (/explore)', () => {
  it('renders page layout with heading, search bar, categories, and initiatives', () => {
    render(<NavigationPageContent />);

    // Header
    expect(
      screen.getByRole('heading', { level: 1, name: /navegação & descoberta/i })
    ).toBeInTheDocument();

    // Search input
    const searchInput = screen.getByPlaceholderText(
      /buscar por nome do missionário, causa, projeto ou país/i
    );
    expect(searchInput).toBeInTheDocument();

    // Categories heading
    expect(
      screen.getByRole('heading', { level: 2, name: /categorias de atuação missionária/i })
    ).toBeInTheDocument();

    // Category buttons with icons & labels (GAIA)
    expect(screen.getByRole('button', { name: /educação infantil/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /saúde & nutrição/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /plantação de igrejas/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tradução & bíblias/i })).toBeInTheDocument();

    // Bottom navigation bar present with default visitor view (3 icons)
    const visitorNav = screen.getByLabelText(/navegação móvel do visitante/i, { selector: 'nav' });
    expect(visitorNav).toBeInTheDocument();
    expect(
      within(visitorNav).getByRole('link', { hidden: true, name: /explorar/i })
    ).toBeInTheDocument();
    expect(
      within(visitorNav).getByRole('link', { hidden: true, name: /navegar/i })
    ).toBeInTheDocument();
    expect(
      within(visitorNav).getByRole('link', { hidden: true, name: /entrar/i })
    ).toBeInTheDocument();
  });

  it('filters initiatives dynamically by text query', async () => {
    const user = userEvent.setup();
    render(<NavigationPageContent />);

    const searchInput = screen.getByPlaceholderText(
      /buscar por nome do missionário, causa, projeto ou país/i
    );
    await user.type(searchInput, 'Moçambique');

    // Matching items visible
    expect(screen.getByText('Campanha Esperança & Dignidade em Moçambique')).toBeInTheDocument();
    expect(screen.getByText('Apoio Emergencial e Refúgio Familiar')).toBeInTheDocument();

    // Non-matching items not visible
    expect(screen.queryByText('Campanha de Educação & Esperança')).not.toBeInTheDocument();
  });

  it('displays missionary card with avatar and name when searching missionary name', async () => {
    const user = userEvent.setup();
    render(<NavigationPageContent />);

    const searchInput = screen.getByPlaceholderText(
      /buscar por nome do missionário, causa, projeto ou país/i
    );
    await user.type(searchInput, 'Samuel Mendonça');

    // Avatar with missionary name alt text
    const avatarImg = screen.getByAltText(/foto do missionário samuel mendonça/i);
    expect(avatarImg).toBeInTheDocument();

    // Username tag
    expect(screen.getByText('@_SamiMendonca')).toBeInTheDocument();

    // Direct profile link button
    const profileBtn = screen.getByRole('link', { name: /ver perfil do missionário/i });
    expect(profileBtn).toHaveAttribute('href', '/user/_SamiMendonca');
  });

  it('filters by type: Missionários shows dedicated missionary profile cards', async () => {
    const user = userEvent.setup();
    render(<NavigationPageContent />);

    const missionariosChip = screen.getByRole('button', { name: 'Missionários' });
    await user.click(missionariosChip);

    // Shows missionary cards with avatar and name
    expect(screen.getByAltText(/foto do missionário samuel mendonça/i)).toBeInTheDocument();
    expect(screen.getByAltText(/foto do missionário maria silva/i)).toBeInTheDocument();
    expect(screen.getByAltText(/foto do missionário joão pedro/i)).toBeInTheDocument();
    expect(screen.getByAltText(/foto do missionário ana costa/i)).toBeInTheDocument();

    // Does not show general campaigns
    expect(screen.queryByText('Campanha de Educação & Esperança')).not.toBeInTheDocument();
  });

  it('clears search query when clear button is clicked', async () => {
    const user = userEvent.setup();
    render(<NavigationPageContent />);

    const searchInput = screen.getByPlaceholderText(
      /buscar por nome do missionário, causa, projeto ou país/i
    );
    await user.type(searchInput, 'Moçambique');

    const clearButton = screen.getByRole('button', { name: /limpar busca/i });
    await user.click(clearButton);

    expect(searchInput).toHaveValue('');
  });

  it('displays informative empty state when search returns zero results and allows recovery', async () => {
    const user = userEvent.setup();
    render(<NavigationPageContent />);

    const searchInput = screen.getByPlaceholderText(
      /buscar por nome do missionário, causa, projeto ou país/i
    );
    await user.type(searchInput, 'termo_inexistente_xyz');

    expect(screen.getByText(/0 resultados encontrados/i)).toBeInTheDocument();
    expect(screen.getByText(/nenhuma iniciativa encontrada/i)).toBeInTheDocument();

    // Recovery action button
    const clearFiltersBtn = screen.getByRole('button', { name: /limpar busca e filtros/i });
    expect(clearFiltersBtn).toBeInTheDocument();
    await user.click(clearFiltersBtn);

    expect(searchInput).toHaveValue('');
  });

  it('dynamically switches Top Nav Bar and Bottom Nav Bar between Non-Registered, Missionary, and Supporter views', async () => {
    const user = userEvent.setup();
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_EXPLORE_DEMO', 'true');
    render(<NavigationPageContent />);

    // Default view: Não Registrado (Visitante)
    // Top Bar has login/register
    const topNav = screen.getByRole('banner');
    expect(within(topNav).getByRole('link', { name: /^entrar$/i })).toBeInTheDocument();
    expect(within(topNav).getByRole('link', { name: /cadastre-se/i })).toBeInTheDocument();
    // Bottom Bar has 3 visitor icons
    const visitorNav = screen.getByLabelText(/navegação móvel do visitante/i, { selector: 'nav' });
    expect(visitorNav).toBeInTheDocument();
    expect(
      within(visitorNav).getByRole('link', { hidden: true, name: /^entrar$/i })
    ).toBeInTheDocument();

    // Switch to Missionary view
    const missionaryChip = screen.getByRole('button', { name: 'Missionário' });
    await user.click(missionaryChip);

    // Top Bar now has account menu avatar and quick search
    expect(
      within(topNav).getByRole('button', { name: /abrir menu do perfil/i })
    ).toBeInTheDocument();
    expect(
      within(topNav).getByRole('link', { name: /buscar missionários, projetos ou campanhas/i })
    ).toHaveAttribute('href', '/explore');
    expect(within(topNav).queryByRole('link', { name: /^entrar$/i })).not.toBeInTheDocument();

    // Bottom Bar now has 4 missionary icons (Perfil, Navegar, Explorar, Feed)
    const missionaryNav = screen.getByLabelText(/navegação móvel do missionário/i, {
      selector: 'nav',
    });
    expect(missionaryNav).toBeInTheDocument();
    expect(
      within(missionaryNav).getByRole('link', { hidden: true, name: /^perfil$/i })
    ).toHaveAttribute('href', '/profile');
    expect(
      within(missionaryNav).getByRole('link', { hidden: true, name: /navegar/i })
    ).toHaveAttribute('href', '/explore');
    expect(
      within(missionaryNav).getByRole('link', { hidden: true, name: /^projeto$/i })
    ).toHaveAttribute('href', '/profile/impact-projects');
    expect(
      within(missionaryNav).getByRole('link', { hidden: true, name: /feed/i })
    ).toHaveAttribute('href', '/profile/posts');

    // Switch to Usuário Comum (Supporter) view
    const supporterChip = screen.getByRole('button', { name: 'Usuário Comum' });
    await user.click(supporterChip);

    // Bottom Bar now has 4 supporter icons (Feed, Navegar, Campanha, Meu Perfil)
    const supporterNav = screen.getByLabelText(/navegação móvel do apoiador/i, { selector: 'nav' });
    expect(supporterNav).toBeInTheDocument();
    expect(within(supporterNav).getByRole('link', { hidden: true, name: /feed/i })).toHaveAttribute(
      'href',
      '/profile/supporter'
    );
    expect(
      within(supporterNav).getByRole('link', { hidden: true, name: /campanha/i })
    ).toHaveAttribute('href', '/campaign/campanha-educacao-esperanca');
    expect(
      within(supporterNav).getByRole('link', { hidden: true, name: /meu perfil/i })
    ).toHaveAttribute('href', '/profile/supporter/edit-profile');
  });

  it.each(['production', 'test', 'development'])('hides demo by default in %s', (environment) => {
    vi.stubEnv('NODE_ENV', environment);
    vi.stubEnv('NEXT_PUBLIC_EXPLORE_DEMO', 'false');
    render(<NavigationPageContent />);
    expect(
      screen.queryByRole('region', { name: /controle de visualização/i })
    ).not.toBeInTheDocument();
  });

  it('ignores explicit demo enablement in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_EXPLORE_DEMO', 'true');
    render(<NavigationPageContent />);
    expect(
      screen.queryByRole('region', { name: /controle de visualização/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByLabelText(/navegação móvel do visitante/i, { selector: 'nav' })
    ).toBeInTheDocument();
  });

  it.each([
    ['SUPPORTER', 'apoiador'],
    ['MISSIONARY', 'missionário'],
  ])('uses the existing %s session', (role, label) => {
    session.status = 'authenticated';
    session.role = role;
    render(<NavigationPageContent />);
    expect(
      screen.getByLabelText(`Navegação móvel do ${label}`, { selector: 'nav' })
    ).toBeInTheDocument();
  });

  it('renders root NavigationPage wrapper component inside Suspense', () => {
    render(<NavigationPage />);
    expect(
      screen.getByRole('heading', { level: 1, name: /navegação & descoberta/i })
    ).toBeInTheDocument();
  });

  it('filters by category, announces it and lets the user show every category again', async () => {
    const user = userEvent.setup();
    render(<NavigationPageContent />);

    const category = screen.getByRole('button', { name: /ajuda humanitária/i });
    await user.click(category);

    expect(category).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 resultado encontrado em "Ajuda Humanitária"'
    );
    expect(screen.getByText('Apoio Emergencial e Refúgio Familiar')).toBeInTheDocument();
    expect(screen.queryByText('Campanha de Educação & Esperança')).not.toBeInTheDocument();

    await user.click(category);
    expect(category).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Campanha de Educação & Esperança')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /educação infantil/i }));
    await user.click(screen.getByRole('button', { name: 'Ver todas' }));

    expect(screen.queryByRole('button', { name: 'Ver todas' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).not.toHaveTextContent(/ em "/);
  });

  it('combines the type and category filters', async () => {
    const user = userEvent.setup();
    render(<NavigationPageContent />);

    await user.click(screen.getByRole('button', { name: 'Campanhas' }));
    await user.click(screen.getByRole('button', { name: /plantação de igrejas/i }));

    expect(
      screen.getByText('0 resultados encontrados em "Plantação de Igrejas"')
    ).toBeInTheDocument();
    expect(screen.getByText(/nenhuma iniciativa encontrada/i)).toBeInTheDocument();
  });

  it('renders the selected category and the visitor calls to action in dark mode', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
        <NavigationPageContent />
      </ThemeProvider>
    );

    const category = screen.getByRole('button', { name: /saúde & nutrição/i });
    await user.click(category);

    expect(category).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(
      '2 resultados encontrados em "Saúde & Nutrição"'
    );
    expect(screen.getByRole('link', { name: /criar minha conta/i })).toHaveAttribute(
      'href',
      '/select-role'
    );
  });

  it('announces a loading state while the page content suspends', async () => {
    vi.resetModules();
    vi.doMock('./NavigationPageContent', async () => {
      const { use } = await import('react');
      const pending = new Promise<never>(() => {});
      return {
        default: function SuspendedContent() {
          return use(pending);
        },
      };
    });
    const { default: SuspendedPage } = await import('./page');

    render(<SuspendedPage />);

    expect(screen.getByRole('status')).toHaveTextContent('Carregando página de navegação…');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    vi.doUnmock('./NavigationPageContent');
  });
});
