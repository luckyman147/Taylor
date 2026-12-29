import { describe, expect, it } from 'vitest';
import { onlyBlankPointsPruned, stripBlankPoints } from '@/lib/utils/blank-points';

describe('stripBlankPoints', () => {
  it('removes blank rows and their aligned styles, keeping real ones', () => {
    const data = {
      personalProjects: [
        {
          id: 1,
          description: ['Built X', '', '<b></b>', '  ', 'Shipped Y'],
          descriptionStyles: ['bullet', 'bullet', 'plain', 'bullet', 'plain'],
        },
      ],
    };
    expect(stripBlankPoints(data).personalProjects[0]).toEqual({
      id: 1,
      description: ['Built X', 'Shipped Y'],
      descriptionStyles: ['bullet', 'plain'],
    });
  });

  it('does not mutate its input', () => {
    const data = { description: ['a', ''] };
    stripBlankPoints(data);
    expect(data.description).toEqual(['a', '']);
  });
});

describe('onlyBlankPointsPruned', () => {
  const saved = {
    items: [{ id: 1, description: ['a', ''], descriptionStyles: ['bullet', 'bullet'] }],
  };

  it('is true when the server only pruned the blank row', () => {
    const canonical = { items: [{ id: 1, description: ['a'], descriptionStyles: ['bullet'] }] };
    expect(onlyBlankPointsPruned(saved, canonical)).toBe(true);
  });

  it('is false when the server changed anything else', () => {
    const canonical = { items: [{ id: 2, description: ['a'], descriptionStyles: ['bullet'] }] };
    expect(onlyBlankPointsPruned(saved, canonical)).toBe(false);
  });
});
