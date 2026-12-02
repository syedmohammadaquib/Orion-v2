type PreviewFile = { content: string; language: string };

const MISSING_IMAGE_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#f4eee8"/><stop offset="1" stop-color="#e7ddd3"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/></svg>',
)}`;

function normalizeVfsPath(path: string): string {
  return path.replace(/^\.?\//, '').replace(/\\/g, '/');
}

function getHtmlAttribute(tag: string, name: string): string | null {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'),
  );
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? null;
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

function findFallbackAsset(
  vfs: Record<string, PreviewFile>,
  extension: 'css' | 'js',
): [string, PreviewFile] | null {
  const preferredPaths =
    extension === 'css'
      ? ['assets/css/styles.css', 'styles.css', 'style.css']
      : ['assets/js/main.js', 'script.js', 'main.js'];
  for (const path of preferredPaths) {
    if (vfs[path]?.content.trim()) return [path, vfs[path]];
  }

  return (
    Object.entries(vfs).find(
      ([path, file]) => path.toLowerCase().endsWith(`.${extension}`) && file.content.trim(),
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
  let inlinedStylesheet = false;
  let out = html.replace(
    /<link\b[^>]*>/gi,
    (full) => {
      const rel = getHtmlAttribute(full, 'rel');
      const href = getHtmlAttribute(full, 'href');
      if (!rel?.toLowerCase().split(/\s+/).includes('stylesheet') || !href) return full;
      if (isExternalAsset(href)) return full;
      const file = findVfsFile(vfs, href);
      if (!file || !file[1].content.trim()) return `<!-- missing stylesheet: ${href} -->`;
      inlinedStylesheet = true;
      return `<style data-orion-inlined="${href}">\n${file[1].content}\n</style>`;
    },
  );

  if (!inlinedStylesheet) {
    const stylesheet = findFallbackAsset(vfs, 'css');
    if (stylesheet) {
      const styleTag = `<style data-orion-inlined="${stylesheet[0]}">\n${stylesheet[1].content}\n</style>`;
      out = /<\/head>/i.test(out)
        ? out.replace(/<\/head>/i, `${styleTag}\n</head>`)
        : `${styleTag}\n${out}`;
    }
  }

  let inlinedScript = false;
  out = out.replace(
    /<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (full, pre: string, src: string, post: string) => {
      if (isExternalAsset(src)) return full;
      const file = findVfsFile(vfs, src);
      if (!file || !file[1].content.trim()) return `<!-- missing script: ${src} -->`;
      inlinedScript = true;
      return `<script${pre}${post} data-orion-inlined="${src}">\n${file[1].content}\n</script>`;
    },
  );

  if (!inlinedScript) {
    const script = findFallbackAsset(vfs, 'js');
    if (script) {
      const scriptTag = `<script data-orion-inlined="${script[0]}">\n${script[1].content}\n</script>`;
      out = /<\/body>/i.test(out)
        ? out.replace(/<\/body>/i, `${scriptTag}\n</body>`)
        : `${out}\n${scriptTag}`;
    }
  }

  return inlineMissingPreviewImages(out, vfs);
}
