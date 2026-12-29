import { fireEvent, render, screen } from '@testing-library/react';
import type Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useMissionaryRegisterStore } from '@/stores/missionaryRegisterStore';
import { useSupporterRegisterStore } from '@/stores/supporterRegisterStore';
import { REGISTER_STEP_HEADING_ID } from './RegisterStepForm';
import { MissionaryRegistrationDone, SupporterRegistrationDone } from './RegistrationDone';

// Outside a Next.js build `next/link` is the one of the Pages Router, without `onNavigate`.
vi.mock('next/link', () => ({
  default: ({ onNavigate, onClick, ...anchor }: ComponentProps<typeof Link>) => (
    <a
      {...(anchor as ComponentProps<'a'>)}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
        onNavigate?.({ preventDefault: () => {} });
      }}
    />
  ),
}));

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

describe('leaving the supporter sign-up', () => {
  it.each([
    ['Ir para início', '/'],
    ['Ir para meu perfil', '/profile/supporter'],
  ])('"%s" draws the next page for who has just signed in', (name, href) => {
    const { push, refresh } = vi.mocked(useRouter());
    push.mockClear();
    refresh.mockClear();
    render(<SupporterRegistrationDone />);

    fireEvent.click(screen.getByRole('link', { name }));

    expect(push).toHaveBeenCalledExactlyOnceWith(href);
    // After the navigation: Next.js throws away a refresh that a navigation interrupts.
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(push.mock.invocationCallOrder[0]).toBeLessThan(refresh.mock.invocationCallOrder[0]);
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
