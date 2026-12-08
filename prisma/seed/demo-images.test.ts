import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { placeholderImage, wrapWords } from './demo-images';

describe('wrapWords', () => {
  it('fills lines up to the limit without splitting words', () => {
    expect(wrapWords('E-book Resep Kopi Susu Kekinian', 16)).toEqual([
      'E-book Resep',
      'Kopi Susu',
      'Kekinian',
    ]);
  });

  it('keeps a word longer than the limit on its own line', () => {
    expect(wrapWords('Kertas Filter V60 (100 lembar)', 6)).toEqual([
      'Kertas',
      'Filter',
      'V60',
      '(100',
      'lembar)',
    ]);
  });
});

describe('placeholderImage', () => {
  it('renders a 1280 px square PNG, even with characters that need escaping in SVG', async () => {
    const png = await placeholderImage('Teh & "Kopi" <Spesial>', '#6f4e37');

    const { format, width, height } = await sharp(png).metadata();
    expect({ format, width, height }).toEqual({ format: 'png', width: 1280, height: 1280 });
  });
});
