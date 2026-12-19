import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import FollowedMissionariesSection from './FollowedMissionariesSection';
import { mockFollowedMissionaries } from '@/mocks/profile';

describe('FollowedMissionariesSection', () => {
  it('lists each missionary under the section heading, with the count spelled out', () => {
    render(<FollowedMissionariesSection missionaries={mockFollowedMissionaries} />);
    const [first] = mockFollowedMissionaries;

    expect(screen.getByRole('heading', { level: 3, name: first.displayName })).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent === `${first.location} · ${first.supportersCount} apoiadores`
      )
    ).toBeInTheDocument();
  });
});
