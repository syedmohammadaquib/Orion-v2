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
body { font-family: system-ui; }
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
});
