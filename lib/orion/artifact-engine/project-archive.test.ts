import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { addVfsFilesToZip } from './project-archive';

describe('addVfsFilesToZip', () => {
  it('writes embedded image data as binary and keeps text files intact', async () => {
    const zip = new JSZip();
    addVfsFilesToZip(zip, {
      'assets/images/photo.jpg': {
        content: 'data:image/jpeg;base64,/9j/2Q==',
        language: 'image',
      },
      'index.html': {
        content: '<img src="assets/images/photo.jpg">',
        language: 'html',
      },
    });

    const archive = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }));
    const image = archive.file('assets/images/photo.jpg');
    const html = archive.file('index.html');

    expect(image).not.toBeNull();
    expect(html).not.toBeNull();
    if (!image || !html) throw new Error('Expected files in the exported archive');
    expect(await image.async('base64')).toBe('/9j/2Q==');
    expect(await html.async('string')).toBe('<img src="assets/images/photo.jpg">');
  });
});
