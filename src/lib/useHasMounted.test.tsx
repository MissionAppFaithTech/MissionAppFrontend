import { renderToString } from 'react-dom/server';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import useHasMounted from './useHasMounted';

function MountProbe() {
  return <p>{useHasMounted() ? 'no navegador' : 'no servidor'}</p>;
}

describe('useHasMounted', () => {
  it('is false while rendering on the server', () => {
    expect(renderToString(<MountProbe />)).toContain('no servidor');
  });

  it('is true once rendered in the browser', () => {
    render(<MountProbe />);

    expect(screen.getByText('no navegador')).toBeInTheDocument();
  });
});
