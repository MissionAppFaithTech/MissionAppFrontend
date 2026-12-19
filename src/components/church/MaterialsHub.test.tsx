import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import { REFERENCE_INSTITUTIONS } from './churchGuideData';
import MaterialsHub from './MaterialsHub';

const institutionHeadings = () =>
  screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

describe('MaterialsHub', () => {
  describe.each(['light', 'dark'] as const)('in the %s color scheme', (mode) => {
    it('shows every institution with its resources and external links', () => {
      renderInColorScheme(<MaterialsHub />, mode);

      expect(
        screen.getByRole('heading', {
          level: 2,
          name: 'Hub de Instituições, Links e Materiais de Referência',
        })
      ).toBeInTheDocument();
      expect(institutionHeadings()).toEqual(REFERENCE_INSTITUTIONS.map((inst) => inst.shortName));
      for (const inst of REFERENCE_INSTITUTIONS) {
        expect(screen.getByRole('img', { name: `Logotipo da ${inst.name}` })).toHaveAttribute(
          'src',
          inst.logoUrl
        );
        for (const link of inst.links) {
          const anchor = screen.getByRole('link', { name: `${link.label} (abre em nova aba)` });
          expect(anchor).toHaveAttribute('href', link.url);
          expect(anchor).toHaveAttribute('target', '_blank');
        }
      }
    });

    it('filters by category and marks the chosen filter as pressed', async () => {
      const user = userEvent.setup();
      renderInColorScheme(<MaterialsHub />, mode);
      const filters = screen.getByRole('group', { name: 'Filtrar materiais por categoria' });

      expect(within(filters).getByRole('button', { name: 'Todos' })).toHaveAttribute(
        'aria-pressed',
        'true'
      );

      const capacitation = within(filters).getByRole('button', { name: 'Capacitação' });
      await user.click(capacitation);

      expect(capacitation).toHaveAttribute('aria-pressed', 'true');
      expect(within(filters).getByRole('button', { name: 'Todos' })).toHaveAttribute(
        'aria-pressed',
        'false'
      );
      expect(institutionHeadings()).toEqual(
        REFERENCE_INSTITUTIONS.filter((inst) => inst.categories.includes('Capacitação')).map(
          (inst) => inst.shortName
        )
      );
    });
  });
});
