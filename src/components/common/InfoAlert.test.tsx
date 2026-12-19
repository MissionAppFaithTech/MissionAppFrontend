import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import InfoAlert from './InfoAlert';

describe('InfoAlert', () => {
  it('renders the message as an accessible info alert', () => {
    render(
      <InfoAlert>
        Essas informações serão exibidas publicamente para visitantes e apoiadores.
      </InfoAlert>
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      /essas informações serão exibidas publicamente para visitantes e apoiadores/i
    );
  });
});

describe('InfoAlert – caller styles', () => {
  it('applies every entry of an sx array on top of the info styling', () => {
    render(<InfoAlert sx={[{ mt: 2 }, { mb: 1 }]}>Aviso</InfoAlert>);

    expect(screen.getByRole('alert')).toHaveStyle({ marginTop: '16px', marginBottom: '8px' });
  });
});
