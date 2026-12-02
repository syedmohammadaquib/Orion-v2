type PreviewFile = { content: string; language: string };

const MISSING_IMAGE_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#f4eee8"/><stop offset="1" stop-color="#e7ddd3"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/></svg>',
)}`;

function normalizeVfsPath(path: string): string {
  return path.replace(/^\.?\//, '').replace(/\\/g, '/');
}

function findVfsFile(
  vfs: Record<string, PreviewFile>,
  href: string,
): [string, PreviewFile] | null {
  const cleaned = normalizeVfsPath(href.split('?')[0].split('#')[0]);
  if (vfs[cleaned]) return [cleaned, vfs[cleaned]];
  return (
    Object.entries(vfs).find(
      ([path]) => path === cleaned || path.endsWith(`/${cleaned}`) || path.endsWith(cleaned),
    ) ?? null
  );
}

function localImageDataUrl(path: string, content: string): string {
  const trimmed = content.trim();
  if (/^data:image\//i.test(trimmed)) return trimmed;

  const extension = path.split(/[?#]/)[0].split('.').pop()?.toLowerCase();
  if (extension === 'svg' && /<svg[\s>]/i.test(trimmed)) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
  }

  const mimeTypes: Record<string, string> = {
    avif: 'image/avif',
    gif: 'image/gif',
    jpeg: 'image/jpeg',
    jpg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  };
  const mimeType = extension ? mimeTypes[extension] : undefined;
  const base64 = trimmed.replace(/\s/g, '');
  if (mimeType && /^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return `data:${mimeType};base64,${base64}`;
  }

  return MISSING_IMAGE_DATA_URL;
}

function isExternalAsset(href: string): boolean {
  return /^(?:https?:)?\/\//i.test(href) || /^(?:data|blob):/i.test(href) || href.startsWith('#');
}

function inlineMissingPreviewImages(
  html: string,
  vfs: Record<string, PreviewFile>,
): string {
  let out = html.replace(
    /(<img\b[^>]*?\bsrc=["'])([^"']+)(["'][^>]*>)/gi,
    (full, before: string, href: string, after: string) => {
      if (isExternalAsset(href)) return full;
      const file = findVfsFile(vfs, href);
      const image = file ? localImageDataUrl(file[0], file[1].content) : MISSING_IMAGE_DATA_URL;
      return `${before}${image}${after}`;
    },
  );

  out = out.replace(
    /url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi,
    (full, _quote: string, quotedHref: string, bareHref: string) => {
      const href = (quotedHref ?? bareHref).trim();
      if (isExternalAsset(href) || !/\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/i.test(href)) {
        return full;
      }

      const file = findVfsFile(vfs, href);
      if (!file) return 'none';
      return `url("${localImageDataUrl(file[0], file[1].content)}")`;
    },
  );

  return out;
}

export function inlineLocalAssets(html: string, vfs: Record<string, PreviewFile>): string {
  let out = html.replace(
    /<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["'][^>]*>/gi,
    (full, href: string) => {
      if (isExternalAsset(href)) return full;
      const file = findVfsFile(vfs, href);
      if (!file) return `<!-- missing stylesheet: ${href} -->`;
      return `<style data-orion-inlined="${href}">\n${file[1].content}\n</style>`;
    },
  );

  out = out.replace(
    /<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (full, pre: string, src: string, post: string) => {
      if (isExternalAsset(src)) return full;
      const file = findVfsFile(vfs, src);
      if (!file) return `<!-- missing script: ${src} -->`;
      return `<script${pre}${post} data-orion-inlined="${src}">\n${file[1].content}\n</script>`;
    },
  );

  return inlineMissingPreviewImages(out, vfs);
}
