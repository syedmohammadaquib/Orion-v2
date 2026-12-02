'use client';

import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Plan, ExecutionState } from '@/lib/orion';
import { motion, AnimatePresence } from 'framer-motion';
import { AgentDashboard } from '@/components/ide/agent-dashboard';
import { ArtifactWorkspace } from '@/components/ide/artifact-workspace';
import { ErrorBoundary } from '@/components/error-boundary';
import { Group, Panel, Separator } from 'react-resizable-panels';
import {
  Code2,
  FileText,
  FlaskConical,
  Loader2,
  Megaphone,
  Orbit,
  Play,
  Search,
  Square,
  Upload,
  Workflow,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import {
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_FILES,
  MAX_UPLOAD_TOTAL_BYTES,
} from '@/lib/orion/rag';

type Priority = 'speed' | 'quality' | 'cost' | 'balanced';

interface IDEState {
  plan: Plan | null;
  state: ExecutionState;
  summary: {
    totalTasks: number;
    completed: number;
    failed: number;
    pending: number;
    inProgress: number;
  };
  memory: Record<string, unknown>;
  loading: boolean;
  error: string | null;
  taskResults?: Record<string, any>;
  artifacts?: Record<string, any>;
  metrics?: {
    totalTasks: number;
    completedTasks: number;
    failedTasks: number;
    totalCost: number;
    estimatedCost: number;
    averageConfidence: number;
    totalLatency: number;
    tasksPerSecond: number;
  };
  streamStatus: string;
}

const INITIAL_STATE: IDEState = {
  plan: null,
  state: {
    currentPlanId: '',
    currentTaskId: '',
    runningAgents: [],
    completedTasks: [],
    failedTasks: [],
    lastUpdate: '',
  },
  summary: {
    totalTasks: 0,
    completed: 0,
    failed: 0,
    pending: 0,
    inProgress: 0,
  },
  memory: {},
  loading: false,
  error: null,
  streamStatus: '',
};

const PRIORITIES: { id: Priority; label: string }[] = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'quality', label: 'Quality' },
  { id: 'speed', label: 'Speed' },
  { id: 'cost', label: 'Cost' },
];

const PROMPT_CHIPS = [
  {
    label: 'SaaS landing page',
    prompt:
      'Build a polished Next.js SaaS landing page with pricing, testimonials, and a contact form. Use clean typography and a restrained dark theme.',
  },
  {
    label: 'Market research brief',
    prompt:
      'Research leading AI developer tools, summarize strengths and gaps, and propose a differentiation strategy for a new entrant.',
  },
  {
    label: 'Python data scraper',
    prompt:
      'Write a production-minded Python scraper that fetches public market index pages, handles rate limits, and exports cleaned CSV.',
  },
];

