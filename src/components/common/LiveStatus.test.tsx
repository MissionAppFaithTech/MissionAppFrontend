import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import LiveStatus from './LiveStatus';

describe('LiveStatus', () => {
  it('stays mounted and only changes its text', () => {
    const { rerender } = render(<LiveStatus message={undefined} />);
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();

    rerender(<LiveStatus message="Nome de usuário disponível" />);

    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('Nome de usuário disponível');
  });
});
