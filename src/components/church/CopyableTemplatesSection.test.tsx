import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import { COPYABLE_TEMPLATES } from './churchGuideData';
import CopyableTemplatesSection from './CopyableTemplatesSection';

const [regimento, pauta] = COPYABLE_TEMPLATES;
const writeText = vi.fn<(text: string) => Promise<void>>();

/** After `userEvent.setup()`, which installs its own clipboard stub. */
function stubClipboard() {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
    writable: true,
  });
}

describe('CopyableTemplatesSection', () => {
  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe.each(['light', 'dark'] as const)('in the %s color scheme', (mode) => {
    it('opens the first template and expands or collapses the others on demand', async () => {
      const user = userEvent.setup();
      renderInColorScheme(<CopyableTemplatesSection />, mode);

      expect(
        screen.getByRole('heading', {
          level: 2,
          name: 'Templates Prontos para Copiar (1-Click Copy)',
        })
      ).toBeInTheDocument();
      expect(screen.getByRole('region', { name: `Conteúdo de ${regimento.title}` })).toBeVisible();
      expect(screen.queryByRole('region', { name: `Conteúdo de ${pauta.title}` })).toBeNull();

      const expandPauta = screen.getByRole('button', { name: `Expandir ${pauta.title}` });
      expect(expandPauta).toHaveAttribute('aria-expanded', 'false');
      await user.click(expandPauta);

      // One template open at a time.
      expect(screen.getByRole('region', { name: `Conteúdo de ${pauta.title}` })).toBeVisible();
      expect(screen.getByRole('button', { name: `Recolher ${pauta.title}` })).toHaveAttribute(
        'aria-expanded',
        'true'
      );
      expect(screen.getByRole('button', { name: `Expandir ${regimento.title}` })).toHaveAttribute(
        'aria-expanded',
        'false'
      );

      await user.click(screen.getByRole('button', { name: `Recolher ${pauta.title}` }));

      expect(screen.getByRole('button', { name: `Expandir ${pauta.title}` })).toHaveAttribute(
        'aria-expanded',
        'false'
      );
    });
  });

  it('copies a template, announces it, and only the last copy keeps the "Copiado!" state', async () => {
    stubClipboard();
    vi.useFakeTimers();
    renderInColorScheme(<CopyableTemplatesSection />, 'light');
    /** Clicks and lets the clipboard promise settle. */
    const copy = async (title: string) => {
      fireEvent.click(screen.getByRole('button', { name: `Copiar Modelo: ${title}` }));
      await act(async () => {});
    };

    await copy(regimento.title);
    expect(writeText).toHaveBeenLastCalledWith(regimento.content);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Modelo copiado para a área de transferência com sucesso!'
    );

    act(() => vi.advanceTimersByTime(1000));
    await copy(pauta.title);
    expect(writeText).toHaveBeenLastCalledWith(pauta.content);
    expect(screen.getByRole('button', { name: `Copiado!: ${pauta.title}` })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: `Copiar Modelo: ${regimento.title}` })
    ).toBeInTheDocument();

    // The first copy's timer ends while the second one is still showing.
    act(() => vi.advanceTimersByTime(1600));
    expect(screen.getByRole('button', { name: `Copiado!: ${pauta.title}` })).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1000));
    expect(
      screen.getByRole('button', { name: `Copiar Modelo: ${pauta.title}` })
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('stays quiet when the clipboard is unavailable', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'));
    const user = userEvent.setup();
    stubClipboard();
    renderInColorScheme(<CopyableTemplatesSection />, 'light');

    await user.click(screen.getByRole('button', { name: `Copiar Modelo: ${regimento.title}` }));

    expect(writeText).toHaveBeenCalledWith(regimento.content);
    expect(
      screen.getByRole('button', { name: `Copiar Modelo: ${regimento.title}` })
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
