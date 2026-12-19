import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useMissionaryRegisterStore } from '@/stores/missionaryRegisterStore';
import { useSupporterRegisterStore } from '@/stores/supporterRegisterStore';
import RegistrationEmailConfirmation from './RegistrationEmailConfirmation';
import { REGISTER_STEP_HEADING_ID } from './RegisterStepForm';

describe('RegistrationEmailConfirmation', () => {
  it('separates the success title from the e-mail confirmation subtitle', () => {
    render(<RegistrationEmailConfirmation email="ana@mission.app" requiresReview />);

    expect(screen.getByRole('heading', { name: /cadastro realizado!/i })).toBeInTheDocument();
    expect(screen.getAllByText('Confirme seu e-mail').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('ana@mission.app')).toBeInTheDocument();
  });

  it('is where the wizard moves focus after the last step (WCAG 2.4.3)', () => {
    render(<RegistrationEmailConfirmation email="ana@mission.app" requiresReview />);

    const heading = screen.getByRole('heading', { level: 2, name: /cadastro realizado!/i });
    expect(heading).toHaveAttribute('id', REGISTER_STEP_HEADING_ID);
    expect(heading).toHaveAttribute('tabindex', '-1');
  });

  it('explains the missionary review flow in three short steps', () => {
    render(<RegistrationEmailConfirmation requiresReview />);

    const nextSteps = screen.getByRole('heading', { name: /o que acontece agora\?/i });
    expect(nextSteps).toBeInTheDocument();

    expect(screen.getByText('Clique no link enviado para seu e-mail.')).toBeInTheDocument();
    expect(screen.getByText('Seu cadastro será analisado')).toBeInTheDocument();
    expect(
      screen.getByText('Nossa equipe verificará as informações cadastradas.')
    ).toBeInTheDocument();
    expect(screen.getByText('Acesso liberado')).toBeInTheDocument();
    expect(
      screen.getByText(/após confirmar seu e-mail, nossa equipe irá analisar seu cadastro/i)
    ).toBeInTheDocument();
  });

  it('omits team review for supporters who only need e-mail confirmation', () => {
    render(<RegistrationEmailConfirmation />);

    expect(screen.queryByText('Seu cadastro será analisado')).not.toBeInTheDocument();
    expect(
      screen.getByText(/após confirmar seu e-mail, o acesso à plataforma será liberado/i)
    ).toBeInTheDocument();
  });

  it('keeps the 7-day deadline and navigation actions with left Home and right Login', () => {
    render(<RegistrationEmailConfirmation requiresReview />);

    expect(screen.getByText(/7 dias/i)).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    // First button (left) is Ir para início, second button (right) is Ir para login
    expect(links[0]).toHaveTextContent(/ir para início/i);
    expect(links[0]).toHaveAttribute('href', '/');
    expect(links[1]).toHaveTextContent(/ir para login/i);
    expect(links[1]).toHaveAttribute('href', '/login');
  });

  it('resets missionary and supporter registration stores when leaving through its actions', () => {
    const missionaryResetSpy = vi.spyOn(useMissionaryRegisterStore.getState(), 'reset');
    const supporterResetSpy = vi.spyOn(useSupporterRegisterStore.getState(), 'reset');

    render(<RegistrationEmailConfirmation />);
    fireEvent.click(screen.getByRole('link', { name: /ir para início/i }));

    expect(missionaryResetSpy).toHaveBeenCalled();
    expect(supporterResetSpy).toHaveBeenCalled();
  });

  it('does not reset the wizard on unmount (a StrictMode remount wiped this screen)', () => {
    useMissionaryRegisterStore.setState({ step: 4 });

    const { unmount } = render(<RegistrationEmailConfirmation requiresReview />);
    unmount();

    expect(useMissionaryRegisterStore.getState().step).toBe(4);
  });
});
