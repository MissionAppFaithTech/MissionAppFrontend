import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { featuredCampaign } from '@/lib/campaigns/featured';
import { renderInColorScheme } from '@/test/colorScheme';
import LandingPage from './LandingPage';

const originalProjects = featuredCampaign.associatedImpactProjects;

const campaignRegion = () =>
  screen.getByRole('region', { name: 'Uma campanha por vez, toda a igreja junto.' });

describe('LandingPage', () => {
  afterEach(() => {
    featuredCampaign.associatedImpactProjects = originalProjects;
  });

  it.each(['light', 'dark'] as const)(
    'renders the hero and the campaign in effect in the %s color scheme',
    (mode) => {
      renderInColorScheme(<LandingPage />, mode);

      expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        /campanhas\s*missionárias\s*que mobilizam\s*sua\s*igreja/i
      );
      expect(
        within(campaignRegion()).getByRole('heading', { level: 3, name: featuredCampaign.title })
      ).toBeInTheDocument();
      // The sample campaign carries a single impact project.
      expect(within(campaignRegion()).getByText('1 projeto de impacto')).toBeInTheDocument();
    }
  );

  it('lets a visitor get to know the platform in read mode from the hero (RF 6.3)', () => {
    renderInColorScheme(<LandingPage />, 'light');

    const hero = screen.getByRole('region', { name: /campanhas\s*missionárias/i });
    // The read-only home (RF 24) does not exist yet: exploring is the read mode for now.
    expect(within(hero).getByRole('link', { name: 'Conhecer a plataforma' })).toHaveAttribute(
      'href',
      '/explore'
    );
  });

  it('uses the plural for a campaign with several impact projects', () => {
    const [project] = originalProjects ?? [];
    featuredCampaign.associatedImpactProjects = [project, { ...project, id: 'proj-2' }];
    renderInColorScheme(<LandingPage />, 'light');

    expect(within(campaignRegion()).getByText('2 projetos de impacto')).toBeInTheDocument();
  });

  it('omits the project count when the campaign has no impact projects', () => {
    featuredCampaign.associatedImpactProjects = undefined;
    renderInColorScheme(<LandingPage />, 'light');

    expect(within(campaignRegion()).queryByText(/projetos? de impacto/)).toBeNull();
    expect(
      within(campaignRegion()).getByText(`Dia oficial nas igrejas: ${featuredCampaign.churchDay}`)
    ).toBeInTheDocument();
  });
});