export function OrionIDE() {
  const [ideState, setIdeState] = useState<IDEState>(INITIAL_STATE);
  const [objective, setObjective] = useState('');
  const [priority, setPriority] = useState<Priority>('balanced');
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  function handleStop() {
    abortRef.current?.abort();
    setIdeState((prev) => ({
      ...prev,
      loading: false,
      streamStatus: '',
    }));
  }

  function handleGoHome() {
    abortRef.current?.abort();
    abortRef.current = null;
    setIdeState(INITIAL_STATE);
    setObjective('');
    setPriority('balanced');
    setUploadedFiles([]);
  }

  function handleFileSelection(event: ChangeEvent<HTMLInputElement>) {
    const additions = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (additions.length === 0) return;

    const invalid = additions.find((file) => !/\.(pdf|docx)$/i.test(file.name));
    if (invalid) {
      setIdeState((prev) => ({
        ...prev,
        error: `${invalid.name}: only PDF and DOCX Word files are supported.`,
      }));
      return;
    }
    const oversized = additions.find((file) => file.size > MAX_UPLOAD_FILE_BYTES);
    if (oversized) {
      setIdeState((prev) => ({ ...prev, error: `${oversized.name} exceeds the 5 MB file limit.` }));
      return;
    }
    if (uploadedFiles.length + additions.length > MAX_UPLOAD_FILES) {
      setIdeState((prev) => ({
        ...prev,
        error: `Upload no more than ${MAX_UPLOAD_FILES} files per run.`,
      }));
      return;
    }
    const nextFiles = [...uploadedFiles, ...additions];
    if (nextFiles.reduce((total, file) => total + file.size, 0) > MAX_UPLOAD_TOTAL_BYTES) {
      setIdeState((prev) => ({ ...prev, error: 'The combined upload size must not exceed 15 MB.' }));
      return;
    }

    setUploadedFiles(nextFiles);
    setIdeState((prev) => ({ ...prev, error: null }));
  }

  function removeUploadedFile(index: number) {
    setUploadedFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
  }

  async function handleCreatePlan(customObjective?: string) {
    const finalObjective = customObjective !== undefined ? customObjective : objective;
    if (!finalObjective.trim()) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIdeState({
      ...INITIAL_STATE,
      loading: true,
      error: null,
      streamStatus: 'Connecting…',
    });

    try {
      const formData = new FormData();
      formData.set('objective', finalObjective);
      formData.set('priority', priority);
      uploadedFiles.forEach((file) => formData.append('files', file, file.name));
      const response = await fetch('/api/orion/execute', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Failed to execute plan' }));
        throw new Error(err.error || `HTTP ${response.status}`);
      }

      if (!response.body) throw new Error('No response body');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const messages = buffer.split('\n\n');
        buffer = messages.pop() ?? '';

        for (const message of messages) {
          if (!message.trim()) continue;

          const lines = message.split('\n');
          let eventType = 'message';
          let dataLine = '';

          for (const line of lines) {
            if (line.startsWith('event: ')) eventType = line.slice(7).trim();
            if (line.startsWith('data: ')) dataLine = line.slice(6);
          }

          if (!dataLine) continue;

          try {
            const data = JSON.parse(dataLine);
            handleStreamEvent(eventType, data);
          } catch {
            // skip malformed frame
          }
        }
      }
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setIdeState((prev) => ({
        ...prev,
        loading: false,
        streamStatus: '',
        error: error instanceof Error ? error.message : 'Unknown error',
      }));
    }
  }

  function handleStreamEvent(event: string, data: any) {
    switch (event) {
      case 'connected':
        setIdeState((prev) => ({ ...prev, streamStatus: 'Planning…' }));
        break;

      case 'planning':
        setIdeState((prev) => ({ ...prev, streamStatus: 'Creating plan…' }));
        break;

      case 'plan_created':
        setIdeState((prev) => ({
          ...prev,
          plan: data,
          streamStatus: 'Executing tasks…',
        }));
        break;

      case 'wave_start':
        setIdeState((prev) => ({
          ...prev,
          streamStatus: `Wave ${data.waveNumber}/${data.totalWaves}`,
        }));
        break;

      case 'task_start':
        setIdeState((prev) => ({
          ...prev,
          streamStatus: data.description ?? data.taskId,
          plan: prev.plan
            ? {
                ...prev.plan,
                tasks: prev.plan.tasks.map((t) =>
                  t.id === data.taskId ? { ...t, status: 'in_progress' as const } : t,
                ),
              }
            : prev.plan,
        }));
        break;

      case 'task_complete':
        setIdeState((prev) => ({
          ...prev,
          streamStatus: `Done · ${data.taskId}`,
          plan: prev.plan
            ? {
                ...prev.plan,
                tasks: prev.plan.tasks.map((t) =>
                  t.id === data.taskId
                    ? { ...t, status: 'completed' as const, result: data.result, metadata: data.metadata }
                    : t,
                ),
              }
            : prev.plan,
          summary: {
            ...prev.summary,
            completed: prev.summary.completed + 1,
            pending: Math.max(0, prev.summary.pending - 1),
          },
        }));
        break;

      case 'task_failed':
        setIdeState((prev) => ({
          ...prev,
          plan: prev.plan
            ? {
                ...prev.plan,
                tasks: prev.plan.tasks.map((t) =>
                  t.id === data.taskId ? { ...t, status: 'failed' as const, result: data.error } : t,
                ),
              }
            : prev.plan,
          summary: {
            ...prev.summary,
            failed: prev.summary.failed + 1,
            pending: Math.max(0, prev.summary.pending - 1),
          },
        }));
        break;

      case 'complete':
        setIdeState((prev) => ({ ...prev, streamStatus: 'Finalizing…' }));
        break;

      case 'result':
        setIdeState((prev) => ({
          ...prev,
          loading: false,
          streamStatus: '',
          plan: data.plan ?? prev.plan,
          state: data.executionState ?? prev.state,
          summary: data.summary ?? prev.summary,
          taskResults: data.taskResults,
          artifacts: data.artifacts,
          metrics: data.metrics,
        }));
        break;

      case 'error':
        setIdeState((prev) => ({
          ...prev,
          loading: false,
          streamStatus: '',
          error: data.error ?? 'An unknown error occurred',
        }));
        break;
    }
  }

  const completionPct = Math.round(
    ((ideState.summary.completed + ideState.summary.failed) / (ideState.summary.totalTasks || 1)) * 100,
  );
  const hasPlan = Boolean(ideState.plan);
  const agents = [
    { name: 'Planner', description: 'Breaks your goal into a clear task plan.', icon: Workflow },
    { name: 'Research', description: 'Finds context and useful source material.', icon: Search },
    { name: 'Engineering', description: 'Builds and organizes project files.', icon: Code2 },
    { name: 'Marketing', description: 'Shapes messaging and launch-ready content.', icon: Megaphone },
  ];

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden orion-atmosphere orion-grain text-foreground">
      {hasPlan && (
        <header className="relative z-50 flex min-h-16 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-orion-hairline/70 bg-orion-surface/85 px-4 py-2 backdrop-blur-xl lg:px-6">
          <div className="flex shrink-0 items-center gap-3">
            <Link
              href="/"
              onClick={handleGoHome}
              className="group flex items-center gap-2.5"
              aria-label="Orion home"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orion-ink text-primary-foreground shadow-sm shadow-orion-ink/20 transition-transform group-hover:rotate-6">
                <Orbit className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <span className="font-display text-base font-bold tracking-[0.16em] text-orion-paper">
                ORION
              </span>
            </Link>
            <span className="hidden h-5 w-px bg-orion-hairline sm:block" />
            <Link
              href="/evaluate"
              className="hidden items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-orion-ink sm:inline-flex"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Model eval
            </Link>
          </div>

          <div className="order-3 flex basis-full items-center gap-2 md:order-none md:min-w-0 md:flex-1">
            <input
              type="text"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !ideState.loading && handleCreatePlan()}
              placeholder={ideState.loading ? ideState.streamStatus || 'Running…' : 'New objective…'}
              className="h-10 min-w-0 flex-1 rounded-lg border border-orion-hairline/80 bg-background/70 px-3.5 text-sm text-foreground shadow-inner shadow-black/[0.02] placeholder:text-muted-foreground/70 transition-colors focus:border-orion-ink/50 focus:outline-none focus:ring-2 focus:ring-orion-ink/10"
              disabled={ideState.loading}
            />
            {ideState.loading ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-orion-hairline px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
              >
                <Square className="h-3.5 w-3.5" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleCreatePlan()}
                disabled={!objective.trim()}
                className="orion-run-button inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold text-primary-foreground transition-all hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Run
              </button>
            )}
          </div>

          <div className="hidden shrink-0 items-center gap-3 text-xs font-mono text-muted-foreground lg:flex">
            {ideState.loading && ideState.streamStatus && (
              <span className="max-w-[160px] truncate text-orion-ink">{ideState.streamStatus}</span>
            )}
            <span>
              {ideState.summary.completed}/{ideState.summary.totalTasks || 0}
            </span>
            <span className="tabular-nums font-semibold text-orion-paper">{completionPct}%</span>
          </div>
          <ThemeToggle />
        </header>
      )}

      <AnimatePresence>
        {ideState.error && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-b border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive flex items-center gap-3"
          >
            <span className="flex-1">{ideState.error}</span>
            <button
              type="button"
              onClick={() => setIdeState((p) => ({ ...p, error: null }))}
              className="p-1 rounded hover:bg-destructive/20 text-destructive"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex-1 min-h-0 flex flex-col">
        {!hasPlan ? (
          <div className="flex-1 orion-atmosphere orion-grain relative overflow-y-auto overflow-x-clip">
                    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
                      <div className="orion-aurora-orb orion-aurora-orb-teal" />
                      <div className="orion-aurora-orb orion-aurora-orb-violet" />
                    </div>
            <div className="relative z-10 flex min-h-screen w-full flex-col px-4 sm:px-6 lg:px-10 2xl:px-12">
              <header className="flex h-[72px] shrink-0 items-center justify-between border-b border-orion-hairline/60">
                <Link href="/" className="group flex items-center gap-3" aria-label="Orion home">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orion-ink text-primary-foreground shadow-lg shadow-orion-ink/15 transition-transform duration-300 group-hover:rotate-6">
                    <Orbit className="h-[18px] w-[18px]" strokeWidth={2.2} />
                  </span>
                  <span className="font-display text-sm font-bold tracking-[0.2em] text-orion-paper">
                    ORION
                  </span>
                </Link>
                <div className="flex items-center gap-3">
                  <Link
                    href="/evaluate"
                    className="group hidden items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-orion-ink sm:inline-flex"
                  >
                    <FlaskConical className="h-4 w-4 text-orion-ink/80 transition-transform group-hover:-rotate-6" />
                    Model evaluation
                  </Link>
                  <ThemeToggle />
                </div>
              </header>

              <div className="flex flex-1 flex-col">
                <div className="flex flex-1 items-center justify-center py-7 sm:py-9 lg:flex-none lg:py-6">
                  <motion.div
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className="grid w-full grid-cols-1 items-center gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] xl:gap-x-14"
                  >
                    <div className="space-y-6 text-center sm:text-left lg:col-start-1 lg:row-start-1">
                      <p className="inline-flex items-center gap-2 rounded-full border border-orion-hairline/80 bg-orion-elevated/60 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground shadow-sm backdrop-blur">
                        <span className="h-1.5 w-1.5 rounded-full bg-orion-ink shadow-[0_0_10px_var(--orion-ink)]" />
                        Multi-agent workspace
                      </p>
                      <div className="space-y-4">
                        <h1 className="font-display text-[clamp(1.35rem,5vw,3rem)] font-semibold leading-[1.05] tracking-[-0.055em] text-orion-paper sm:text-5xl">
                          <motion.span
                            className="block text-[0.92em]"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.45, delay: 0.1 }}
                          >
                            One prompt,
                          </motion.span>
                          <motion.span
                            className="orion-gradient-text block"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5, delay: 0.22 }}
                          >
                            four specialist agents.
                          </motion.span>
                        </h1>
                        <ol
                          aria-label="Orion workflow"
                          className="grid gap-3 text-left sm:grid-cols-3 lg:grid-cols-1"
                        >
                          {[
                            'Describe the outcome you want Orion to build, research, or solve.',
                            'Optionally add PDF or DOCX references for RAG-grounded research.',
                            'Agents coordinate to create code you can inspect, preview when supported, and export.',
                          ].map((step, index) => (
                            <motion.li
                              key={step}
                              initial={{ opacity: 0, x: -8 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ duration: 0.35, delay: 0.28 + index * 0.08 }}
                              className="flex items-center gap-3"
                            >
                              <span
                                aria-hidden="true"
                                className="orion-gradient-dash"
                              />
                              <span className="min-w-0 font-display text-sm leading-6 text-muted-foreground">
                                {step}
                              </span>
                            </motion.li>
                          ))}
                        </ol>
                        <div className="space-y-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/75">
                            Or start with an example
                          </p>
                          <div className="grid grid-cols-1 gap-y-1 sm:grid-cols-3 sm:gap-x-2">
                            {PROMPT_CHIPS.map((chip, index) => (
                              <button
                                key={chip.label}
                                type="button"
                                onClick={() => setObjective(chip.prompt)}
                                className="group inline-flex min-h-11 min-w-0 items-center gap-2.5 py-2 text-left focus-visible:outline-none"
                              >
                                <span className="orion-gradient-text shrink-0 font-mono text-sm font-semibold">
                                  0{index + 1}
                                </span>
                                <span className="min-w-0 font-display text-sm font-medium leading-5 text-muted-foreground transition-colors duration-200 group-hover:text-orion-ink group-focus-visible:text-orion-ink group-focus-visible:underline group-focus-visible:underline-offset-4">
                                  {chip.label}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="relative min-w-0 lg:col-start-2 lg:row-start-1">
                      <div className="mb-5 flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orion-ink/10 text-orion-ink">
                          <Workflow className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="font-display text-base font-semibold text-orion-paper">
                            New run
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Set a goal for your specialist agents.
                          </p>
                        </div>
                      </div>

                      <label htmlFor="objective" className="sr-only">
                        What would you like to accomplish?
                      </label>
                      <textarea
                        id="objective"
                        rows={4}
                        value={objective}
                        onChange={(e) => setObjective(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleCreatePlan();
                        }}
                        placeholder="Build a product landing page, research a market, analyze a dataset…"
                        className="w-full resize-y rounded-xl border border-orion-hairline bg-background/80 px-4 py-4 text-[15px] leading-6 text-foreground shadow-inner shadow-black/[0.02] placeholder:text-muted-foreground/75 transition-[border-color,box-shadow] duration-200 hover:border-orion-ink/45 focus:border-orion-ink/70 focus:outline-none focus:ring-2 focus:ring-orion-ink/15"
                        disabled={ideState.loading}
                      />
                      <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                        <label className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-orion-hairline bg-orion-surface/55 px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-orion-ink/45 hover:bg-orion-ink/5 hover:text-orion-ink">
                          <Upload className="h-3.5 w-3.5" />
                          Add reference files
                          <input
                            type="file"
                            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                            multiple
                            onChange={handleFileSelection}
                            disabled={ideState.loading || uploadedFiles.length >= MAX_UPLOAD_FILES}
                            className="sr-only"
                            aria-label="Upload PDF or DOCX documents"
                          />
                        </label>
                        <span className="min-w-0 text-[10px] leading-4 text-muted-foreground/75">
                          PDF/DOCX · Up to 5 files · 5 MB each · 15 MB total
                        </span>
                      </div>

                      {uploadedFiles.length > 0 && (
                        <ul className="mt-2 space-y-1.5">
                          {uploadedFiles.map((file, index) => (
                            <li
                              key={`${file.name}-${file.lastModified}-${index}`}
                              className="flex items-center gap-2 rounded-md border border-orion-hairline bg-orion-elevated/50 px-2.5 py-2 text-xs"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0 text-orion-ink" />
                              <span className="min-w-0 flex-1 truncate">{file.name}</span>
                              <span className="shrink-0 text-muted-foreground">
                                {(file.size / (1024 * 1024)).toFixed(2)} MB
                              </span>
                              <button
                                type="button"
                                onClick={() => removeUploadedFile(index)}
                                disabled={ideState.loading}
                                className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-50"
                                aria-label={`Remove ${file.name}`}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="mt-4 flex flex-col gap-3 border-t border-orion-hairline/70 pt-3 sm:flex-row sm:items-end sm:justify-between">
                        <div className="space-y-2">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                            Run preference
                          </p>
                          <div
                            className="inline-flex rounded-xl border border-orion-hairline bg-orion-surface/60 p-1"
                            role="group"
                            aria-label="Execution priority"
                          >
                            {PRIORITIES.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => setPriority(p.id)}
                                disabled={ideState.loading}
                                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                                  priority === p.id
                                    ? 'bg-orion-ink/15 text-orion-ink shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex sm:justify-end">
                          <button
                            type="button"
                            onClick={() => handleCreatePlan()}
                            disabled={ideState.loading || !objective.trim()}
                            className="orion-run-button inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold text-primary-foreground transition-all duration-200 hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
                          >
                            {ideState.loading ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                {ideState.streamStatus || 'Running…'}
                              </>
                            ) : (
                              <>
                                <Play className="h-4 w-4 fill-current" />
                                Start run
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                  </motion.div>
                </div>

                <section
                  aria-labelledby="agents-heading"
                  className="w-full border-t border-orion-hairline/60 pb-5 pt-4 sm:pb-6 sm:pt-5 lg:mt-auto lg:pb-7"
                >
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h2
                      id="agents-heading"
                      className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
                    >
                      Four specialists, one coordinated run
                    </h2>
                    <p
                      aria-label="Workflow: plan, research, build, export"
                      className="inline-flex flex-wrap items-center gap-2.5 font-display text-xs font-medium tracking-wide text-foreground/75"
                    >
                      {['Plan', 'Research', 'Build', 'Export'].map((step, index) => (
                        <span key={step} className="inline-flex items-center gap-2.5">
                          <span className="inline-flex items-baseline gap-1.5">
                            <span className="font-mono text-[10px] font-medium text-orion-ink">
                              0{index + 1}
                            </span>
                            <span className="font-display text-xs font-semibold tracking-wide text-foreground/80">
                              {step}
                            </span>
                          </span>
                          {index < 3 && (
                            <i
                              className="fa-solid fa-arrow-right-long text-[10px] text-orion-ink/80"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                      ))}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {agents.map(({ name, description, icon: Icon }, index) => (
                      <motion.article
                        key={name}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35, delay: 0.28 + index * 0.07 }}
                        className="group flex items-start gap-2.5 border-t border-orion-hairline/70 py-3 transition-colors"
                      >
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orion-ink/10 text-orion-ink transition-colors group-hover:bg-orion-ink/15">
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-orion-paper">{name}</span>
                          <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">
                            {description}
                          </span>
                        </span>
                      </motion.article>
                    ))}
                  </div>
                </section>

                <footer className="mt-auto w-full border-t border-orion-hairline/60 py-2.5 sm:py-3">
                  <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-orion-ink/10 text-orion-ink">
                        <Orbit className="h-3 w-3" aria-hidden="true" />
                      </span>
                      <span className="font-display text-[11px] font-semibold tracking-[0.16em] text-orion-paper">
                        ORION
                      </span>
                      <span className="hidden h-3 w-px bg-orion-hairline sm:block" />
                      <span className="text-[11px] text-muted-foreground">
                        Build with a team of AI specialists.
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground/80">
                      © 2026 Orion. All rights reserved.
                    </p>
                  </div>
                </footer>

              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0">
            <Group orientation="horizontal" className="h-full" defaultLayout={{ agents: 34, artifacts: 66 }}>
              <Panel id="agents" defaultSize={34} minSize={22} className="min-w-0">
                <ErrorBoundary>
                  <AgentDashboard
                    plan={ideState.plan}
                    state={ideState.state}
                    summary={ideState.summary}
                    memory={ideState.memory}
                    taskResults={ideState.taskResults}
                    metrics={ideState.metrics}
                  />
                </ErrorBoundary>
              </Panel>
              <Separator className="w-px bg-orion-hairline data-[resize-handle-active]:bg-orion-ink/60 outline-none" />
              <Panel id="artifacts" defaultSize={66} minSize={40} className="min-w-0">
                <ErrorBoundary>
                  <ArtifactWorkspace
                    plan={ideState.plan}
                    artifacts={ideState.artifacts}
                    taskResults={ideState.taskResults}
                  />
                </ErrorBoundary>
              </Panel>
            </Group>
          </div>
        )}
      </div>
    </div>
  );
}
