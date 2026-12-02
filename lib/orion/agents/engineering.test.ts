import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ArtifactParser } from '../artifact-engine/artifact-parser';
import { OpenRouterClient } from '../openrouter-client';
import { SharedMemory } from '../shared-memory';
import { EngineeringAgent } from './engineering';

const htmlOnly = `\`\`\`html path="index.html"
<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="styles.css">
    <script src="script.js" defer></script>
  </head>
  <body><main><h1>ElectronicsFactory</h1></main></body>
</html>
\`\`\``;

const completeWebsite = `${htmlOnly}

\`\`\`css path="styles.css"
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui; }
.card { transition: transform 180ms ease; animation: fade-up 400ms ease both; }
@keyframes fade-up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
@media (max-width: 700px) { .grid { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }
\`\`\`

\`\`\`javascript path="script.js"
document.documentElement.dataset.ready = "true";
\`\`\``;

function createStaticWebsiteAgent() {
  const memory = new SharedMemory();
  memory.set('task_static_site', {
    skill: 'static_site_development',
    description: 'Build the complete static website.',
  });
  memory.set('last_plan', {
    objective: 'Make an electronics website using HTML CSS and JavaScript.',
  });
  memory.set('intent_classification', {
    intent: 'FRONTEND_ONLY',
    framework: 'HTML/CSS/JS',
  });

  const client = new OpenRouterClient('test-key');
  const agent = new EngineeringAgent(client, memory);
  const context = {
    planId: 'plan',
    taskId: 'static_site',
    agentType: 'engineering' as const,
    conversationHistory: [],
    sharedMemory: {},
  };

  return { agent, client, context };
}

describe('EngineeringAgent static website output', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('repairs missing CSS and JavaScript before returning a static site', async () => {
    const { agent, client, context } = createStaticWebsiteAgent();
    const chat = vi
      .spyOn(client, 'chat')
      .mockResolvedValueOnce({ content: htmlOnly })
      .mockResolvedValueOnce({ content: completeWebsite });

    const result = await agent.execute(context);
    const files = new ArtifactParser().parse(String(result.result));

    expect(chat).toHaveBeenCalledTimes(2);
    expect(files.map((file) => file.path).sort()).toEqual([
      'index.html',
      'script.js',
      'styles.css',
    ]);
  });

  it('does not make a repair request when all static files are linked', async () => {
    const { agent, client, context } = createStaticWebsiteAgent();
    const chat = vi.spyOn(client, 'chat').mockResolvedValueOnce({ content: completeWebsite });

    await agent.execute(context);

    expect(chat).toHaveBeenCalledTimes(1);
  });

  it('repairs local image references when their assets were not emitted', async () => {
    const { agent, client, context } = createStaticWebsiteAgent();
    const missingImageWebsite = completeWebsite.replace(
      '<h1>ElectronicsFactory</h1>',
      '<img src="/images/laptop.jpg" alt="Laptop"><h1>ElectronicsFactory</h1>',
    );
    const repairedWebsite = completeWebsite.replace(
      '<h1>ElectronicsFactory</h1>',
      '<img src="https://images.unsplash.com/photo-1496181133206-80ce9b88a853" alt="Laptop"><h1>ElectronicsFactory</h1>',
    );
    const chat = vi
      .spyOn(client, 'chat')
      .mockResolvedValueOnce({ content: missingImageWebsite })
      .mockResolvedValueOnce({ content: repairedWebsite });

    await agent.execute(context);

    expect(chat).toHaveBeenCalledTimes(2);
    expect(chat.mock.calls[1][1][0].content).toContain('/images/laptop.jpg');
    expect(chat.mock.calls[1][1][0].content).toContain('stable direct HTTPS image URL');
  });

  it('repairs static-site CSS that has no responsive keyframe animation', async () => {
    const { agent, client, context } = createStaticWebsiteAgent();
    const unanimatedWebsite = completeWebsite.replace(
      '@keyframes fade-up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }',
      '',
    );
    const chat = vi
      .spyOn(client, 'chat')
      .mockResolvedValueOnce({ content: unanimatedWebsite })
      .mockResolvedValueOnce({ content: completeWebsite });

    await agent.execute(context);

    expect(chat).toHaveBeenCalledTimes(2);
    expect(chat.mock.calls[1][1][0].content).toContain('responsive layouts');
  });
});
