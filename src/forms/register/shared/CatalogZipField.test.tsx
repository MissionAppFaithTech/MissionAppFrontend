import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CatalogZipField from './CatalogZipField';

describe('CatalogZipField', () => {
  it('searches the address once the CEP is complete', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    const { rerender } = render(
      <CatalogZipField
        id="zip"
        value="01310"
        onChange={vi.fn()}
        onSearch={onSearch}
        status="idle"
      />
    );

    const search = screen.getByRole('button', { name: 'Buscar endereço pelo CEP' });
    expect(search).toBeDisabled();

    rerender(
      <CatalogZipField
        id="zip"
        value="01310-100"
        onChange={vi.fn()}
        onSearch={onSearch}
        status="idle"
      />
    );
    await user.click(search);

    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('shows the lookup in progress and blocks a second search meanwhile', () => {
    render(
      <CatalogZipField
        id="zip"
        value="01310-100"
        onChange={vi.fn()}
        onSearch={vi.fn()}
        status="checking"
        helperText="Buscando endereço…"
      />
    );

    expect(screen.getByRole('button', { name: 'Buscar endereço pelo CEP' })).toBeDisabled();
    expect(screen.getByRole('progressbar', { hidden: true })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Buscando endereço…');
  });

  it('marks the field invalid when the CEP is not found', () => {
    render(
      <CatalogZipField
        id="zip"
        value="00000-000"
        onChange={vi.fn()}
        onSearch={vi.fn()}
        status="notFound"
        helperText="CEP não encontrado"
      />
    );

    expect(screen.getByRole('textbox', { name: 'CEP ou código postal' })).toHaveAttribute(
      'aria-invalid',
      'true'
    );
  });

  it('hands every typed character to the form', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <CatalogZipField id="zip" value="" onChange={onChange} onSearch={vi.fn()} status="idle" />
    );

    await user.type(screen.getByRole('textbox', { name: 'CEP ou código postal' }), '0');

    expect(onChange).toHaveBeenCalledWith('0');
  });
});
