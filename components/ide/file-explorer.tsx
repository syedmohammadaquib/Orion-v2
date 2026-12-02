'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { File, Folder, FolderOpen, ChevronRight, ChevronDown, FileCode, Image, FileText } from 'lucide-react';

interface FileNode {
  name: string;
  type: 'file' | 'folder';
  children?: FileNode[];
  language?: string;
  content?: string;
}

interface FileExplorerProps {
  files: FileNode[];
  selectedFile: string | null;
  onFileSelect: (file: string) => void;
}

export function FileExplorer({ files, selectedFile, onFileSelect }: FileExplorerProps) {
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set(['root']));

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const getFileIcon = (node: FileNode) => {
    if (node.type === 'folder') return null;

    const ext = node.name.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'js':
      case 'jsx':
      case 'ts':
      case 'tsx':
      case 'py':
      case 'go':
      case 'rs':
        return <FileCode className="h-3.5 w-3.5 shrink-0 text-orion-ink" />;
      case 'png':
      case 'jpg':
      case 'jpeg':
      case 'gif':
      case 'svg':
        return <Image className="h-3.5 w-3.5 shrink-0 text-violet-500 dark:text-violet-300" />;
      case 'md':
      case 'txt':
        return <FileText className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />;
      default:
        return <File className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
    }
  };

  const fileCount = (nodes: FileNode[]): number =>
    nodes.reduce(
      (count, node) =>
        count + (node.type === 'file' ? 1 : fileCount(node.children ?? [])),
      0,
    );

  const renderNode = (node: FileNode, path: string = '', depth: number = 0, index?: number) => {
    const fullPath = path ? `${path}/${node.name}` : node.name;
    const isExpanded = expandedFolders.has(fullPath);
    const isSelected = selectedFile === fullPath;

    if (node.type === 'folder') {
      return (
        <div key={fullPath}>
          <button
            type="button"
            aria-expanded={isExpanded}
            className="group flex w-full cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-xs text-muted-foreground transition-colors hover:bg-orion-elevated/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orion-ink/30"
            style={{ paddingLeft: `${depth * 12 + 8}px` }}
            onClick={() => toggleFolder(fullPath)}
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-y-0.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
            )}
            {isExpanded ? (
              <FolderOpen className="h-4 w-4 shrink-0 text-orion-ink" />
            ) : (
              <Folder className="h-4 w-4 shrink-0 text-orion-ink/75 transition-colors group-hover:text-orion-ink" />
            )}
            <span className="truncate font-medium text-foreground/90">{node.name}</span>
          </button>
          <AnimatePresence>
            {isExpanded && node.children && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="overflow-hidden"
              >
                {node.children.map((child, childIndex) =>
                  renderNode(child, fullPath, depth + 1, childIndex),
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      );
    }

    return (
      <button
        type="button"
        key={`${fullPath}-${index}`}
        aria-pressed={isSelected}
        className={`group flex w-full cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orion-ink/30 ${
          isSelected
            ? 'bg-orion-ink/10 font-medium text-orion-paper shadow-sm ring-1 ring-inset ring-orion-ink/15'
            : 'text-foreground/80 hover:bg-orion-elevated/70 hover:text-foreground'
        }`}
        style={{ paddingLeft: `${depth * 12 + 20}px` }}
        onClick={() => onFileSelect(fullPath)}
      >
        {getFileIcon(node)}
        <span className="truncate">{node.name}</span>
      </button>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-orion-surface/75">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-orion-hairline/70 bg-orion-elevated/35 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orion-ink/10 text-orion-ink">
            <FolderOpen className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-xs font-semibold text-orion-paper">Project files</h3>
            <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">Explorer</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-orion-hairline/70 px-2 py-1 font-mono text-[9px] tabular-nums text-muted-foreground">
          {fileCount(files)}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {files.length > 0 ? (
          <div className="space-y-0.5">
            {files.map((file, index) => renderNode(file, '', 0, index))}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-muted-foreground">
            <FolderOpen className="h-7 w-7 opacity-45" />
            <p className="text-xs">No project files yet</p>
          </div>
        )}
      </div>
    </div>
  );
}
