import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import MissionaryAboutSection from './MissionaryAboutSection';

const about = {
  introduction: 'Bio',
  missionHistory: 'História',
  originLocation: 'Rio de Janeiro - Brasil',
  currentLocation: '',
  missionaryAgency: 'JOCUM',
  faithCommunity: '',
  prayerRequests: 'Pela equipe',
  lifeVerse: 'Salmos 23:1',
};

describe('MissionaryAboutSection', () => {
  it('is a section named by its "Sobre" heading', () => {
    render(<MissionaryAboutSection data={about} />);
    expect(screen.getByRole('region', { name: 'Sobre' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Sobre' })).toBeInTheDocument();
  });

  it('separates every filled part with a line, never a stray one', () => {
    const { rerender } = render(<MissionaryAboutSection data={about} />);
    expect(screen.getAllByRole('separator')).toHaveLength(4);

    rerender(<MissionaryAboutSection data={{ ...about, prayerRequests: '' }} />);
    expect(screen.getAllByRole('separator')).toHaveLength(3);
  });

  it('shows each filled field with its label', () => {
    render(<MissionaryAboutSection data={{ ...about, currentLocation: 'Maputo - Moçambique' }} />);
    expect(screen.getByText('Bio')).toBeInTheDocument();
    expect(screen.getByText('Resumo da história em missões:')).toBeInTheDocument();
    expect(screen.getByText('Local de atuação atual:')).toBeInTheDocument();
    expect(screen.getByText('Maputo - Moçambique')).toBeInTheDocument();
    expect(screen.getByText('Agência Missionária:')).toBeInTheDocument();
    expect(screen.getByText('Pedidos de oração:')).toBeInTheDocument();
    expect(screen.getByText('Versículo para a vida:')).toBeInTheDocument();
  });

  it('lists the details even when only the faith community is filled', () => {
    render(
      <MissionaryAboutSection
        data={{
          introduction: '',
          originLocation: '',
          currentLocation: '',
          missionaryAgency: '',
          faithCommunity: 'Igreja Batista Central',
          prayerRequests: '',
          lifeVerse: '',
        }}
      />
    );

    expect(screen.getByText('Comunidade de fé:')).toBeInTheDocument();
    expect(screen.getByText('Igreja Batista Central')).toBeInTheDocument();
    expect(screen.queryByText('Local de origem:')).not.toBeInTheDocument();
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });
});
