import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import { useChurchChecklistStore } from '@/stores/churchChecklistStore';
import { CHECKLIST_PHASES } from './churchGuideData';
import InteractiveChecklist from './InteractiveChecklist';

const progressBar = () =>
  screen.getByRole('progressbar', { name: 'Progresso do checklist do conselho missionário' });

/** Named by its visible `<label>` (the phase title). */
const phaseCheckbox = (title: string) => screen.getByRole('checkbox', { name: title });

describe('InteractiveChecklist', () => {
  beforeEach(() => {
    localStorage.clear();
    useChurchChecklistStore.getState().reset();
  });

  describe.each(['light', 'dark'] as const)('in the %s color scheme', (mode) => {
    it('lists every phase with its practical action and guideline, starting at 0%', () => {
      renderInColorScheme(<InteractiveChecklist />, mode);

      const region = screen.getByRole('region', {
        name: 'Progresso de Implantação do Conselho Missionário',
      });
      for (const phase of CHECKLIST_PHASES) {
        expect(within(region).getByText(phase.action)).toBeInTheDocument();
        expect(within(region).getByText(phase.guideline)).toBeInTheDocument();
        expect(phaseCheckbox(phase.title)).not.toBeChecked();
      }
      expect(progressBar()).toHaveAttribute('aria-valuenow', '0');
      expect(screen.getByText('0% Concluído')).toBeInTheDocument();
      // Nothing to reset yet.
      expect(screen.queryByRole('button', { name: /resetar progresso/i })).toBeNull();
    });

    it('marks a phase as done (struck through, not only colored) and resets the progress', async () => {
      const user = userEvent.setup();
      renderInColorScheme(<InteractiveChecklist />, mode);
      const [first] = CHECKLIST_PHASES;

      await user.click(phaseCheckbox(first.title));

      expect(phaseCheckbox(first.title)).toBeChecked();
      expect(screen.getByText(first.title, { selector: 'label' })).toHaveStyle({
        textDecoration: 'line-through',
      });
      expect(progressBar()).toHaveAttribute('aria-valuenow', '20');
      expect(screen.getByText('20% Concluído')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Resetar progresso do checklist' }));

      expect(phaseCheckbox(first.title)).not.toBeChecked();
      expect(progressBar()).toHaveAttribute('aria-valuenow', '0');
    });

    it('reaches 100% when every phase is done', async () => {
      const user = userEvent.setup();
      renderInColorScheme(<InteractiveChecklist />, mode);

      for (const phase of CHECKLIST_PHASES) {
        await user.click(phaseCheckbox(phase.title));
      }

      expect(progressBar()).toHaveAttribute('aria-valuenow', '100');
      expect(screen.getByText('100% Concluído')).toBeInTheDocument();
    });
  });

  it('server-renders a neutral 0% (no saved progress) so hydration matches the server HTML', () => {
    useChurchChecklistStore.getState().togglePhase(CHECKLIST_PHASES[0].id);

    const html = renderToString(<InteractiveChecklist />);

    expect(html).toContain('Acompanhe as 5 etapas de criação');
    expect(html).toContain('0% Concluído');
    expect(html).toContain('aria-valuenow="0"');
    expect(html).not.toContain('Resetar');
  });
});
