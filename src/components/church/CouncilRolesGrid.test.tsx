import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import { COUNCIL_ROLES } from './churchGuideData';
import CouncilRolesGrid from './CouncilRolesGrid';

describe('CouncilRolesGrid', () => {
  it.each(['light', 'dark'] as const)(
    'presents the five council roles with badge and description (%s)',
    (mode) => {
      renderInColorScheme(<CouncilRolesGrid />, mode);

      const region = screen.getByRole('region', {
        name: 'Estrutura e Atribuições do Conselho Missionário (5 Funções Essenciais)',
      });
      expect(
        within(region)
          .getAllByRole('heading', { level: 3 })
          .map((heading) => heading.textContent)
      ).toEqual(COUNCIL_ROLES.map((role) => role.title));
      for (const role of COUNCIL_ROLES) {
        expect(within(region).getByText(role.roleBadge)).toBeInTheDocument();
        expect(within(region).getByText(role.description)).toBeInTheDocument();
      }
    }
  );
});
