import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import ImpactProjectCard, { getYouTubeEmbedUrl } from '@/components/profile/ImpactProjectCard';
import type { SessionSnapshot } from '@/lib/auth/session';

const session = vi.hoisted((): Pick<SessionSnapshot, 'status'> => ({ status: 'anonymous' }));
vi.mock('@/components/auth/SessionProvider', () => ({ useSession: () => session }));

describe('ImpactProjectCard Component', () => {
  beforeEach(() => {
    session.status = 'anonymous';
  });

  const mockProject = {
    id: 'proj-1',
    title: 'Projeto social na favela do Lixão',
    description: 'Ajude-nos a construir uma escola cristã na África do Sul.',
    imageUrl: '/images/projects/projeto-impacto.jpg',
    galleryImages: [
      '/landing-page/landing-page.png',
      '/images/projects/projeto-impacto.jpg',
      '/landing-page/background.png',
    ],
    videoUrl: 'https://youtu.be/Bll78RzRaaU',
    campaignTitle: 'Campanha de Educação & Esperança',
    campaignBadge: true,
  };

  it('prompts a visitor to sign in before reporting the project (RF 16.2)', async () => {
    const user = userEvent.setup();
    render(<ImpactProjectCard project={mockProject} isOwnProfile={false} />);

    await user.click(screen.getByRole('button', { name: 'Mais opções do projeto' }));
    expect(screen.queryByRole('menuitem', { name: /editar projeto/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));

    expect(await screen.findByRole('dialog', { name: 'Entre para participar' })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Denunciar' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('radiogroup', { name: /denunciando este projeto/ })
    ).not.toBeInTheDocument();
  });

  it('lets an authenticated non-owner report the project through the kebab (RF 16.2)', async () => {
    session.status = 'authenticated';
    const user = userEvent.setup();
    render(<ImpactProjectCard project={mockProject} isOwnProfile={false} />);

    await user.click(screen.getByRole('button', { name: 'Mais opções do projeto' }));
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));

    expect(await screen.findByRole('dialog', { name: 'Denunciar' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: /denunciando este projeto/ })).toBeVisible();
  });

  it('gives the owner an "Editar" button over the cover instead of the kebab', () => {
    render(<ImpactProjectCard project={mockProject} isOwnProfile />);

    const edit = screen.getByRole('link', { name: 'Editar projeto de impacto' });
    expect(edit).toHaveAttribute('href', '/profile/impact-projects/edit');
    expect(
      screen.queryByRole('button', { name: 'Mais opções do projeto' })
    ).not.toBeInTheDocument();
    // Sits in the cover area, before the title.
    const title = screen.getByRole('heading', { name: /projeto social na favela do lixão/i });
    expect(edit.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('does not offer "Editar" to a visitor', () => {
    render(<ImpactProjectCard project={mockProject} isOwnProfile={false} />);

    expect(
      screen.queryByRole('link', { name: 'Editar projeto de impacto' })
    ).not.toBeInTheDocument();
  });

  it('renders project title, campaign badge, description, and Ofertar button', () => {
    render(
      <ImpactProjectCard
        project={mockProject}
        isOwnProfile={true}
        missionaryName="Samuel Mendonça"
      />
    );

    expect(
      screen.getByRole('heading', { name: /projeto social na favela do lixão/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/campanha de educação & esperança/i)).toBeInTheDocument();
    expect(screen.getByText(/ajude-nos a construir uma escola cristã/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ofertar/i })).toBeInTheDocument();
  });

  it('renders youtube video frame display with presentation video when videoUrl is provided', () => {
    render(
      <ImpactProjectCard
        project={mockProject}
        isOwnProfile={true}
        missionaryName="Samuel Mendonça"
      />
    );

    expect(screen.getByText(/vídeo de apresentação/i)).toBeInTheDocument();
    const iframe = screen.getByTitle(/vídeo de apresentação/i);
    expect(iframe).toBeInTheDocument();
    expect(iframe).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/Bll78RzRaaU?cc_load_policy=1&cc_lang_pref=pt&hl=pt-BR'
    );
  });

  it('renders gallery photos in carousel mode and opens lightbox modal when clicked', async () => {
    const user = userEvent.setup();
    render(
      <ImpactProjectCard
        project={mockProject}
        isOwnProfile={true}
        missionaryName="Samuel Mendonça"
      />
    );

    expect(screen.getByText(/fotos do projeto \(3\)/i)).toBeInTheDocument();
    expect(screen.getByText('1 de 3')).toBeInTheDocument();

    // Verify first photo is active in carousel
    const photo1 = screen.getByAltText(/foto 1/i);
    expect(photo1).toBeInTheDocument();

    // Click next slide button in carousel
    const nextSlideBtn = screen.getByRole('button', { name: /foto seguinte do carrossel/i });
    await user.click(nextSlideBtn);

    expect(screen.getByText('2 de 3')).toBeInTheDocument();
    const photo2 = screen.getByAltText(/foto 2/i);
    expect(photo2).toBeInTheDocument();

    // Click pagination dot for slide 3
    const dot3 = screen.getByRole('button', { name: /ir para a foto 3/i });
    await user.click(dot3);
    expect(screen.getByText('3 de 3')).toBeInTheDocument();

    // Click on the active photo to open Lightbox
    const expandBtn = screen.getByRole('button', { name: /ampliar foto 3 do projeto/i });
    await user.click(expandBtn);

    // Lightbox is open in DOM
    const lightboxDialog = document.querySelector('.yarl__container');
    expect(lightboxDialog).toBeInTheDocument();

    // Close lightbox
    const closeBtn = screen.getByRole('button', { name: 'Fechar' });
    await user.click(closeBtn);
    await waitFor(() => {
      expect(document.querySelector('.yarl__container')).not.toBeInTheDocument();
    });
  });

  it('opens donation modal when clicking Ofertar button', async () => {
    const user = userEvent.setup();
    render(
      <ImpactProjectCard
        project={mockProject}
        isOwnProfile={true}
        missionaryName="Samuel Mendonça"
      />
    );

    const ofertarBtn = screen.getByRole('button', { name: /ofertar/i });
    await user.click(ofertarBtn);

    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
  });

  describe('getYouTubeEmbedUrl helper', () => {
    it('correctly extracts youtube video IDs and formats embed URLs', () => {
      expect(getYouTubeEmbedUrl('https://www.youtube.com/watch?v=5dsGWM5XGdg')).toBe(
        'https://www.youtube-nocookie.com/embed/5dsGWM5XGdg?cc_load_policy=1&cc_lang_pref=pt&hl=pt-BR'
      );
      expect(getYouTubeEmbedUrl('https://youtu.be/5dsGWM5XGdg')).toBe(
        'https://www.youtube-nocookie.com/embed/5dsGWM5XGdg?cc_load_policy=1&cc_lang_pref=pt&hl=pt-BR'
      );
      expect(
        getYouTubeEmbedUrl(
          'https://www.youtube-nocookie.com/embed/5dsGWM5XGdg?cc_load_policy=1&cc_lang_pref=pt&hl=pt-BR'
        )
      ).toBe(
        'https://www.youtube-nocookie.com/embed/5dsGWM5XGdg?cc_load_policy=1&cc_lang_pref=pt&hl=pt-BR'
      );
      expect(getYouTubeEmbedUrl('https://www.youtube.com/shorts/5dsGWM5XGdg')).toBe(
        'https://www.youtube-nocookie.com/embed/5dsGWM5XGdg?cc_load_policy=1&cc_lang_pref=pt&hl=pt-BR'
      );
      expect(getYouTubeEmbedUrl(undefined)).toBeNull();
      expect(getYouTubeEmbedUrl('invalid-url')).toBeNull();
    });
  });
});
