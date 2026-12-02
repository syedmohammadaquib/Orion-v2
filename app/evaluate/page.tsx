'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, FlaskConical, Loader2 } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { OrionLogo } from '@/components/orion-logo';
import type { AgentRole } from '@/lib/orion';
import type { ModelEvaluation } from '@/lib/orion';

interface EvaluationModelOption {
  id: string;
  tier: string;
  promptPrice: number;
  completionPrice: number;
}

const ROLES: { id: AgentRole; label: string }[] = [
  { id: 'planner', label: 'Planner' },
  { id: 'engineering', label: 'Engineering' },
  { id: 'research', label: 'Research' },
  { id: 'marketing', label: 'Marketing' },
];

const DEFAULT_MODEL_ORDER = [
  'google/gemini-2.5-flash',
  'deepseek/deepseek-chat',
  'openai/gpt-4.1-mini',
  'qwen/qwen3-coder',
  'openai/gpt-4.1',
  'anthropic/claude-haiku-4.5',
  'deepseek/deepseek-r1',
];

export default function EvaluatePage() {
  const [role, setRole] = useState<AgentRole>('research');
  const [objective, setObjective] = useState('');
  const [models, setModels] = useState<EvaluationModelOption[]>([]);
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [result, setResult] = useState<ModelEvaluation | null>(null);
  const [loadingModels, setLoadingModels] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingModels(true);
    setError(null);
    setSelectedModels([]);
    setResult(null);

    fetch(`/api/orion/evaluate?role=${role}`, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Could not load available models.');
        return body.models as EvaluationModelOption[];
      })
      .then((availableModels) => {
        setModels(availableModels);
        const prioritized = DEFAULT_MODEL_ORDER
          .map((id) => availableModels.find((model) => model.id === id))
          .filter((model): model is EvaluationModelOption => model != null);
        setSelectedModels(prioritized.slice(0, 3).map((model) => model.id));
      })
      .catch((fetchError: unknown) => {
        if (fetchError instanceof Error && fetchError.name === 'AbortError') return;
        setError(fetchError instanceof Error ? fetchError.message : 'Could not load models.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingModels(false);
      });

    return () => controller.abort();
  }, [role]);

  const orderedCandidates = useMemo(
    () => [...(result?.candidates ?? [])].sort((a, b) => (b.score ?? -1) - (a.score ?? -1)),
    [result],
  );

  function toggleModel(modelId: string) {
    setSelectedModels((current) =>
      current.includes(modelId)
        ? current.filter((model) => model !== modelId)
        : current.length < 3
          ? [...current, modelId]
          : current,
    );
  }

  async function runEvaluation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRunning(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch('/api/orion/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, objective, models: selectedModels }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Model evaluation failed.');
      setResult(body as ModelEvaluation);
    } catch (runError: unknown) {
      setError(runError instanceof Error ? runError.message : 'Model evaluation failed.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <main className="orion-atmosphere orion-grain relative min-h-screen overflow-x-clip text-foreground">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="orion-aurora-orb orion-aurora-orb-teal" />
        <div className="orion-aurora-orb orion-aurora-orb-violet" />
      </div>

      <div className="relative z-10 flex min-h-screen w-full flex-col px-4 sm:px-6 lg:px-10 2xl:px-12">
        <header className="flex h-[72px] shrink-0 items-center justify-between border-b border-orion-hairline/60">
          <Link href="/" className="group flex items-center gap-2" aria-label="Orion home">
            <span className="relative h-10 w-16 shrink-0">
              <OrionLogo className="absolute -left-3 top-1/2 h-14 w-24 max-w-none -translate-y-1/2 object-contain transition-transform duration-300 group-hover:scale-105" />
            </span>
            <span className="font-display text-[20px] font-bold tracking-[0.05em] text-orion-paper">
              ORION
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="group hidden items-center gap-1.5 font-display text-sm font-medium tracking-tight text-muted-foreground transition-colors hover:text-orion-paper focus-visible:underline focus-visible:underline-offset-4 sm:inline-flex"
            >
              <ChevronLeft className="h-4 w-4 text-orion-ink transition-transform group-hover:-translate-x-0.5" />
              Back to workspace
            </Link>
            <ThemeToggle />
          </div>
        </header>

        <div className="flex flex-1 flex-col py-8 sm:py-10">
          <div className="mb-8 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.6fr)] lg:items-end">
            <header>
              <p className="mb-4 inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-orion-ink shadow-[0_0_10px_var(--orion-ink)]" />
                Model lab
              </p>
              <div className="flex items-center gap-3">
                <FlaskConical className="h-7 w-7 shrink-0 text-orion-ink" />
                <h1 className="font-display text-3xl font-semibold tracking-tight text-orion-paper sm:text-4xl">
                  Model evaluation
                </h1>
              </div>
              <p className="mt-4 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base">
                Run the same task across 2–3 models, then compare quality, speed, and cost side by
                side.
              </p>
            </header>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground lg:justify-end">
              <span><span className="font-mono text-orion-ink">01</span> One task</span>
              <span><span className="font-mono text-orion-ink">02</span> Multiple models</span>
              <span><span className="font-mono text-orion-ink">03</span> Clear comparison</span>
            </div>
          </div>

          <form onSubmit={runEvaluation} className="flex flex-col gap-8">
            <div className="grid gap-6 border-y border-orion-hairline/70 py-6 lg:grid-cols-[minmax(220px,0.32fr)_minmax(0,1fr)] lg:gap-10">
              <label className="block min-w-0">
                <span className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Agent role
                </span>
                <select
                  value={role}
                  onChange={(event) => setRole(event.target.value as AgentRole)}
                  disabled={running}
                  className="h-11 w-full border-0 border-b border-orion-hairline bg-transparent px-0 text-sm text-foreground focus:border-orion-ink focus:outline-none focus:ring-0"
                >
                  {ROLES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block min-w-0">
                <span className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Evaluation task
                </span>
                <textarea
                  rows={3}
                  minLength={10}
                  maxLength={2000}
                  required
                  value={objective}
                  onChange={(event) => setObjective(event.target.value)}
                  disabled={running}
                  placeholder="Describe one realistic task for these models to complete…"
                  className="min-h-24 w-full resize-y border-0 border-b border-orion-hairline bg-transparent px-0 py-2 text-sm leading-6 placeholder:text-muted-foreground/60 focus:border-orion-ink focus:outline-none focus:ring-0"
                />
              </label>
            </div>

            <fieldset className="space-y-3" disabled={loadingModels || running}>
              <legend className="mb-1 text-sm font-semibold text-orion-paper">
                Choose models{' '}
                <span className="font-normal text-muted-foreground">
                  ({selectedModels.length}/3 selected)
                </span>
              </legend>
              {loadingModels ? (
                <p className="py-4 text-sm text-muted-foreground">Loading model catalog…</p>
              ) : (
                <div className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-3">
                  {models.map((model) => {
                    const checked = selectedModels.includes(model.id);
                    const disabled = !checked && selectedModels.length >= 3;
                    return (
                      <label
                        key={model.id}
                        className={`flex min-w-0 cursor-pointer items-start gap-3 border-b border-orion-hairline/70 py-4 transition-colors hover:border-orion-ink/50 ${
                          checked ? 'text-orion-ink' : 'text-foreground'
                        } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggleModel(model.id)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--orion-ink)]"
                        />
                        <span className="min-w-0">
                          <span className="block break-all text-sm font-medium">{model.id}</span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {model.tier} · ${model.promptPrice}/${model.completionPrice} per 1M tokens
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>

            <div className="flex flex-col gap-5 border-t border-orion-hairline/70 pt-5 sm:flex-row sm:items-end sm:justify-between">
              <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
                Uses OpenRouter credits for each selected model and one evaluator-model request.
                Scores are comparative AI-judge estimates, not verified ground truth.
              </p>
              <button
                type="submit"
                disabled={running || loadingModels || selectedModels.length < 2 || objective.trim().length < 10}
                className="orion-run-button inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold text-primary-foreground transition-all duration-200 hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FlaskConical className="h-4 w-4" />
                )}
                {running ? 'Evaluating…' : 'Compare models'}
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-6 border-l-2 border-destructive py-2 pl-4 text-sm text-destructive"
            >
              {error}
            </div>
          )}

          {result && (
            <section className="mt-12 border-t border-orion-hairline pt-8" aria-live="polite">
              <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    Results
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-orion-paper">
                    Comparison results
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  Judge: {result.judgeModel} · Estimated total cost: $
                  {result.totalEstimatedCost.toFixed(6)}
                </p>
              </div>

              {orderedCandidates.map((candidate, index) => (
                <article
                  key={`${candidate.model}-${index}`}
                  className="grid gap-5 border-b border-orion-hairline/70 py-6 lg:grid-cols-[minmax(220px,0.9fr)_minmax(0,1.7fr)_minmax(100px,auto)] lg:gap-8"
                >
                  <div className="min-w-0">
                    <h3 className="break-all font-mono text-sm font-semibold text-orion-paper">
                      {candidate.model}
                    </h3>
                    {candidate.modelUsed && candidate.modelUsed !== candidate.model && (
                      <p className="mt-1 text-xs text-amber-200">
                        Provider fallback used: {candidate.modelUsed}
                      </p>
                    )}
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      {candidate.latencyMs.toLocaleString()} ms · {candidate.tokens.toLocaleString()}
                      {candidate.tokensEstimated ? ' estimated' : ''} tokens · estimated $
                      {candidate.estimatedCost.toFixed(6)}
                    </p>
                  </div>

                  <div className="min-w-0">
                    {candidate.error ? (
                      <p className="text-sm text-destructive">
                        Model request failed: {candidate.error}
                      </p>
                    ) : (
                      <>
                        {candidate.dimensions && (
                          <div className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-4">
                            {Object.entries(candidate.dimensions).map(([label, score]) => (
                              <div key={label} className="border-l border-orion-ink/40 pl-3">
                                <p className="text-[11px] capitalize text-muted-foreground">
                                  {label.replace(/([A-Z])/g, ' $1')}
                                </p>
                                <p className="mt-1 font-mono text-sm">{score.toFixed(1)} / 10</p>
                              </div>
                            ))}
                          </div>
                        )}
                        {candidate.strengths && (
                          <p className="mt-4 text-sm leading-6">
                            <span className="font-medium text-emerald-300">Strengths: </span>
                            {candidate.strengths}
                          </p>
                        )}
                        {candidate.improvements && (
                          <p className="mt-2 text-sm leading-6">
                            <span className="font-medium text-amber-200">Could improve: </span>
                            {candidate.improvements}
                          </p>
                        )}
                        <details className="mt-4 border-t border-orion-hairline/70 pt-3">
                          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                            View model response
                          </summary>
                          <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap border-l border-orion-hairline pl-3 text-xs leading-5">
                            {candidate.output}
                          </pre>
                        </details>
                      </>
                    )}
                  </div>

                  {candidate.score != null && (
                    <div className="flex items-baseline gap-1 lg:justify-end">
                      <span className="font-mono text-2xl font-semibold text-orion-ink">
                        {candidate.score.toFixed(2)}
                      </span>
                      <span className="text-xs text-muted-foreground">/ 10</span>
                      {index === 0 && (
                        <span className="ml-2 text-[10px] uppercase tracking-wider text-orion-ink">
                          Highest
                        </span>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
