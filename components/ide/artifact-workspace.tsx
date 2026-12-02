'use client';

import { useState, useMemo } from 'react';
import { Plan } from '@/lib/orion';
import { motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Code,
  Files,
  ListTodo,
  Download,
  Loader2,
  FolderOpen,
} from 'lucide-react';
import { FileExplorer } from '@/components/ide/file-explorer';
import { CodeEditor } from '@/components/ide/code-editor';
import { PreviewPanel } from '@/components/ide/preview-panel';
import { VirtualFileSystem as VFS, VFSNode, VFSFile, VFSMap } from '@/lib/orion/artifact-engine';

interface ArtifactWorkspaceProps {
  plan: Plan | null;
  artifacts?: {
    manifest: any;
    vfs: Record<string, VFSFile>;
    validation: any;
    framework: string;
    previewable: boolean;
  } | null | Record<string, any>;
  taskResults?: Record<string, any>;
}

type TabType = 'preview' | 'code' | 'files' | 'execution' | 'download';

interface FileNode {
  name: string;
  type: 'file' | 'folder';
  children?: FileNode[];
  language?: string;
  content?: string;
}

export function ArtifactWorkspace({ plan, artifacts: backendArtifacts }: ArtifactWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<TabType>('execution');
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(() => new Set());

  function toggleTaskOutput(taskId: string) {
    setExpandedTaskIds((current) => {
      const next = new Set(current);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  const parsedArtifacts = useMemo(() => {
    if (backendArtifacts && 'vfs' in backendArtifacts && backendArtifacts.vfs) {
      const vfsMap = new Map(Object.entries(backendArtifacts.vfs)) as VFSMap;
      const tree = VFS.buildTree(vfsMap);
      return convertVFSNodeToFileNode(tree);
    }
    return [];
  }, [backendArtifacts]);

  const hasArtifacts = parsedArtifacts.length > 0;

  function convertVFSNodeToFileNode(nodes: VFSNode[]): FileNode[] {
    return nodes.map((node) => {
      if (node.type === 'file') {
        return {
          name: node.name,
          type: 'file',
          language: node.file?.language,
          content: node.file?.content,
        };
      }
      return {
        name: node.name,
        type: 'folder',
        children: node.children ? convertVFSNodeToFileNode(node.children) : [],
      };
    });
  }

  const getFileByPath = (
    files: FileNode[],
    targetPath: string,
    currentPath: string = '',
  ): FileNode | null => {
    for (const file of files) {
      const fullPath = currentPath ? `${currentPath}/${file.name}` : file.name;
      if (file.type === 'file' && fullPath === targetPath) return file;
      if (file.children) {
        const found = getFileByPath(file.children, targetPath, fullPath);
        if (found) return found;
      }
    }
    return null;
  };

  const getFirstFile = (files: FileNode[]): FileNode | null => {
    for (const file of files) {
      if (file.type === 'file') return file;
      if (file.children) {
        const found = getFirstFile(file.children);
        if (found) return found;
      }
    }
    return null;
  };

  const statusTone = (status: string) => {
    switch (status) {
      case 'completed':
        return 'border-emerald-500/25 bg-emerald-500/5';
      case 'failed':
        return 'border-destructive/30 bg-destructive/5';
      case 'in_progress':
        return 'border-orion-ink/35 bg-orion-ink/5';
      default:
        return 'border-orion-hairline/80 bg-orion-elevated/35';
    }
  };

  const renderTabContent = () => {
    if (!plan) {
      return (
        <div className="h-full flex items-center justify-center">
          <div className="text-center text-muted-foreground">
            <FolderOpen className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="text-sm">No execution in progress</p>
          </div>
        </div>
      );
    }

    switch (activeTab) {
      case 'preview': {
        const artifactVfs =
          backendArtifacts && 'vfs' in backendArtifacts
            ? backendArtifacts.vfs
            : {};
        const manifest =
          backendArtifacts && 'manifest' in backendArtifacts
            ? backendArtifacts.manifest
            : undefined;
        if (!hasArtifacts || !backendArtifacts) {
          return (
            <EmptyTab message="No project files are available to preview or run" />
          );
        }
        return (
          <PreviewPanel
            vfs={artifactVfs}
            manifest={manifest}
            onOpenCode={() => setActiveTab('code')}
          />
        );
      }

      case 'code':
        if (!hasArtifacts) return <EmptyTab message="No files generated yet" />;
        return (
          <div className="h-full flex min-h-0">
            <div className="w-56 shrink-0 border-r border-orion-hairline">
              <FileExplorer
                files={parsedArtifacts}
                selectedFile={selectedFile}
                onFileSelect={setSelectedFile}
              />
            </div>
            <div className="flex-1 min-w-0">
              <CodeEditor
                file={
                  selectedFile
                    ? getFileByPath(parsedArtifacts, selectedFile)
                    : getFirstFile(parsedArtifacts)
                }
              />
            </div>
          </div>
        );

      case 'files':
        if (!hasArtifacts) return <EmptyTab message="No files generated yet" />;
        return (
          <div className="h-full p-3">
            <FileExplorer
              files={parsedArtifacts}
              selectedFile={selectedFile}
              onFileSelect={setSelectedFile}
            />
          </div>
        );

      case 'execution':
        return (
          <div className="h-full space-y-4 overflow-auto p-5 sm:p-6">
            <h3 className="font-display text-base font-semibold text-orion-paper">Execution log</h3>
            {backendArtifacts &&
              'validation' in backendArtifacts &&
              ((backendArtifacts.validation?.warnings?.length ?? 0) > 0 ||
                (backendArtifacts.validation?.errors?.length ?? 0) > 0) && (
                <div className="space-y-3 border-l-2 border-orion-ink/50 py-1 pl-4">
                  {backendArtifacts.validation?.warnings?.length > 0 && (
                    <div>
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-500">
                        Warnings
                      </p>
                      <ul className="list-disc list-inside text-[11px] text-muted-foreground space-y-0.5">
                        {backendArtifacts.validation.warnings.map((w: string, i: number) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {backendArtifacts.validation?.errors?.length > 0 && (
                    <div>
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-destructive">
                        Errors
                      </p>
                      <ul className="list-disc list-inside text-[11px] text-muted-foreground space-y-0.5">
                        {backendArtifacts.validation.errors.map((e: string, i: number) => (
                          <li key={i}>{e}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            <div className="space-y-2">
              {plan.tasks.map((task, i) => {
                const expanded = expandedTaskIds.has(task.id);
                const outputId = `task-output-${i}`;
                return (
                  <motion.div
                    key={task.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.04, 0.2) }}
                    className={`group rounded-lg border px-3.5 py-2.5 transition-all duration-200 hover:-translate-y-px hover:shadow-sm ${statusTone(task.status)}`}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/70">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0 text-[13px] font-medium leading-5 text-foreground">
                          {task.description}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 pl-5 sm:pl-3">
                        {task.result != null && (
                          <button
                            type="button"
                            onClick={() => toggleTaskOutput(task.id)}
                            aria-expanded={expanded}
                            aria-controls={outputId}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-orion-ink transition-colors hover:text-orion-gradient-end"
                          >
                            {expanded ? 'View less' : 'View more'}
                            {expanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-orion-surface/70 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                          {task.status === 'in_progress' && (
                            <Loader2 className="h-3 w-3 animate-spin text-orion-ink" />
                          )}
                          {task.status.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                    {task.result != null && expanded && (
                      <pre
                        id={outputId}
                        tabIndex={0}
                        className="mt-3 max-h-40 overflow-auto overscroll-contain whitespace-pre-wrap border-t border-orion-hairline/70 pt-3 text-[11px] font-mono leading-5 text-muted-foreground"
                      >
                        {typeof task.result === 'string'
                          ? task.result
                          : JSON.stringify(task.result, null, 2)}
                      </pre>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </div>
        );

      case 'download': {
        if (!hasArtifacts) return <EmptyTab message="No files to download yet" />;
        const fileCount = Object.keys(backendArtifacts?.vfs ?? {}).length;
        return (
          <div className="relative flex h-full min-h-0 items-center justify-center overflow-hidden px-6 py-10">
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <div className="orion-aurora-orb orion-aurora-orb-teal opacity-20" />
              <div className="orion-aurora-orb orion-aurora-orb-violet opacity-20" />
            </div>
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-xl text-center"
            >
              <motion.div
                initial={{ scale: 0.92 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.35, delay: 0.08, ease: 'easeOut' }}
                className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-orion-ink/10 text-orion-ink shadow-lg shadow-orion-ink/10 ring-1 ring-orion-ink/15"
              >
                <FolderOpen className="h-7 w-7" />
              </motion.div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-orion-ink">
                Export ready
              </p>
              <h3 className="mt-2 font-display text-2xl font-semibold tracking-tight text-orion-paper sm:text-3xl">
                Your project is ready
              </h3>
              <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
                Download the generated files as a ZIP and continue building locally.
              </p>
              <div className="mx-auto my-7 flex max-w-xs items-center justify-center divide-x divide-orion-hairline/70 border-y border-orion-hairline/70 py-3.5">
                <div className="flex-1 px-5">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Files
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-orion-paper">
                    {fileCount}
                  </p>
                </div>
                <div className="flex-1 px-5">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Format
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold text-orion-paper">ZIP</p>
                </div>
              </div>
              <button
                type="button"
                className="orion-run-button inline-flex h-11 items-center gap-2 rounded-lg px-5 text-sm font-semibold text-primary-foreground transition-all hover:-translate-y-0.5"
                onClick={async () => {
                  const vfs = backendArtifacts?.vfs;
                  if (!vfs || Object.keys(vfs).length === 0) return;

                  try {
                    const JSZip = (await import('jszip')).default;
                    const zip = new JSZip();

                    for (const [filePath, fileData] of Object.entries(vfs) as [string, any][]) {
                      const content = fileData?.content ?? '';
                      zip.file(filePath.replace(/^\//, ''), content);
                    }

                    const blob = await zip.generateAsync({ type: 'blob' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'orion-project.zip';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    setTimeout(() => URL.revokeObjectURL(url), 10_000);
                  } catch (err) {
                    console.error('ZIP download failed:', err);
                  }
                }}
              >
                <Download className="h-4 w-4" />
                Download project
              </button>
            </motion.div>
          </div>
        );
      }

      default:
        return null;
    }
  };

  const tabs: { id: TabType; label: string; icon: typeof Eye }[] = [
    { id: 'execution', label: 'Log', icon: ListTodo },
    { id: 'preview', label: 'Preview', icon: Eye },
    { id: 'code', label: 'Code', icon: Code },
    { id: 'files', label: 'Files', icon: Files },
    { id: 'download', label: 'Export', icon: Download },
  ];

  return (
    <div className="h-full bg-orion-surface flex flex-col min-h-0">
      <nav
        role="tablist"
        aria-label="Project workspace views"
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-orion-hairline/70 bg-orion-elevated/25 px-3 py-2 sm:px-5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const disabled = tab.id !== 'execution' && !hasArtifacts;
          const active = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`workspace-tab-${tab.id}`}
              aria-selected={active}
              aria-controls="workspace-panel"
              onClick={() => !disabled && setActiveTab(tab.id)}
              disabled={disabled}
              className={`group relative inline-flex shrink-0 items-center gap-2 overflow-hidden rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors duration-200 sm:px-4 ${
                active
                  ? 'text-orion-ink'
                  : disabled
                    ? 'cursor-not-allowed text-muted-foreground/40'
                    : 'text-muted-foreground hover:bg-orion-elevated/70 hover:text-foreground'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="workspace-active-tab"
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg border border-orion-ink/15 bg-orion-ink/10 shadow-sm"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <div
        role="tabpanel"
        id="workspace-panel"
        aria-labelledby={`workspace-tab-${activeTab}`}
        className="min-h-0 flex-1 overflow-hidden"
      >
        {renderTabContent()}
      </div>
    </div>
  );
}

function EmptyTab({ message }: { message: string }) {
  return (
    <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
      {message}
    </div>
  );
}
