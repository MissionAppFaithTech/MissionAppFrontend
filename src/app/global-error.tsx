'use client';

import { useEffect, useState } from 'react';
import '@/app/globals.css';

type GlobalErrorProps = { error: unknown; retry: () => void };

const BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-full px-6 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current';

/**
 * Last resort, when what broke is around every page: it takes the place of the whole
 * document. The one of Next.js is in English and brings a `<style>` that the content rules
 * refuse (ADR-0011). It uses nothing of the site that could also be broken, only its CSS.
 */
export default function GlobalError({ error, retry }: GlobalErrorProps) {
  // The new document would lose the class of the chosen theme.
  const [theme] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light'
  );
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="pt-BR" className={theme}>
      <body className="bg-(--background) font-sans text-(--foreground)">
        <title>Não foi possível carregar a página | Mission App</title>
        <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-5 px-4 py-12">
          <h1 className="text-2xl font-bold">Não foi possível carregar a página</h1>
          <p role="alert">O servidor não respondeu agora. Tente novamente em alguns instantes.</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => retry()}
              className={`${BUTTON} bg-[#c2410c] text-white`}
            >
              Tentar novamente
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a new document, since this one is broken */}
            <a href="/" className={`${BUTTON} border border-current`}>
              Ir para o início
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
