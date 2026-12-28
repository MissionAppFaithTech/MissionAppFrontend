import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useMissionaryRegisterStore } from '@/stores/missionaryRegisterStore';
import { useSupporterRegisterStore } from '@/stores/supporterRegisterStore';
import { REGISTER_STEP_HEADING_ID } from './RegisterStepForm';
import { MissionaryRegistrationDone, SupporterRegistrationDone } from './RegistrationDone';

describe('SupporterRegistrationDone', () => {
  it('says the account is ready and leads to the profile or to the home page', () => {
    render(<SupporterRegistrationDone />);

    expect(screen.getByText('Sua conta está pronta e você já está conectado.')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/profile/supporter',
    ]);
    expect(screen.queryByText(/confirme seu e-mail|aprovação/i)).not.toBeInTheDocument();
  });
});

describe('MissionaryRegistrationDone', () => {
  it('explains the wait, where the answer arrives and who to ask', () => {
    render(<MissionaryRegistrationDone email="ana@mission.app" />);

    expect(screen.getByText('Aguardando aprovação')).toBeInTheDocument();
    expect(screen.getByText('ana@mission.app').closest('p')).toHaveTextContent(
      'Nossa equipe vai analisar suas informações. Quando o acesso for liberado, avisaremos em ana@mission.app. Até lá, não é possível entrar.'
    );
    expect(screen.getByRole('link', { name: 'missionapp.faithtech@gmail.com' })).toHaveAttribute(
      'href',
      'mailto:missionapp.faithtech@gmail.com'
    );
  });

  it('offers only the home page, since signing in is not possible yet', () => {
    render(<MissionaryRegistrationDone email="ana@mission.app" />);

    expect(screen.getByRole('link', { name: 'Ir para início' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('link', { name: /entrar|login|perfil/i })).not.toBeInTheDocument();
  });

  it('still reads well without the address (wizard data already cleared)', () => {
    render(<MissionaryRegistrationDone />);

    expect(screen.getByText('seu e-mail').closest('p')).toHaveTextContent(
      'avisaremos em seu e-mail. Até lá'
    );
  });
});

describe.each([
  ['supporter', <SupporterRegistrationDone key="s" />],
  ['missionary', <MissionaryRegistrationDone key="m" />],
])('last screen of the %s sign-up', (_, screenElement) => {
  it('is where the wizard moves focus after the last step (WCAG 2.4.3)', () => {
    render(screenElement);

    const heading = screen.getByRole('heading', { level: 2, name: 'Cadastro realizado!' });
    expect(heading).toHaveAttribute('id', REGISTER_STEP_HEADING_ID);
    expect(heading).toHaveAttribute('tabindex', '-1');
  });

  it('clears the sign-up data when the person leaves, not on a StrictMode remount', () => {
    useMissionaryRegisterStore.setState({ step: 4 });
    useSupporterRegisterStore.setState({ step: 3 });

    const { unmount } = render(screenElement);
    unmount();
    expect(useMissionaryRegisterStore.getState().step).toBe(4);

    render(screenElement);
    fireEvent.click(screen.getByRole('link', { name: 'Ir para início' }));
    expect(useMissionaryRegisterStore.getState().step).toBe(1);
    expect(useSupporterRegisterStore.getState().step).toBe(1);
  });
});
