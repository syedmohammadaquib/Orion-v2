import type JSZip from 'jszip';

interface ArchiveFile {
  content: string;
  language?: string;
}

export function addVfsFilesToZip(zip: JSZip, vfs: Record<string, ArchiveFile>): void {
  for (const [filePath, file] of Object.entries(vfs)) {
    const imageData = file.content.match(
      /^data:image\/(?:avif|jpeg|png|webp);base64,([A-Za-z0-9+/]*={0,2})$/i,
    );
    if (file.language === 'image' && imageData) {
      zip.file(filePath.replace(/^\//, ''), imageData[1], { base64: true });
    } else {
      zip.file(filePath.replace(/^\//, ''), file.content);
    }
  }
}
