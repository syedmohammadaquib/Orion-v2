'use client';

import { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Code2 } from 'lucide-react';

interface FileNode {
  name: string;
  type: 'file' | 'folder';
  language?: string;
  content?: string;
}

interface CodeEditorProps {
  file: FileNode | null | undefined;
}

/**
 * Lightweight code viewer — Monaco is avoided on purpose.
 * Next.js 16 + Turbopack breaks monaco workers (unhandled ErrorEvent).
 */
export function CodeEditor({ file }: CodeEditorProps) {
  const lines = useMemo(() => {
    if (file?.language === 'image') return [];
    const content = file?.content ?? '';
    return content.length > 0 ? content.split(/\r?\n/) : [''];
  }, [file?.content, file?.language]);
  const imageContent = file?.content ?? '';
  const prefersReducedMotion = useReducedMotion();

  if (!file || file.type === 'folder') {
    return (
      <div className="h-full flex items-center justify-center text-muted-foreground">
        <div className="text-center">
          <p className="text-sm mb-1">No file selected</p>
          <p className="text-xs text-muted-foreground/80">Pick a file from the explorer</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-orion-hairline/70 bg-orion-elevated/45 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Code2 className="h-4 w-4 shrink-0 text-orion-ink" />
          <span className="truncate font-mono text-xs font-medium text-orion-paper">{file.name}</span>
        </div>
        <span className="ml-3 shrink-0 rounded-full border border-orion-hairline/70 px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {file.language || file.name.split('.').pop() || 'text'}
        </span>
      </div>
      <motion.div
        key={file.name}
        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="min-h-0 flex-1 overflow-auto bg-orion-surface"
      >
        {file.language === 'image' ? (
          <div className="flex h-full items-center justify-center p-6">
            {imageContent.startsWith('data:image/') ? (
              <img
                src={imageContent}
                alt={file.name}
                className="max-h-full max-w-full rounded-lg object-contain shadow-lg"
              />
            ) : (
              <p className="text-sm text-muted-foreground">Image preview unavailable</p>
            )}
          </div>
        ) : (
          <table className="w-full border-collapse font-mono text-[13px] leading-5">
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} className="transition-colors duration-150 hover:bg-orion-ink/5">
                  <td className="sticky left-0 w-12 select-none border-r border-orion-hairline/70 bg-orion-elevated/35 py-0 pl-3 pr-3 text-right align-top text-muted-foreground/60">
                    {i + 1}
                  </td>
                  <td className="whitespace-pre py-0 pl-3 pr-4 align-top text-foreground">
                    {line.length > 0 ? line : ' '}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </motion.div>
    </div>
  );
}
