import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { describe, expect, it, vi } from 'vitest';
import SupporterAboutSection from '@/components/profile/SupporterAboutSection';
import type { ProfileAboutData } from '@/types/profile';

const about: ProfileAboutData = {
  introduction: 'Apoio missões desde 2010.',
  originLocation: 'Recife - Brasil',
  currentLocation: 'São Paulo - Brasil',
  faithCommunity: 'Igreja Batista Central',
  lifeVerse: 'Salmos 23:1',
};

describe('SupporterAboutSection', () => {
  it('shows the supporter details in labelled rows split by separators', () => {
    render(<SupporterAboutSection data={about} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Sobre' })).toBeInTheDocument();
    expect(screen.getByText(about.introduction)).toBeInTheDocument();
    expect(screen.getByText('Local de origem:')).toBeInTheDocument();
    expect(screen.getByText(about.originLocation)).toBeInTheDocument();
    expect(screen.getByText('Localização atual:')).toBeInTheDocument();
    expect(screen.getByText(about.currentLocation)).toBeInTheDocument();
    expect(screen.getByText('Comunidade de fé:')).toBeInTheDocument();
    expect(screen.getByText(about.faithCommunity)).toBeInTheDocument();
    expect(screen.getByText('Versículo para a vida:')).toBeInTheDocument();
    expect(screen.getByText(about.lifeVerse)).toBeInTheDocument();
    expect(screen.getAllByRole('separator')).toHaveLength(2);
  });

  it('offers no edit action unless one is given', () => {
    render(<SupporterAboutSection data={about} />);

    expect(screen.queryByRole('button', { name: 'Editar sobre' })).not.toBeInTheDocument();
  });

  it('calls the edit action from its labelled button', async () => {
    const user = userEvent.setup();
    const onEditAction = vi.fn();
    render(<SupporterAboutSection data={about} onEditAction={onEditAction} />);

    await user.click(screen.getByRole('button', { name: 'Editar sobre' }));

    expect(onEditAction).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['light', 'rgb(25, 118, 210)'],
    ['dark', 'rgb(255, 255, 255)'],
  ] as const)('paints the edit button for the %s scheme', (mode, color) => {
    render(
      <ThemeProvider theme={createTheme({ palette: { mode } })}>
        <SupporterAboutSection data={about} onEditAction={vi.fn()} />
      </ThemeProvider>
    );

    expect(getComputedStyle(screen.getByRole('button', { name: 'Editar sobre' })).color).toBe(
      color
    );
  });
});
