import { describe, expect, it } from 'vitest';
import { catalogItemsFrom, createdItemFrom } from './catalog';

describe('catalogItemsFrom', () => {
  it('reads the named collection inside the data envelope', () => {
    expect(
      catalogItemsFrom(
        { data: { missionaryAgencies: [{ id: 'a1', name: 'JOCUM', city: 'Curitiba' }] } },
        'missionaryAgencies'
      )
    ).toEqual([{ id: 'a1', name: 'JOCUM' }]);
  });

  it('reads a bare list, with or without the envelope', () => {
    const list = [{ id: 'c1', name: 'Igreja Batista' }];
    expect(catalogItemsFrom({ data: list }, 'faithCommunities')).toEqual(list);
    expect(catalogItemsFrom(list, 'faithCommunities')).toEqual(list);
  });

  it('skips items without a string id and name', () => {
    expect(
      catalogItemsFrom(
        [
          null,
          'JOCUM',
          { id: 1, name: 'Numérica' },
          { id: 'a2' },
          { name: 'Sem id' },
          { id: '', name: 'Vazia' },
          { id: 'a3', name: 'Válida' },
        ],
        'missionaryAgencies'
      )
    ).toEqual([{ id: 'a3', name: 'Válida' }]);
  });

  it.each([
    ['null', null],
    ['a string', 'oops'],
    ['an object without the collection', { data: { other: [] } }],
    ['a collection that is not a list', { faithCommunities: { id: 'c1' } }],
  ])('answers no items for %s', (_label, payload) => {
    expect(catalogItemsFrom(payload, 'faithCommunities')).toEqual([]);
  });
});

describe('createdItemFrom', () => {
  it('reads the created resource inside the data envelope', () => {
    expect(
      createdItemFrom(
        { data: { faithCommunity: { id: 'c9', name: 'Igreja Nova', city: 'Niterói' } } },
        'faithCommunity'
      )
    ).toEqual({ id: 'c9', name: 'Igreja Nova' });
  });

  it('reads a resource that comes without the named key', () => {
    expect(createdItemFrom({ data: { id: 'a9', name: 'Nova Agência' } }, 'agency')).toEqual({
      id: 'a9',
      name: 'Nova Agência',
    });
    expect(createdItemFrom({ id: 'a8', name: 'Outra Agência' }, 'agency')).toEqual({
      id: 'a8',
      name: 'Outra Agência',
    });
  });

  it.each([
    ['null', null],
    ['a resource without a name', { data: { agency: { id: 'a1' } } }],
    ['a resource without an id', { agency: { name: 'JOCUM' } }],
    ['a resource that is not an object', { data: { agency: 'a1' } }],
    ['non-string fields', { id: 1, name: 2 }],
  ])('rejects %s as an invalid answer', (_label, payload) => {
    expect(() => createdItemFrom(payload, 'agency')).toThrow(
      'Resposta inválida ao cadastrar o item'
    );
  });
});
