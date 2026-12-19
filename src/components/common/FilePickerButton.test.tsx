import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import FilePickerButton from './FilePickerButton';

const png = () => new File(['x'], 'foto.png', { type: 'image/png' });

describe('FilePickerButton', () => {
  it('is a real button (not a label with role="button") that keyboard users can reach', async () => {
    const user = userEvent.setup();
    render(
      <FilePickerButton accept="image/png" onSelect={vi.fn()} aria-label="Adicionar foto de perfil">
        Adicionar foto
      </FilePickerButton>
    );

    const button = screen.getByRole('button', { name: 'Adicionar foto de perfil' });
    expect(button.tagName).not.toBe('LABEL');
    await user.tab();
    expect(button).toHaveFocus();
  });

  it('opens the picker from the keyboard and hands over the chosen file', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <FilePickerButton accept="image/png" onSelect={onSelect} aria-label="Adicionar foto">
        Adicionar foto
      </FilePickerButton>
    );
    const button = screen.getByRole('button', { name: 'Adicionar foto' });
    const input = button.querySelector('input[type="file"]') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');

    button.focus();
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalledTimes(1);

    await user.upload(input, png());
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
