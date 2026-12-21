import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import RichTextEditor from './RichTextEditor';

/** The emotion rule of an element (jsdom does not resolve CSS variables). */
const cssFor = (element: Element) => {
  const emotionClass = [...element.classList].find((name) => name.startsWith('css-'));
  return [...document.querySelectorAll('style')]
    .map((style) => style.textContent ?? '')
    .filter((css) => emotionClass && css.includes(`.${emotionClass}`))
    .join('\n');
};

const darkTheme = createTheme({ palette: { mode: 'dark' } });

/** A parent form that owns the text, the way the profile editors use the field. */
function ControlledEditor({
  initial = '',
  onChange,
  maxLength,
}: {
  initial?: string;
  onChange?: (value: string) => void;
  maxLength?: number;
}) {
  const [text, setText] = useState(initial);
  return (
    <>
      <RichTextEditor
        label="Mensagem"
        value={text}
        maxLength={maxLength}
        onChange={(next) => {
          setText(next);
          onChange?.(next);
        }}
      />
      <button type="button" onClick={() => setText('Texto vindo do servidor')}>
        Carregar do servidor
      </button>
      <button type="button" onClick={() => setText('')}>
        Limpar
      </button>
    </>
  );
}

/** Expands a phrase into the sequence of values a textarea holds while it is typed. */
function buildKeystrokes(phrase: string): string[] {
  return Array.from({ length: phrase.length }, (_, i) => phrase.slice(0, i + 1));
}

