import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockSavedPosts } from '@/mocks/profile';
import SupporterSavedPostsPage, { metadata } from './page';

describe('supporter saved posts route (/profile/supporter/saved-posts)', () => {
  it('lists the posts the supporter saved', () => {
    render(<SupporterSavedPostsPage />);

    for (const post of mockSavedPosts) {
      expect(screen.getByText(post.content)).toBeInTheDocument();
    }
  });

  it('is kept out of search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
