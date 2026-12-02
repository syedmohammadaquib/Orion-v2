const UNSPLASH_API_ORIGIN = 'https://api.unsplash.com';
const UNSPLASH_IMAGE_HOST = 'images.unsplash.com';
const MAX_IMAGES_PER_PROJECT = 6;
const MAX_IMAGE_BYTES = 350_000;

const CREDIT_STYLES = `
.orion-unsplash-credits {
  max-width: 1200px;
  margin: 2rem auto 1rem;
  padding: 1rem 1.5rem;
  border-top: 1px solid rgba(100, 116, 139, 0.2);
  color: #64748b;
  font-size: 0.75rem;
  line-height: 1.6;
}
.orion-unsplash-credits ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 1rem;
  margin: 0.5rem 0 0;
  padding: 0;
  list-style: none;
}
.orion-unsplash-credits a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}
`;

interface UnsplashPhoto {
  id: string;
  imageUrl: string;
  fallbackImageUrl: string;
  photoUrl: string;
  photographer: string;
  photographerUrl: string;
  downloadLocation: string;
  alt: string;
}

export interface DownloadedUnsplashImage {
  path: string;
  content: string;
  language: 'image';
}

export interface UnsplashEnrichmentResult {
  html: string;
  warnings: string[];
  photosAdded: number;
  images: DownloadedUnsplashImage[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getAttribute(tag: string, name: string): string | null {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'),
  );
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function withAttributionParams(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (
      url.protocol !== 'https:' ||
      (url.hostname !== 'unsplash.com' && !url.hostname.endsWith('.unsplash.com'))
    ) {
      return null;
    }
    url.searchParams.set('utm_source', 'orion');
    url.searchParams.set('utm_medium', 'referral');
    return url.toString();
  } catch {
    return null;
  }
}

function parsePhoto(value: unknown): UnsplashPhoto | null {
  if (
    !isRecord(value) ||
    !isRecord(value.urls) ||
    !isRecord(value.user) ||
    !isRecord(value.user.links) ||
    !isRecord(value.links)
  ) {
    return null;
  }

  const imageUrl = value.urls.small;
  const fallbackImageUrl = value.urls.thumb;
  const photoUrl = value.links.html;
  const photographerUrl = value.user.links.html;
  const downloadLocation = value.links.download_location;
  const id = value.id;
  const photographer = value.user.name;

  if (
    typeof id !== 'string' ||
    !/^[a-zA-Z0-9_-]+$/.test(id) ||
    typeof photographer !== 'string' ||
    typeof imageUrl !== 'string' ||
    typeof fallbackImageUrl !== 'string' ||
    typeof photoUrl !== 'string' ||
    typeof photographerUrl !== 'string' ||
    typeof downloadLocation !== 'string'
  ) {
    return null;
  }

  try {
    const image = new URL(imageUrl);
    const fallbackImage = new URL(fallbackImageUrl);
    const download = new URL(downloadLocation);
    if (
      image.protocol !== 'https:' ||
      image.hostname !== UNSPLASH_IMAGE_HOST ||
      fallbackImage.protocol !== 'https:' ||
      fallbackImage.hostname !== UNSPLASH_IMAGE_HOST ||
      download.origin !== UNSPLASH_API_ORIGIN ||
      !/^\/photos\/[^/]+\/download$/.test(download.pathname)
    ) {
      return null;
    }
  } catch {
    return null;
  }

  const attributedPhotoUrl = withAttributionParams(photoUrl);
  const attributedPhotographerUrl = withAttributionParams(photographerUrl);
  if (!attributedPhotoUrl || !attributedPhotographerUrl) return null;

  return {
    id,
    imageUrl,
    fallbackImageUrl,
    photoUrl: attributedPhotoUrl,
    photographer,
    photographerUrl: attributedPhotographerUrl,
    downloadLocation,
    alt:
      typeof value.alt_description === 'string' && value.alt_description.trim()
        ? value.alt_description.trim()
        : photographer,
  };
}

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/avif': 'avif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

class ImageTooLargeError extends Error {}

async function fetchImageVariant(
  url: string,
  fetchImpl: typeof fetch,
): Promise<{ data: Uint8Array; extension: string }> {
  const response = await fetchImpl(url, {
    headers: { Accept: 'image/avif,image/webp,image/jpeg,image/png' },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Image download returned HTTP ${response.status}`);

  const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const extension = contentType ? IMAGE_EXTENSIONS[contentType] : undefined;
  if (!extension) throw new Error('Unsplash returned an unsupported image format');

  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
    throw new ImageTooLargeError('Image exceeds the preview asset size limit');
  }
  if (!response.body) throw new Error('Unsplash returned an empty image response');

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_IMAGE_BYTES) {
        await reader.cancel();
        throw new ImageTooLargeError('Image exceeds the preview asset size limit');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (totalBytes === 0) throw new Error('Unsplash returned an empty image response');

  const data = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { data, extension };
}

async function downloadPhoto(
  photo: UnsplashPhoto,
  fetchImpl: typeof fetch,
): Promise<DownloadedUnsplashImage> {
  let downloaded: { data: Uint8Array; extension: string };
  try {
    downloaded = await fetchImageVariant(photo.imageUrl, fetchImpl);
  } catch (error) {
    if (!(error instanceof ImageTooLargeError)) throw error;
    downloaded = await fetchImageVariant(photo.fallbackImageUrl, fetchImpl);
  }

  const mimeType = `image/${downloaded.extension === 'jpg' ? 'jpeg' : downloaded.extension}`;
  const base64 = Buffer.from(downloaded.data).toString('base64');
  return {
    path: `assets/images/unsplash-${photo.id}.${downloaded.extension}`,
    content: `data:${mimeType};base64,${base64}`,
    language: 'image',
  };
}

async function searchPhoto(
  query: string,
  accessKey: string,
  fetchImpl: typeof fetch,
): Promise<UnsplashPhoto | null> {
  const url = new URL('/search/photos', UNSPLASH_API_ORIGIN);
  url.searchParams.set('query', query);
  url.searchParams.set('per_page', '1');
  url.searchParams.set('orientation', 'landscape');

  const response = await fetchImpl(url, {
    headers: {
      Authorization: `Client-ID ${accessKey}`,
      'Accept-Version': 'v1',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Unsplash search returned HTTP ${response.status}`);

  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.results)) {
    throw new Error('Unsplash returned an invalid search response');
  }

