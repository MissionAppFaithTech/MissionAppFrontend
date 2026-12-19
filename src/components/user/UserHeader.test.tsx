import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import UserHeader from '@/components/user/UserHeader';
import { mockProfile } from '@/mocks/profile';

describe('UserHeader', () => {
  it('shows the given profile as seen by a visitor', () => {
    render(<UserHeader profile={mockProfile} />);

    expect(screen.getByText(mockProfile.displayName)).toBeInTheDocument();
    expect(screen.getByText(`@${mockProfile.username}`)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /editar perfil/i })).not.toBeInTheDocument();
  });

  it('builds the header from the loose fields when there is no profile', () => {
    render(
      <UserHeader
        username="ana.lima"
        displayName="Ana Lima"
        bio="Missionária no sertão."
        location="Juazeiro, BA"
        postsCount={7}
      />
    );

    expect(screen.getByText('Ana Lima')).toBeInTheDocument();
    expect(screen.getByText('@ana.lima')).toBeInTheDocument();
    expect(screen.getByText('Juazeiro, BA')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
  });

  it('falls back to the example missionary when nothing is given', () => {
    render(<UserHeader />);

    expect(screen.getByText('Samuel Mendonça')).toBeInTheDocument();
    expect(screen.getByText('@_SamiMendonca')).toBeInTheDocument();
    expect(screen.getByText('Cidade do Cabo, África do Sul')).toBeInTheDocument();
  });
});
