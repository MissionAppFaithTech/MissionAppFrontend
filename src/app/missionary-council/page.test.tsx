import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import ChurchCouncilGuidePage, { generateMetadata } from './page';

describe('ChurchCouncilGuidePage (/missionary-council)', () => {
  it('renders page layout with main landmark and guide view content', () => {
    render(<ChurchCouncilGuidePage />);

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: /guia prático do conselho missionário & mobilização da igreja/i,
      })
    ).toBeInTheDocument();
  });

  it('describes the guide for search engines and social shares', async () => {
    const metadata = await generateMetadata();

    expect(metadata.title).toMatch(/guia prático do conselho missionário/i);
    expect(metadata.alternates?.canonical).toBe('/missionary-council');
    expect(metadata.openGraph?.url).toMatch(/\/missionary-council$/);
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image' });
  });
});