  return data.results.length > 0 ? parsePhoto(data.results[0]) : null;
}

async function trackPhotoUse(
  downloadLocation: string,
  accessKey: string,
  fetchImpl: typeof fetch,
): Promise<void> {
  const response = await fetchImpl(downloadLocation, {
    headers: {
      Authorization: `Client-ID ${accessKey}`,
      'Accept-Version': 'v1',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`Unsplash download event returned HTTP ${response.status}`);
  }
}

function replaceImageSource(tag: string, localPath: string): string {
  let updated = tag.replace(/\s+srcset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '');
  const hasSource = /\bsrc\s*=/.test(updated);
  if (!hasSource) {
    updated = updated.replace(/\/?>$/, (closeTag) => ` src="${escapeHtml(localPath)}"${closeTag}`);
  } else {
    updated = updated.replace(
      /(\bsrc\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)/i,
      (_match, prefix: string) => `${prefix}"${escapeHtml(localPath)}"`,
    );
  }
  if (!/\bloading\s*=/.test(updated)) {
    updated = updated.replace(/\/?>$/, (closeTag) => ` loading="lazy"${closeTag}`);
  }
  return updated;
}

function insertBeforeClosingTag(html: string, tag: string, content: string): string {
  const closingTag = new RegExp(`</${tag}\\s*>`, 'i');
  return closingTag.test(html)
    ? html.replace(closingTag, `${content}\n</${tag}>`)
    : `${html}\n${content}`;
}

export async function embedUnsplashImages(
  html: string,
  accessKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UnsplashEnrichmentResult> {
  const imageTags = Array.from(html.matchAll(/<img\b[^>]*>/gi), (match) => match[0]);
  if (imageTags.length === 0) return { html, warnings: [], photosAdded: 0, images: [] };

  const warnings: string[] = [];
  const queryByTag = new Map<string, string>();
  const uniqueQueries = new Set<string>();

  for (const tag of imageTags) {
    const query = getAttribute(tag, 'alt')?.trim();
    if (!query) continue;
    queryByTag.set(tag, query);
    uniqueQueries.add(query);
  }

  const photosByQuery = new Map<string, UnsplashPhoto>();
  const imagesByQuery = new Map<string, DownloadedUnsplashImage>();
  const selectedQueries = Array.from(uniqueQueries).slice(0, MAX_IMAGES_PER_PROJECT);
  if (uniqueQueries.size > MAX_IMAGES_PER_PROJECT) {
    warnings.push(
      `Unsplash image search is limited to ${MAX_IMAGES_PER_PROJECT} distinct images per project; remaining images were left unchanged.`,
    );
  }

  for (const query of selectedQueries) {
    try {
      const photo = await searchPhoto(query, accessKey, fetchImpl);
      if (!photo) {
        warnings.push(`Unsplash returned no image for "${query}".`);
        continue;
      }

      const image = await downloadPhoto(photo, fetchImpl);
      try {
        await trackPhotoUse(photo.downloadLocation, accessKey, fetchImpl);
      } catch {
        warnings.push(`Could not record Unsplash's download event for "${query}".`);
      }
      photosByQuery.set(query, photo);
      imagesByQuery.set(query, image);
    } catch (error) {
      warnings.push(
        `Unsplash search failed for "${query}": ${
          error instanceof Error ? error.message : 'Unknown error'
        }.`,
      );
    }
  }

  if (photosByQuery.size === 0) {
    return { html, warnings, photosAdded: 0, images: [] };
  }

  const credits = new Map<string, UnsplashPhoto>();
  const rewrittenHtml = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const query = queryByTag.get(tag);
    const photo = query ? photosByQuery.get(query) : undefined;
    const image = query ? imagesByQuery.get(query) : undefined;
    if (!photo || !image) return tag;
    credits.set(photo.id, photo);
    return replaceImageSource(tag, image.path);
  });
  const offlineHtml = rewrittenHtml.replace(
    /<picture\b[^>]*>[\s\S]*?<\/picture>/gi,
    (picture) => picture.replace(/<source\b[^>]*>/gi, ''),
  );

  const creditMarkup = `<aside class="orion-unsplash-credits" aria-label="Photo credits">
  <strong>Photo credits</strong>
  <ul>${Array.from(credits.values())
    .map(
      (photo) =>
        `<li><a href="${escapeHtml(photo.photoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(photo.alt)}</a> by <a href="${escapeHtml(photo.photographerUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(photo.photographer)}</a> on <a href="https://unsplash.com/?utm_source=orion&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">Unsplash</a></li>`,
    )
    .join('')}</ul>
</aside>`;
  const styleTag = `<style data-orion-unsplash-credits>${CREDIT_STYLES}</style>`;
  const withStyles = /<\/head\s*>/i.test(offlineHtml)
    ? offlineHtml.replace(/<\/head\s*>/i, `${styleTag}\n</head>`)
    : `${styleTag}\n${offlineHtml}`;

  return {
    html: insertBeforeClosingTag(withStyles, 'body', creditMarkup),
    warnings,
    photosAdded: credits.size,
    images: Array.from(
      new Map(Array.from(imagesByQuery.values(), (image) => [image.path, image])).values(),
    ),
  };
}
