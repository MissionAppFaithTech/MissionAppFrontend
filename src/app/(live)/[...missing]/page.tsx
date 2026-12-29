import { notFound } from 'next/navigation';

/** Unknown addresses: with two root layouts, Next.js needs a page to know which one to use. */
export default function MissingPage() {
  notFound();
}
