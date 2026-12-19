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

describe('SectionHeader – alignment', () => {
  it('aligns the eyebrow, title and subtitle to the left without centering the block', () => {
    render(
      <SectionHeader
        eyebrow="Como funciona"
        title="Três passos simples"
        subtitle="Cadastre-se, conecte-se e apoie."
        align="left"
      />
    );

    const stack = screen.getByRole('heading', { level: 2 }).parentElement!;
    expect(stack).toHaveStyle({ textAlign: 'left' });
    expect(stack.style.maxWidth).toBe('');
    expect(screen.getByText('Cadastre-se, conecte-se e apoie.')).toBeInTheDocument();
  });

  it('centers the block within its max width and omits the subtitle when not given', () => {
    render(<SectionHeader eyebrow="Perguntas" title="Dúvidas" maxWidth={600} />);

    const stack = screen.getByRole('heading', { level: 2, name: 'Dúvidas' }).parentElement!;
    expect(stack).toHaveStyle({ textAlign: 'center', maxWidth: '600px' });
    expect(stack.children).toHaveLength(2);
  });
});
