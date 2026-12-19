import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ExampleDataBadge from './ExampleDataBadge';

describe('ExampleDataBadge', () => {
  it('shows a visible text label, not only color', () => {
    render(<ExampleDataBadge />);
    expect(screen.getByText('Dados de exemplo')).toBeInTheDocument();
  });

  it('describes what is placeholder data to screen readers', () => {
    render(<ExampleDataBadge subject="estatísticas do perfil" />);
    // Real text, not an aria-label that screen readers ignore on a plain div.
    expect(
      screen.getByText((_, element) =>
        element?.classList.contains('MuiChip-label')
          ? element.textContent === 'Dados de exemplo: estatísticas do perfil ainda não disponíveis'
          : false
      )
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/dados de exemplo/i)).not.toBeInTheDocument();
  });
});

describe('ExampleDataBadge – caller styles', () => {
  it('applies a single sx object from the caller', () => {
    render(<ExampleDataBadge sx={{ mt: 2 }} />);

    expect(screen.getByText('Dados de exemplo').closest('.MuiChip-root')).toHaveStyle({
      marginTop: '16px',
    });
  });

  it('applies every entry of an sx array from the caller', () => {
    render(<ExampleDataBadge sx={[{ mt: 2 }, { ml: 1 }]} />);

    expect(screen.getByText('Dados de exemplo').closest('.MuiChip-root')).toHaveStyle({
      marginTop: '16px',
      marginLeft: '8px',
    });
  });
});
