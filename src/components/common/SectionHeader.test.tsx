import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import SectionHeader from './SectionHeader';

describe('SectionHeader', () => {
  it('renders the title as an h2 that a section can point to', () => {
    render(
      <section aria-labelledby="faq-heading">
        <SectionHeader
          eyebrow="Perguntas"
          title="Tudo o que você precisa saber."
          titleId="faq-heading"
        />
      </section>
    );

    expect(
      screen.getByRole('heading', { level: 2, name: 'Tudo o que você precisa saber.' })
    ).toHaveAttribute('id', 'faq-heading');
    expect(
      screen.getByRole('region', { name: 'Tudo o que você precisa saber.' })
    ).toBeInTheDocument();
  });
});
