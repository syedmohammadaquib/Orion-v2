import { describe, expect, it } from 'vitest';
import { inlineLocalAssets } from '../../components/ide/preview-assets';

describe('inlineLocalAssets', () => {
  it('prevents 404s for missing local background and image files', () => {
    const html = `
      <style>.hero { background-image: url("/images/hero-bg.jpg"); }</style>
      <img src="/images/cake.jpg" alt="Cake">
    `;

    const result = inlineLocalAssets(html, {});

    expect(result).not.toContain('/images/hero-bg.jpg');
    expect(result).not.toContain('/images/cake.jpg');
    expect(result).toContain('background-image: none');
    expect(result).toContain('data:image/svg+xml');
  });

  it('inlines existing stylesheets, scripts, and SVG images', () => {
    const vfs = {
      'styles.css': { content: '.hero { color: red; }', language: 'css' },
      'script.js': { content: 'window.ready = true;', language: 'javascript' },
      'images/cake.svg': {
        content: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>',
        language: 'xml',
      },
    };
    const html = `
      <link rel="stylesheet" href="/styles.css">
      <script src="/script.js"></script>
      <img src="/images/cake.svg" alt="Cake">
    `;

    const result = inlineLocalAssets(html, vfs);

    expect(result).toContain('.hero { color: red; }');
    expect(result).toContain('window.ready = true;');
    expect(result).toContain('data:image/svg+xml');
    expect(result).not.toContain('src="/images/cake.svg"');
  });

  it('inlines nested project assets regardless of stylesheet attribute order', () => {
    const vfs = {
      'assets/css/styles.css': {
        content: 'body { color: rebeccapurple; }',
        language: 'css',
      },
      'assets/js/main.js': {
        content: 'document.documentElement.dataset.ready = "true";',
        language: 'javascript',
      },
    };
    const html = `
      <link href="assets/css/styles.css" rel="stylesheet">
      <script defer src="assets/js/main.js"></script>
    `;

    const result = inlineLocalAssets(html, vfs);

    expect(result).toContain('body { color: rebeccapurple; }');
    expect(result).toContain('document.documentElement.dataset.ready = "true";');
    expect(result).not.toContain('href="assets/css/styles.css"');
    expect(result).not.toContain('src="assets/js/main.js"');
  });

  it('includes project CSS and JavaScript when the HTML does not link them', () => {
    const vfs = {
      'assets/css/styles.css': {
        content: 'body { background: lavender; }',
        language: 'css',
      },
      'assets/js/main.js': {
        content: 'document.body.dataset.ready = "true";',
        language: 'javascript',
      },
    };
    const html = '<html><head></head><body><main>Hello</main></body></html>';

    const result = inlineLocalAssets(html, vfs);

    expect(result).toContain('<style data-orion-inlined="assets/css/styles.css">');
    expect(result).toContain('body { background: lavender; }');
    expect(result).toContain('<script data-orion-inlined="assets/js/main.js">');
    expect(result).toContain('document.body.dataset.ready = "true";');
  });

  it('leaves remote image URLs intact', () => {
    const html = '<img src="https://images.example.test/cake.jpg" alt="Cake">';

    expect(inlineLocalAssets(html, {})).toBe(html);
  });
});