describe('RichTextEditor component', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('renders label and ergonomic toolbar with undo and redo controls, and without bold/italic', () => {
    render(
      <RichTextEditor
        label="Sobre mim"
        placeholder="Escreva sobre sua história..."
        defaultValue="Texto inicial"
        maxLength={500}
      />
    );

    expect(screen.getByText(/sobre mim/i)).toBeInTheDocument();
    expect(
      screen.getByRole('toolbar', { name: /ações e histórico de edição/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /desfazer alteração/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /refazer alteração/i })).toBeInTheDocument();

    // Bold, Italic and List buttons should NOT be present
    expect(screen.queryByRole('button', { name: /^negrito$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^itálico$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /lista com marcadores/i })).not.toBeInTheDocument();

    // Character counter
    expect(screen.getByText('13/500 caracteres')).toBeInTheDocument();
  });

  it('displays error message when error prop and helperText are passed', () => {
    render(
      <RichTextEditor
        label="Histórico de Missões"
        error={true}
        helperText="Este campo é obrigatório para missionários"
      />
    );

    expect(screen.getByText('Este campo é obrigatório para missionários')).toBeInTheDocument();
  });

  it('opens help modal with shortcuts and senior-friendly tips (Ctrl+Z, Ctrl+Y, Ctrl+C, Ctrl+V)', () => {
    render(<RichTextEditor label="Testemunho" />);

    const helpButton = screen.getByRole('button', {
      name: /ajuda e atalhos de escrita para missionários/i,
    });
    fireEvent.click(helpButton);

    expect(screen.getByText(/como usar o desfazer e refazer/i)).toBeInTheDocument();
    expect(screen.getByText(/no celular ou tablet/i)).toBeInTheDocument();
    expect(screen.getByText(/no computador/i)).toBeInTheDocument();
    expect(screen.getByText('Ctrl + Z')).toBeInTheDocument();
    expect(screen.getByText('Ctrl + Y')).toBeInTheDocument();
    expect(screen.getByText('Ctrl + C')).toBeInTheDocument();
    expect(screen.getByText('Ctrl + V')).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /entendido/i });
    fireEvent.click(closeBtn);
  });

  it('shows draft recovery notice when an existing draft is found in localStorage and allows restoring or dismissing', () => {
    localStorage.setItem('draft_test_mission_about', 'Rascunho recuperado do campo');

    render(
      <RichTextEditor label="Sobre" draftKey="test_mission_about" defaultValue="Texto original" />
    );

    expect(
      screen.getByText(/existe um rascunho salvo anteriormente deste texto no seu aparelho/i)
    ).toBeInTheDocument();
    const restoreButton = screen.getByRole('button', { name: /restaurar rascunho/i });
    expect(restoreButton).toBeInTheDocument();

    // Test restoring draft
    fireEvent.click(restoreButton);
    expect(
      screen.queryByText(/existe um rascunho salvo anteriormente deste texto no seu aparelho/i)
    ).not.toBeInTheDocument();
  });

  it('allows dismissing draft recovery notice without restoring', () => {
    localStorage.setItem('draft_test_mission_dismiss', 'Rascunho a descartar');

    render(
      <RichTextEditor label="Sobre" draftKey="test_mission_dismiss" defaultValue="Texto original" />
    );

    const dismissButtons = screen.getAllByRole('button', { name: /descartar aviso de rascunho/i });
    expect(dismissButtons.length).toBeGreaterThan(0);

    fireEvent.click(dismissButtons[0]);
    expect(
      screen.queryByText(/existe um rascunho salvo anteriormente deste texto no seu aparelho/i)
    ).not.toBeInTheDocument();
  });

  it('undoes one whole word at a time, not one character', () => {
    render(<RichTextEditor label="Mensagem" />);

    const editor = screen.getByRole('textbox');
    // one event per keystroke, the way a person types
    for (const value of buildKeystrokes('Deus abencoe a missao')) {
      fireEvent.change(editor, { target: { value } });
    }
    expect(editor).toHaveValue('Deus abencoe a missao');

    const undo = screen.getByRole('button', { name: /desfazer alteração/i });

    fireEvent.click(undo);
    expect(editor).toHaveValue('Deus abencoe a ');

    fireEvent.click(undo);
    expect(editor).toHaveValue('Deus abencoe ');

    fireEvent.click(undo);
    expect(editor).toHaveValue('Deus ');

    fireEvent.click(undo);
    expect(editor).toHaveValue('');
  });

  it('redoes a word at a time as well', () => {
    render(<RichTextEditor label="Mensagem" />);

    const editor = screen.getByRole('textbox');
    for (const value of buildKeystrokes('Paz e bem')) {
      fireEvent.change(editor, { target: { value } });
    }

    const undo = screen.getByRole('button', { name: /desfazer alteração/i });
    const redo = screen.getByRole('button', { name: /refazer alteração/i });

    fireEvent.click(undo);
    fireEvent.click(undo);
    expect(editor).toHaveValue('Paz ');

    fireEvent.click(redo);
    expect(editor).toHaveValue('Paz e ');
  });

  it('treats a paste as a single undo step', () => {
    render(<RichTextEditor label="Mensagem" />);

    const editor = screen.getByRole('textbox');
    for (const value of buildKeystrokes('Ola ')) {
      fireEvent.change(editor, { target: { value } });
    }
    // a paste arrives as one change carrying many characters
    fireEvent.change(editor, { target: { value: 'Ola mundo inteiro de uma vez' } });

    fireEvent.click(screen.getByRole('button', { name: /desfazer alteração/i }));
    expect(editor).toHaveValue('Ola ');
  });

  describe('labels and states', () => {
    it('keeps a label that already ends with a colon and marks a required field', () => {
      render(<RichTextEditor label="Sobre mim:" required />);

      const editor = screen.getByRole('textbox', { name: /sobre mim:/i });
      expect(editor).toBeRequired();
      expect(screen.queryByText('Sobre mim::')).not.toBeInTheDocument();
      expect(screen.getByText('*')).toHaveAttribute('aria-hidden', 'true');
    });

    it('marks the field invalid and announces the error linked to it', () => {
      render(<RichTextEditor label="Testemunho" error helperText="Conte um pouco mais" />);

      const editor = screen.getByRole('textbox', { name: /testemunho/i });
      expect(editor).toHaveAttribute('aria-invalid', 'true');
      expect(editor).toHaveAccessibleDescription('Conte um pouco mais');
      expect(screen.getByRole('alert')).toHaveTextContent('Conte um pouco mais');
    });

    it('describes the field with a plain hint that is not announced as an error', () => {
      render(<RichTextEditor label="Testemunho" helperText="Até 3 parágrafos" />);

      const editor = screen.getByRole('textbox', { name: /testemunho/i });
      expect(editor).not.toHaveAttribute('aria-invalid');
      expect(editor).toHaveAccessibleDescription('Até 3 parágrafos');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('blocks typing and history while disabled', () => {
      render(<RichTextEditor label="Mensagem" defaultValue="Fixo" disabled />);

      const editor = screen.getByRole('textbox', { name: /mensagem/i });
      expect(editor).toBeDisabled();
      expect(editor).toHaveStyle({ cursor: 'not-allowed', opacity: '0.7' });
      expect(screen.getByRole('button', { name: /desfazer alteração/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /refazer alteração/i })).toBeDisabled();
    });

    it('closes the help dialog with Escape', async () => {
      render(<RichTextEditor label="Mensagem" />);

      fireEvent.click(
        screen.getByRole('button', { name: /ajuda e atalhos de escrita para missionários/i })
      );
      const dialog = screen.getByRole('dialog', { name: /como usar o desfazer e refazer/i });
      fireEvent.keyDown(dialog, { key: 'Escape' });

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });
  });

  describe('character limit', () => {
    it('ignores a change that would go past the limit', () => {
      const onChange = vi.fn();
      render(<RichTextEditor label="Mensagem" maxLength={5} onChange={onChange} />);

      const editor = screen.getByRole('textbox', { name: /mensagem/i });
      fireEvent.change(editor, { target: { value: 'Ola' } });
      fireEvent.change(editor, { target: { value: 'Ola mundo' } });

      expect(editor).toHaveValue('Ola');
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(screen.getByText('3/5 caracteres')).toBeInTheDocument();
    });

    it('flags a saved text that is already over the limit', () => {
      render(<RichTextEditor label="Mensagem" value="Texto longo demais" maxLength={10} />);

      expect(screen.getByText('18/10 caracteres')).toHaveStyle({ color: 'rgb(211, 47, 47)' });
    });
  });

  describe('editing history', () => {
    it('undoes a single deleted character back to the full word', () => {
      render(<RichTextEditor label="Mensagem" />);

      const editor = screen.getByRole('textbox');
      for (const value of buildKeystrokes('Amem')) {
        fireEvent.change(editor, { target: { value } });
      }
      fireEvent.change(editor, { target: { value: 'Ame' } });
      expect(editor).toHaveValue('Ame');

      fireEvent.click(screen.getByRole('button', { name: /desfazer alteração/i }));
      expect(editor).toHaveValue('');
    });

    it('undoes and redoes with the keyboard shortcuts', () => {
      render(<RichTextEditor label="Mensagem" />);

      const editor = screen.getByRole('textbox');
      fireEvent.change(editor, { target: { value: 'Paz ' } });
      fireEvent.change(editor, { target: { value: 'Paz e bem' } });

      fireEvent.keyDown(editor, { key: 'z', ctrlKey: true });
      expect(editor).toHaveValue('Paz ');

      fireEvent.keyDown(editor, { key: 'Z', ctrlKey: true, shiftKey: true });
      expect(editor).toHaveValue('Paz e bem');

      fireEvent.keyDown(editor, { key: 'z', metaKey: true });
      expect(editor).toHaveValue('Paz ');

      fireEvent.keyDown(editor, { key: 'y', ctrlKey: true });
      expect(editor).toHaveValue('Paz e bem');
    });

    it('does nothing on shortcuts when there is nothing to undo or redo', () => {
      const onChange = vi.fn();
      render(<RichTextEditor label="Mensagem" defaultValue="Inicial" onChange={onChange} />);

      const editor = screen.getByRole('textbox');
      fireEvent.keyDown(editor, { key: 'z', ctrlKey: true });
      fireEvent.keyDown(editor, { key: 'y', ctrlKey: true });
      fireEvent.keyDown(editor, { key: 'a', ctrlKey: true });
      fireEvent.keyDown(editor, { key: 'z' });

      expect(editor).toHaveValue('Inicial');
      expect(onChange).not.toHaveBeenCalled();
    });

    it('lets the parent own the text and records its external changes as steps', () => {
      const onChange = vi.fn();
      render(<ControlledEditor onChange={onChange} />);

      const editor = screen.getByRole('textbox', { name: /mensagem/i });
      fireEvent.change(editor, { target: { value: 'Oi ' } });
      expect(onChange).toHaveBeenLastCalledWith('Oi ');

      fireEvent.click(screen.getByRole('button', { name: /carregar do servidor/i }));
      expect(editor).toHaveValue('Texto vindo do servidor');

      fireEvent.click(screen.getByRole('button', { name: /desfazer alteração/i }));
      expect(editor).toHaveValue('Oi ');
      expect(onChange).toHaveBeenLastCalledWith('Oi ');

      fireEvent.click(screen.getByRole('button', { name: /refazer alteração/i }));
      expect(editor).toHaveValue('Texto vindo do servidor');
    });

    it('does not duplicate a step when the parent brings back text that was undone', () => {
      render(<ControlledEditor />);

      const editor = screen.getByRole('textbox', { name: /mensagem/i });
      const undo = screen.getByRole('button', { name: /desfazer alteração/i });
      const redo = screen.getByRole('button', { name: /refazer alteração/i });
      fireEvent.change(editor, { target: { value: 'Texto vindo do servidor' } });
      fireEvent.click(undo);
      expect(editor).toHaveValue('');

      // the server sends back the very text that was just undone
      fireEvent.click(screen.getByRole('button', { name: /carregar do servidor/i }));
      expect(editor).toHaveValue('Texto vindo do servidor');
      expect(redo).toBeDisabled();

      fireEvent.click(undo);
      expect(editor).toHaveValue('');
      expect(undo).toBeDisabled();
    });

    it('treats a missing value from the parent as an empty text', () => {
      render(<RichTextEditor label="Mensagem" value={null as unknown as string} maxLength={10} />);

      expect(screen.getByRole('textbox')).toHaveValue('');
      expect(screen.getByText('0/10 caracteres')).toBeInTheDocument();
    });
  });

  describe('drafts', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('autosaves each change on the device and shows when it was saved', () => {
      render(<RichTextEditor label="Mensagem" draftKey="autosave" maxLength={50} />);

      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Rascunho novo' } });

      expect(localStorage.getItem('draft_autosave')).toBe('Rascunho novo');
      expect(screen.getByText(/^salvo às \d{2}:\d{2}$/i)).toBeInTheDocument();
      expect(screen.getByText('13/50 caracteres')).toBeInTheDocument();
    });

    it('warns before leaving the page once there is unsaved text in a draft', () => {
      render(<RichTextEditor label="Mensagem" draftKey="leave" />);

      const before = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(before);
      expect(before.defaultPrevented).toBe(false);

      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Texto' } });

      const after = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(after);
      expect(after.defaultPrevented).toBe(true);
    });

    it('restores the saved draft into the field and keeps it undoable', () => {
      localStorage.setItem('draft_restore', 'Rascunho guardado');
      const onChange = vi.fn();
      render(
        <RichTextEditor
          label="Mensagem"
          draftKey="restore"
          defaultValue="Original"
          onChange={onChange}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /restaurar rascunho/i }));
      const editor = screen.getByRole('textbox');
      expect(editor).toHaveValue('Rascunho guardado');
      expect(onChange).toHaveBeenCalledWith('Rascunho guardado');

      fireEvent.click(screen.getByRole('button', { name: /desfazer alteração/i }));
      expect(editor).toHaveValue('Original');
    });

    it('restores the draft through the parent when the field is controlled', () => {
      localStorage.setItem('draft_controlled', 'Rascunho do pai');
      const onChange = vi.fn();
      render(
        <RichTextEditor label="Mensagem" draftKey="controlled" value="" onChange={onChange} />
      );

      fireEvent.click(screen.getByRole('button', { name: /restaurar rascunho/i }));
      expect(onChange).toHaveBeenCalledWith('Rascunho do pai');
    });

    it('discards the stored draft when the notice is dismissed', () => {
      localStorage.setItem('draft_discard', 'Rascunho velho');
      render(<RichTextEditor label="Mensagem" draftKey="discard" />);

      // The phone close icon is `display: none` from `sm` up (jsdom's screen is 1024px wide):
      // only the desktop one is exposed.
      fireEvent.click(screen.getByRole('button', { name: /descartar aviso de rascunho/i }));

      expect(screen.queryByRole('button', { name: /restaurar rascunho/i })).not.toBeInTheDocument();
      expect(localStorage.getItem('draft_discard')).toBeNull();
    });

    it('offers no draft when the stored text is blank or equal to the current text', () => {
      localStorage.setItem('draft_blank', '   ');
      localStorage.setItem('draft_same', 'Igual');
      render(
        <>
          <RichTextEditor label="Primeiro" draftKey="blank" />
          <RichTextEditor label="Segundo" draftKey="same" value="Igual" />
        </>
      );

      expect(screen.queryByRole('button', { name: /restaurar rascunho/i })).not.toBeInTheDocument();
    });

    it('keeps working when the device storage is unavailable', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      const onChange = vi.fn();
      render(<RichTextEditor label="Mensagem" draftKey="blocked" onChange={onChange} />);

      expect(screen.queryByRole('button', { name: /restaurar rascunho/i })).not.toBeInTheDocument();
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ainda escrevo' } });

      expect(screen.getByRole('textbox')).toHaveValue('Ainda escrevo');
      expect(onChange).toHaveBeenCalledWith('Ainda escrevo');
      expect(screen.queryByText(/salvo às/i)).not.toBeInTheDocument();
    });

    it('still hides the notice when removing the draft fails', () => {
      localStorage.setItem('draft_stuck', 'Rascunho preso');
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      render(<RichTextEditor label="Mensagem" draftKey="stuck" />);

      fireEvent.click(screen.getAllByRole('button', { name: /descartar aviso de rascunho/i })[0]);

      expect(screen.queryByRole('button', { name: /restaurar rascunho/i })).not.toBeInTheDocument();
    });
  });

  describe('dark mode', () => {
    it('paints the toolbar, history buttons and draft notice with the dark tokens', () => {
      localStorage.setItem('draft_dark', 'Rascunho escuro');
      render(
        <ThemeProvider theme={darkTheme}>
          <RichTextEditor label="Mensagem" draftKey="dark" error helperText="Obrigatório" />
        </ThemeProvider>
      );

      expect(cssFor(screen.getByRole('toolbar'))).toContain('var(--mui-palette-action2-fieldBg)');
      expect(cssFor(screen.getByRole('status'))).toContain(
        'var(--mui-palette-action2-borderStrong)'
      );

      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Paz ' } });
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Paz e bem' } });
      fireEvent.click(screen.getByRole('button', { name: /desfazer alteração/i }));

      expect(cssFor(screen.getByRole('button', { name: /desfazer alteração/i }))).toContain(
        'var(--mui-palette-action2-secondaryHoverWash)'
      );
      expect(cssFor(screen.getByRole('button', { name: /refazer alteração/i }))).toContain(
        'var(--mui-palette-action2-secondaryHoverWash)'
      );
    });

    it('renders the help dialog in dark mode', () => {
      render(
        <ThemeProvider theme={darkTheme}>
          <RichTextEditor label="Mensagem" />
        </ThemeProvider>
      );

      fireEvent.click(
        screen.getByRole('button', { name: /ajuda e atalhos de escrita para missionários/i })
      );

      expect(
        screen.getByRole('dialog', { name: /como usar o desfazer e refazer/i })
      ).toBeInTheDocument();
      expect(
        cssFor(screen.getByText(/no celular ou tablet/i).closest('div')!.parentElement!)
      ).toContain('var(--mui-palette-action2-fieldBg)');
    });
  });
});
