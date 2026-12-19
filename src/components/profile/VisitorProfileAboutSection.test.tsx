import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import VisitorProfileAboutSection from '@/components/profile/VisitorProfileAboutSection';
import type { ProfileAboutData } from '@/types/profile';

const about: ProfileAboutData = {
  introduction: 'Sirvo no sertão há 10 anos.',
  missionHistory: 'Comecei em 2015.',
  originLocation: 'Recife - Brasil',
  currentLocation: 'Juazeiro - BA - Brasil',
  missionaryAgency: 'JOCUM',
  faithCommunity: 'Igreja Batista Central',
  lifeVerse: 'Filipenses 4:13',
};

describe('VisitorProfileAboutSection', () => {
  it('shows the public "Sobre" and invites the visitor to sign in for the rest', () => {
    render(<VisitorProfileAboutSection data={about} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Sobre' })).toBeInTheDocument();
    expect(screen.getByText(about.introduction)).toBeInTheDocument();
    expect(screen.getByText('Resumo da história em missões:')).toBeInTheDocument();
    expect(screen.getByText(about.missionHistory!)).toBeInTheDocument();
    expect(screen.getByText('Local de origem:')).toBeInTheDocument();
    expect(screen.getByText('Local de atuação atual:')).toBeInTheDocument();
    expect(screen.getByText('Agência Missionária:')).toBeInTheDocument();
    expect(screen.getByText('Comunidade de fé:')).toBeInTheDocument();
    expect(screen.getByText('Entre para ver o perfil completo')).toBeInTheDocument();
    // Prayer requests are for members only.
    expect(screen.queryByText(/pedidos de oração:/i)).not.toBeInTheDocument();
  });

  it('leaves out every part the missionary did not fill', () => {
    render(
      <VisitorProfileAboutSection
        data={{
          introduction: '',
          originLocation: '',
          currentLocation: '',
          faithCommunity: '',
          lifeVerse: '',
        }}
      />
    );

    expect(screen.queryByText('Resumo da história em missões:')).not.toBeInTheDocument();
    expect(screen.queryByText('Local de origem:')).not.toBeInTheDocument();
    expect(screen.queryByText('Local de atuação atual:')).not.toBeInTheDocument();
    expect(screen.queryByText('Agência Missionária:')).not.toBeInTheDocument();
    expect(screen.queryByText('Comunidade de fé:')).not.toBeInTheDocument();
    expect(screen.getByText('Entre para ver o perfil completo')).toBeInTheDocument();
  });
});
