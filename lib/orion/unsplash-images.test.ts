import { describe, expect, it, vi } from 'vitest';
import { embedUnsplashImages } from './unsplash-images';

const photo = {
  id: 'photo-1',
  alt_description: 'Laptop on a desk',
  urls: {
    small: 'https://images.unsplash.com/photo-1?ixid=test',
    thumb: 'https://images.unsplash.com/photo-1?ixid=test&width=200',
  },
  user: {
    name: 'A Photographer',
    links: {
      html: 'https://unsplash.com/@a-photographer',
    },
  },
  links: {
    html: 'https://unsplash.com/photos/photo-1',
    download_location: 'https://api.unsplash.com/photos/photo-1/download?ixid=test',
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('embedUnsplashImages', () => {
  it('stores downloaded images locally, records use, and adds attribution', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).includes('/search/photos')) {
        return jsonResponse({ results: [photo] });
      }
      if (String(input).includes('/download?')) {
        return jsonResponse({ url: 'https://images.unsplash.com/photo-1?ixid=test' });
      }
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
        headers: { 'Content-Type': 'image/jpeg' },
      });
    });

    const result = await embedUnsplashImages(
      '<html><head></head><body><img src="https://source.unsplash.com/400x300/?laptop" alt="Laptop"></body></html>',
      'access-key',
      fetchMock,
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0].toString()).toContain('/search/photos?');
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('Authorization')).toBe(
      'Client-ID access-key',
    );
    expect(fetchMock.mock.calls[1][0].toString()).toBe(photo.urls.small);
    expect(
      new Headers(fetchMock.mock.calls[1][1]?.headers).get('Authorization'),
    ).toBeNull();
    expect(fetchMock.mock.calls[2][0].toString()).toBe(photo.links.download_location);
    expect(result.html).toContain('src="assets/images/unsplash-photo-1.jpg"');
    expect(result.html).not.toContain('https://images.unsplash.com/photo-1?ixid=test');
    expect(result.html).toContain('Photo credits');
    expect(result.html).toContain('A Photographer');
    expect(result.html).toContain('utm_source=orion&amp;utm_medium=referral');
    expect(result.photosAdded).toBe(1);
    expect(result.images).toEqual([
      {
        path: 'assets/images/unsplash-photo-1.jpg',
        content: 'data:image/jpeg;base64,/9j/2Q==',
        language: 'image',
      },
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('does not make API requests when the page has no images', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    const result = await embedUnsplashImages('<html><body><h1>Hello</h1></body></html>', 'key', fetchMock);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.photosAdded).toBe(0);
    expect(result.warnings).toEqual([]);
    expect(result.images).toEqual([]);
  });

  it('reports search failures and preserves the generated image source', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ error: 'invalid key' }, 401),
    );
    const html = '<img src="/images/laptop.jpg" alt="Laptop">';

    const result = await embedUnsplashImages(html, 'invalid-key', fetchMock);

    expect(result.html).toBe(html);
    expect(result.photosAdded).toBe(0);
    expect(result.warnings).toContain('Unsplash search failed for "Laptop": Unsplash search returned HTTP 401.');
  });

  it('does not store oversized image responses', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).includes('/search/photos')) {
        return jsonResponse({ results: [photo] });
      }
      if (String(input).includes('/download?')) {
        return jsonResponse({});
      }
      return new Response(new Uint8Array(350_001), {
        headers: { 'Content-Type': 'image/jpeg' },
      });
    });

    const html = '<img src="/images/laptop.jpg" alt="Laptop">';
    const result = await embedUnsplashImages(html, 'key', fetchMock);

    expect(result.html).toBe(html);
    expect(result.images).toEqual([]);
    expect(result.photosAdded).toBe(0);
    expect(result.warnings[0]).toContain('Image exceeds the preview asset size limit');
  });

  it('rejects unsupported image media types', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).includes('/search/photos')) {
        return jsonResponse({ results: [photo] });
      }
      return new Response('<svg/>', {
        headers: { 'Content-Type': 'image/svg+xml' },
      });
    });

    const html = '<img src="/images/laptop.jpg" alt="Laptop">';
    const result = await embedUnsplashImages(html, 'key', fetchMock);

    expect(result.html).toBe(html);
    expect(result.images).toEqual([]);
    expect(result.warnings[0]).toContain('unsupported image format');
  });
});
