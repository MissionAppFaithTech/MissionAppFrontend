import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import { CADENCE_ITEMS } from './churchGuideData';
import MobilizationTimeline from './MobilizationTimeline';

describe('MobilizationTimeline', () => {
  it.each(['light', 'dark'] as const)(
    'walks through the yearly cadence in order, each with its practical action (%s)',
    (mode) => {
      renderInColorScheme(<MobilizationTimeline />, mode);

      const region = screen.getByRole('region', {
        name: 'Plano Prático de Mobilização Anual da Igreja',
      });
      expect(
        within(region)
          .getAllByRole('heading', { level: 3 })
          .map((heading) => heading.textContent)
      ).toEqual(CADENCE_ITEMS.map((item) => item.title));
      for (const item of CADENCE_ITEMS) {
        expect(within(region).getByText(item.period)).toBeInTheDocument();
        expect(within(region).getByText(item.cadenceBadge)).toBeInTheDocument();
        expect(within(region).getByText(item.description)).toBeInTheDocument();
        expect(within(region).getByText(item.actionItem)).toBeInTheDocument();
      }
    }
  );
});
