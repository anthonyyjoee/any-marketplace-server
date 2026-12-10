import { describe, expect, it } from 'vitest';

import { STORE_PROFILE as store } from '@test/factories/store';

import { escapeHtml, renderEmail } from './emails.layout';

describe('escapeHtml', () => {
  it('escapes what HTML would read as markup', () => {
    expect(escapeHtml(`<b>"Kopi" & 'Teh'</b>`)).toBe(
      '&lt;b&gt;&quot;Kopi&quot; &amp; &#39;Teh&#39;&lt;/b&gt;',
    );
  });
});

describe('renderEmail', () => {
  const email = renderEmail({
    locale: 'id',
    preview: 'Pesanan <INV-1> diterima',
    heading: 'Terima kasih, Budi & Ani',
    body: '<p>Isi</p>',
    action: { label: 'Lihat pesanan', url: 'https://toko.example/id/orders?n=1&x=2' },
    store,
  });

  it('frames the content with the store’s name, logo and contact', () => {
    expect(email).toContain('<html lang="id">');
    expect(email).toContain('Toko Kopi Nusantara');
    expect(email).toContain('Bandung, Indonesia');
    expect(email).toContain('http://localhost:3000/brand/icon.png');
    expect(email).toContain('mailto:halo@toko.example');
    expect(email).toContain('<p>Isi</p>');
    expect(email).toContain('Ada pertanyaan?');
  });

  it('escapes the heading, preview and button', () => {
    expect(email).toContain('Terima kasih, Budi &amp; Ani');
    expect(email).toContain('Pesanan &lt;INV-1&gt; diterima');
    expect(email).toContain('href="https://toko.example/id/orders?n=1&amp;x=2"');
  });

  it('leaves the button out without an action, and speaks English for en', () => {
    const english = renderEmail({ locale: 'en', preview: 'p', heading: 'h', body: '', store });

    expect(english).not.toContain('<a href="https://');
    expect(english).toContain('Questions?');
  });
});
