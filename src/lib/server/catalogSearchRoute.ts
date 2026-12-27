import { NextResponse } from 'next/server';
import { bffErrorResponse } from '@/lib/api/bff';
import {
  CATALOG_SEARCH_LIMIT,
  CATALOG_SEARCH_MAX_LENGTH,
  CATALOG_SEARCH_MIN_LENGTH,
  normalizeCatalogTerm,
} from '@/lib/catalog/search';
import { searchCatalogCached } from '@/lib/server/catalogSearch';
import type { CatalogKind } from '@/lib/query/keys';

const MAX_LIMIT = 20;

function pageSize(raw: string | null): number {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 ? Math.min(value, MAX_LIMIT) : CATALOG_SEARCH_LIMIT;
}

/**
 * `GET` of a public catalog search (`?search=…&limit=…`), for the autocomplete:
 * no session needed, so sign-up can search before the account exists.
 *
 * - The term is normalized here (accents, case, spaces) and is the cache key of
 *   {@link searchCatalogCached}, shared by every visitor.
 * - The API limits the searches that miss the cache (backend ADR-0047); a limit
 *   kept in this server's memory would differ between replicas.
 * - Shorter terms answer an empty page without calling the backend.
 */
export function catalogSearchRoute(kind: CatalogKind, fallbackMessage: string) {
  return async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const term = normalizeCatalogTerm(searchParams.get('search') ?? '').slice(
      0,
      CATALOG_SEARCH_MAX_LENGTH
    );
    if (term.length < CATALOG_SEARCH_MIN_LENGTH) {
      return NextResponse.json({ data: [], meta: { hasMore: false } });
    }

    try {
      const result = await searchCatalogCached(kind, term, pageSize(searchParams.get('limit')));
      return NextResponse.json({ data: result.items, meta: { hasMore: result.hasMore } });
    } catch (error) {
      return bffErrorResponse(error, fallbackMessage, `api/${kind} GET`);
    }
  };
}
