import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useMissionaryRegisterStore } from '@/stores/missionaryRegisterStore';
import { renderWithQuery } from '@/test/query';
import RegisterMissionariesWizard from './RegisterMissionariesWizard';

describe('RegisterMissionariesWizard', () => {
  it('shows the ministry data form on step 2, with the stepper and the profile switch', () => {
    useMissionaryRegisterStore.setState({ step: 2 });
    renderWithQuery(<RegisterMissionariesWizard />);

    expect(screen.getByText(/dados ministeriais/i, { selector: 'h2 *, h2' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Trocar perfil' })).toHaveAttribute(
      'href',
      '/select-role'
    );
    expect(screen.queryByLabelText(/nome completo/i)).not.toBeInTheDocument();
  });
});
