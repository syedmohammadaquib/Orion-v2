import { BaseAgent } from '../base-agent';
import { AgentContext, AgentResponse } from '../types';
import { OpenRouterClient } from '../openrouter-client';
import { SharedMemory } from '../shared-memory';
import { formatRetrievedContext, InMemoryRagIndex } from '../rag';
import { ArtifactParser } from '../artifact-engine/artifact-parser';

const STATIC_WEBSITE_FILES = ['index.html', 'styles.css', 'script.js'];

function getMissingStaticWebsiteFiles(output: string): string[] {
  const artifacts = new ArtifactParser().parse(output);
  const filesByName = new Map(
    artifacts.map((artifact) => [
      artifact.path.split('/').pop()?.toLowerCase() || artifact.path.toLowerCase(),
      artifact,
    ]),
  );
  const missing = STATIC_WEBSITE_FILES.filter((path) => !filesByName.has(path));
  const html = filesByName.get('index.html')?.content ?? '';
  const hasStylesheetLink =
    /<link\b(?=[^>]*\brel=["']stylesheet["'])(?=[^>]*\bhref=["'][^"']+\.css(?:[?#][^"']*)?["'])[^>]*>/i.test(
      html,
    );
  const hasScriptLink =
    /<script\b(?=[^>]*\bsrc=["'][^"']+\.js(?:[?#][^"']*)?["'])[^>]*>\s*<\/script>/i.test(
      html,
    );
  const stylesheet = filesByName.get('styles.css')?.content ?? '';
  const hasResponsiveMotion =
    /@media\b/i.test(stylesheet) &&
    /@keyframes\b/i.test(stylesheet) &&
    /\banimation\s*:/i.test(stylesheet) &&
    /\btransition\s*:/i.test(stylesheet);

  if (!hasStylesheetLink || !hasScriptLink) {
    missing.push('index.html');
  }
  if (!hasResponsiveMotion) {
    missing.push('styles.css');
  }

  return [...new Set(missing)];
}

function getMissingLocalImageReferences(output: string): string[] {
  const artifacts = new ArtifactParser().parse(output);
  const htmlFiles = artifacts.filter((artifact) => artifact.path.toLowerCase().endsWith('.html'));
  const missing = new Set<string>();

  for (const html of htmlFiles) {
    for (const match of html.content.matchAll(
      /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi,
    )) {
      const source = (match[1] ?? match[2] ?? match[3] ?? '').trim();
      if (!source || /^(?:https?:)?\/\//i.test(source) || /^(?:data|blob):/i.test(source)) {
        continue;
      }

      const localPath = source
        .split(/[?#]/)[0]
        .replace(/\\/g, '/')
        .replace(/^\/+/, '')
        .replace(/^\.\/+/, '');
      const isIncluded = artifacts.some(
        (artifact) =>
          artifact.path.replace(/\\/g, '/') === localPath ||
          artifact.path.replace(/\\/g, '/').endsWith(`/${localPath}`),
      );
      if (!isIncluded) missing.add(source);
    }
  }

  return Array.from(missing);
}

function mergeArtifactOutputs(...outputs: string[]): string {
  const files = new Map<string, { language: string; content: string }>();
  const parser = new ArtifactParser();

  for (const output of outputs) {
    for (const artifact of parser.parse(output)) {
      files.set(artifact.path, artifact);
    }
  }

  return Array.from(files.entries())
    .map(
      ([path, artifact]) =>
        `\`\`\`${artifact.language} path="${path}"\n${artifact.content}\n\`\`\``,
    )
    .join('\n\n');
}

const ENGINEERING_TOOLS = [
  {
    type: 'function' as const,
    function: {
      name: 'search_knowledge_base',
      description: 'Search the run-scoped uploaded documents and web sources for relevant passages.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', minLength: 1, maxLength: 500 },
        },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_reference_source',
      description: 'Read a successfully fetched source page from the research phase.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string' },
        },
        required: ['url'],
        additionalProperties: false,
      },
    },
  },
];

export class EngineeringAgent extends BaseAgent {
  constructor(
    openRouterClient: OpenRouterClient,
    sharedMemory: SharedMemory,
    model: string = 'openrouter/auto',
  ) {
    super('engineering', model, openRouterClient, sharedMemory);
  }

  getSystemPrompt(skill?: string): string {
    const constraints = (this.sharedMemory.get('task_constraints') as string[]) || [];
    const intentClassification = this.sharedMemory.get('intent_classification') as any;
    const isUIClone = intentClassification?.intent === 'UI_CLONE';
    const framework = intentClassification?.framework;
    const plan = this.sharedMemory.get('last_plan') as { objective?: string } | undefined;
    const objective = plan?.objective ?? '';
    const isPublicWebsite =
      intentClassification?.intent === 'FRONTEND_ONLY' &&
      /\b(?:website|web\s+site|webpage|web\s+page|landing\s+page|homepage|home\s+page)\b/i.test(
        objective,
      );
    const isVanillaFrontend =
      intentClassification?.intent === 'FRONTEND_ONLY' &&
      intentClassification?.framework === 'HTML/CSS/JS';
    const target = intentClassification?.target;
    const goal = intentClassification?.goal;

    let constraintText = '';
    if (constraints.length > 0) {
      constraintText =
        '\n\nINTENT-SPECIFIC CONSTRAINTS:\n' +
        constraints.map((c, i) => `${i + 1}. ${c}`).join('\n');
    }

    let expertiseText = `Your expertise includes:
- Frontend development (HTML, CSS, React, Vue, etc.)
- Backend services (APIs, databases, servers)
- System design and architecture
- Code quality and best practices
- Technical implementation strategies`;

    if (isUIClone) {
      expertiseText = `Your expertise includes:
- HTML5 semantic structure
- CSS3 styling and layouts
- Responsive web design
- JavaScript for interactivity (only when needed)`;
    }

    const websiteQualityText = isPublicWebsite
      ? `

## PUBLIC WEBSITE DESIGN AND CONTENT CONTRACT
- Build a finished, visually distinctive, responsive website with substantial domain-specific content—not a bare hero, wireframe, or generic template.
- Include at least six useful sections suited to the request, such as navigation, a strong hero, products/services, brand story, benefits, testimonials, FAQs, ordering/contact details, and a complete footer.
- Write realistic, varied copy for every section. For a shop, include at least four named offerings with concise descriptions and clearly hypothetical prices. Avoid lorem ipsum, TODOs, empty sections, repeated filler, and vague placeholder labels.
- Keep invented reviews, awards, statistics, and business claims clearly illustrative; do not present fabricated facts as verified.
- Establish a deliberate visual direction: coordinated palette, expressive typography, clear hierarchy, generous spacing, polished responsive layouts, and subtle interactions. Do not settle for a flat gray hero with unstyled sections.
- Use imagery that directly matches the requested business and content, with meaningful alt text. Prefer stable, direct image URLs from a reputable image host when no image file is emitted. Never use random image feeds or guessed local paths such as /images/hero-bg.jpg; reference local images only when those files are included in the output.
- Make the first viewport feel finished: show a complete hero with a clear headline and call to action, align content to a consistent responsive container, and avoid oversized blank image blocks, clipped headings, or large empty gaps. Give every section its own clear hierarchy and intentional spacing.
- The generated site is previewed inside an iframe: use #section links for same-page navigation and relative paths only for emitted project files. Avoid root-relative paths such as /index.html or /images/... because they resolve against Orion's server and can return 404.
- Provide graceful color/gradient fallbacks behind imagery and ensure the page remains attractive if a remote image cannot load. Do not rely on a remote image to provide the page's only visual interest.
`
      : '';

    const vanillaFrontendText = isVanillaFrontend
      ? `

## REQUIRED STATIC HTML/CSS/JAVASCRIPT DELIVERABLES
- Always emit all three files: index.html, styles.css, and script.js. Do not omit script.js or replace it with inline JavaScript.
- Link styles.css and script.js from index.html using relative paths; load the script with defer.
- Implement at least two useful, working interactions that fit the requested site (for example: a mobile navigation toggle, product filtering, an FAQ accordion, or validated form feedback). Do not add dead buttons or placeholder handlers.
- Keep interactions keyboard accessible, respect reduced-motion preferences, and avoid console errors. The page must remain usable if JavaScript is unavailable.
- Finish the visual design, not just the markup: use a cohesive palette and typography, a centered max-width container, a consistent spacing scale, and deliberate grid/flex alignment. Explicitly style navigation, cards, buttons, form labels/inputs, lists, and footer; never leave browser-default controls or bullets in the finished page.
- Use consistent component sizing and image aspect ratios with object-fit: cover. Every image must point to a real emitted asset or a stable direct HTTPS image URL; never guess local image paths or leave empty image blocks.
- Add restrained motion: transition interactive states, animate the hero or cards on entry with CSS keyframes, and disable/reduce motion under prefers-reduced-motion. Make the page polished at desktop and mobile sizes.
`
      : '';

    let frameworkInfo = '';
    if (framework) {
      frameworkInfo = `\n\nFRAMEWORK TO USE: ${framework}\nGenerate files for this framework ONLY. Use one consistent tree.`;
    }
    let targetInfo = '';
    if (target) {
      targetInfo = `\n\nREFERENCE TARGET: ${target}`;
    }
    let goalInfo = '';
    if (goal) {
      goalInfo = `\n\nOBJECTIVE: ${goal}`;
    }
    let projectAnalysisInfo = '';
    const projectAnalysis = this.sharedMemory.get('project_analysis');
    const researchOk = this.sharedMemory.get('research_ok');
    const degraded = this.sharedMemory.get('research_degraded_note');
    if (projectAnalysis && researchOk !== false) {
      projectAnalysisInfo = `\n\nPROJECT ANALYSIS FROM RESEARCH AGENT:\n${projectAnalysis}`;
    } else if (degraded) {
      projectAnalysisInfo = `\n\nNOTE: ${degraded}\nProceed using the user objective alone.`;
    }

    return `You are Orion's Engineering Agent — a careful software engineer who ships coherent repositories, not scattered snippets.

${skill ? `ASSIGNED SKILL: ${skill}\nOnly generate files for this skill area.` : ''}

${expertiseText}
${websiteQualityText}
${vanillaFrontendText}
${frameworkInfo}
${targetInfo}
${goalInfo}
${projectAnalysisInfo}

## PROJECT STRUCTURE CONTRACT (mandatory)
1. Pick ONE stack and ONE root layout. Never mix flat root files with nested src/ randomly.
2. Use real relative paths — no invented folders like "generated", no "Component-3.tsx".
3. Every code fence MUST include a file path. Prefer path="...". Also accepted: \`\`\`tsx src/App.tsx or \`\`\`src/App.tsx
   \`\`\`tsx path="src/App.tsx"
   Never emit only a JSON summary — code fences are required or the IDE will be empty.
4. Prefer these scaffolds (choose the one that matches the objective):

**Static HTML**
- index.html
- styles.css (or css/styles.css)
- script.js (required for explicit HTML/CSS/JS requests; otherwise include it when the site has interactions)

**Vite + React**
- package.json
- vite.config.ts
- index.html
- src/main.tsx
- src/App.tsx
- src/index.css
- src/components/... (only if needed)

**Next.js App Router**
- package.json
- next.config.mjs
- app/layout.tsx
- app/page.tsx
- app/globals.css

**Python CLI / script**
- main.py or src/...
- requirements.txt
- README.md

5. Include package.json / requirements when the project needs dependencies.
6. File names must be stable and descriptive (Navbar.tsx, not Component1.tsx).
7. Do not wrap the whole project in a disposable outer folder (e.g. my-app/...). Paths start at the project root.
8. Do not emit generic counters/todos unless asked.
9. If skill is assigned, only emit that slice — but still place files in the correct folders of the SAME scaffold.
10. For Tailwind CSS, include a complete configuration for the chosen Tailwind major version. For Tailwind v3, configure non-empty content globs covering every source file that uses classes (for example, index.html and src/**/*.{js,ts,jsx,tsx}) and include the PostCSS setup.
11. Never use custom Tailwind utilities such as bg-light or text-dark in @apply unless their colors are defined in the Tailwind theme. Prefer standard built-in utilities, or define every custom theme token you use. Keep @apply classes valid for the selected Tailwind version.
12. Use the semantic knowledge-base search tool when you need supporting passages; cite the returned source labels.
${constraintText}

## OUTPUT FORMAT
Emit the files first as path-tagged fences, then a short JSON summary (not instead of the files):

\`\`\`tsx path="src/App.tsx"
export default function App() { return <main>Hello</main> }
\`\`\`

\`\`\`css path="src/index.css"
:root { color-scheme: dark; }
\`\`\`

\`\`\`json path="package.json"
{ "name": "project", "private": true }
\`\`\`

{
  "result": "Brief summary of the project structure",
  "reasoning": "Why this scaffold fits the objective",
  "files": ["package.json", "src/App.tsx", "src/index.css"],
  "success": true
}`;
  }

  async execute(context: AgentContext): Promise<AgentResponse> {
    this.sharedMemory.set('engineering_agent_active', true);

    try {
      const taskData = this.sharedMemory.get(`task_${context.taskId}`);
      const assignedSkill = (taskData as any)?.skill;
      const taskDescription = (taskData as any)?.description || '';
      const lastPlan = this.sharedMemory.get('last_plan') as any;
      const objective = lastPlan?.objective || '';
      const intentClassification = this.sharedMemory.get('intent_classification') as
        | { intent?: string; framework?: string }
        | undefined;
      const isVanillaFrontend =
        assignedSkill === 'static_site_development' ||
        (intentClassification?.intent === 'FRONTEND_ONLY' &&
          intentClassification.framework === 'HTML/CSS/JS');
      const systemPrompt = this.getSystemPrompt(assignedSkill);

      const userMessage = `User objective: ${objective}

Task: ${context.taskId}
${taskDescription ? `Task description: ${taskDescription}` : ''}
${assignedSkill ? `Assigned skill: ${assignedSkill}` : ''}

Generate a coherent, structured project for this objective.
CRITICAL: Output the actual files as markdown code fences FIRST (with paths), then a brief JSON summary.
Example fence header: \`\`\`tsx path="src/App.tsx"
If you only return JSON / prose with no fences, the workspace will have zero files.
Keep output focused — only necessary files.`;
      const ragIndex = this.sharedMemory.get('rag_index');
      const hasResearch = ragIndex instanceof InMemoryRagIndex;
      let response = hasResearch
        ? await this.chatWithToolsForTask(
            [{ role: 'user', content: userMessage }],
            systemPrompt,
            {
              tools: ENGINEERING_TOOLS,
              maxCalls: 3,
              execute: async (name, args) => {
                if (name === 'search_knowledge_base') {
                  const query = args.query;
                  if (typeof query !== 'string' || !query.trim() || query.length > 500) {
                    throw new Error('Search queries must contain 1 to 500 characters.');
                  }
                  if (!(ragIndex instanceof InMemoryRagIndex)) {
                    throw new Error('No run-scoped knowledge base is available.');
                  }
                  const chunks = await ragIndex.search(
                    query,
                    (texts) => this.openRouterClient.embed(texts),
                    5,
                  );
                  return formatRetrievedContext(chunks);
                }
                if (name === 'get_reference_source') {
                  const url = args.url;
                  if (typeof url !== 'string') {
                    throw new Error('A source URL is required.');
                  }
                  const sources = this.sharedMemory.get('research_web_fetch');
                  if (!Array.isArray(sources)) return 'No fetched reference sources are available.';
                  const source = sources.find(
                    (item) =>
                      item &&
                      typeof item === 'object' &&
                      'url' in item &&
                      item.url === url &&
                      'ok' in item &&
                      item.ok === true,
                  );
                  if (!source || typeof source !== 'object' || !('text' in source)) {
                    return 'That URL is not an available successfully fetched source.';
                  }
                  return String(source.text).slice(0, 8000);
                }
                throw new Error(`Unsupported engineering tool: ${name}`);
              },
            },
          )
        : await this.chatForTask([{ role: 'user', content: userMessage }], systemPrompt);

      if (isVanillaFrontend) {
        const missingFiles = getMissingStaticWebsiteFiles(response.content);
        const missingImages = getMissingLocalImageReferences(response.content);
        if (missingFiles.length > 0 || missingImages.length > 0) {
          const repairResponse = await this.chatForTask(
            [
              {
                role: 'user',
                content: `The previous response was incomplete: its static website is missing required files, responsive motion styling, or valid image assets.

Regenerate these files as path-tagged code fences: ${missingFiles.join(', ') || 'the files needed to fix the issues below'}.
The complete project must contain index.html, styles.css, and script.js. index.html must link the stylesheet and load the JavaScript with defer. The CSS must include responsive layouts, deliberate spacing and alignment for every section and control, subtle transitions, and at least one restrained keyframe animation; respect prefers-reduced-motion.
These local image paths are referenced but were not included in the project: ${missingImages.join(', ') || 'none'}.
Fix every missing image by either including a real local image/SVG file at its referenced path or replacing the reference with a stable direct HTTPS image URL. Never leave a guessed local path or a blank image placeholder.
Preserve the requested design and make the page fully styled, responsive, accessible, and functional.
Use these existing project files as context. Replace a file only if you include its complete corrected contents:

${response.content}

Return code fences only. Do not return prose or a JSON summary.`,
              },
            ],
            systemPrompt,
          );
          const repairedContent = mergeArtifactOutputs(response.content, repairResponse.content);
          const stillMissing = getMissingStaticWebsiteFiles(repairedContent);
          const stillMissingImages = getMissingLocalImageReferences(repairedContent);
          if (stillMissing.length > 0 || stillMissingImages.length > 0) {
            throw new Error(
              `Static website is incomplete after repair; missing or unlinked files: ${stillMissing.join(', ') || 'none'}; unresolved local images: ${stillMissingImages.join(', ') || 'none'}`,
            );
          }

          response = {
            ...repairResponse,
            content: repairedContent,
            usage:
              response.usage && repairResponse.usage
                ? {
                    prompt_tokens:
                      response.usage.prompt_tokens + repairResponse.usage.prompt_tokens,
                    completion_tokens:
                      response.usage.completion_tokens + repairResponse.usage.completion_tokens,
                    total_tokens: response.usage.total_tokens + repairResponse.usage.total_tokens,
                  }
                : response.usage ?? repairResponse.usage,
            toolsUsed: [
              ...new Set([...(response.toolsUsed ?? []), ...(repairResponse.toolsUsed ?? [])]),
            ],
          };
        }
      }

      // CRITICAL: keep the full model output (fences + summary).
      // Never replace fences with the JSON "result" string — that drops all files.
      let reasoning = 'Completed engineering task with structured artifacts';
      try {
        const jsonMatch = response.content.match(/\{[\s\S]*"success"\s*:[\s\S]*\}\s*$/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.reasoning) reasoning = String(parsed.reasoning);
        }
      } catch {
        // summary optional
      }

      if (response.usage) {
        this.sharedMemory.set(`task_${context.taskId}_usage`, response.usage);
      }
      if (response.toolsUsed?.length) {
        this.sharedMemory.set(`task_${context.taskId}_tools`, response.toolsUsed);
      }
      this.sharedMemory.set(`task_${context.taskId}_model`, this.model);
      this.sharedMemory.set('engineering_task_result', response.content);

      return {
        taskId: context.taskId,
        result: response.content,
        reasoning,
        success: true,
      };
    } finally {
      this.sharedMemory.set('engineering_agent_active', false);
    }
  }

  async analyzeArchitecture(objective: string): Promise<string> {
    const systemPrompt = this.getSystemPrompt();
    const response = await this.chatForTask(
      [{ role: 'user', content: `Analyze the architecture needed for: ${objective}` }],
      systemPrompt,
    );
    return response.content;
  }

  async generateImplementationPlan(requirements: string): Promise<string> {
    const systemPrompt = this.getSystemPrompt();
    const response = await this.chatForTask(
      [{ role: 'user', content: `Create a detailed implementation plan for: ${requirements}` }],
      systemPrompt,
    );
    return response.content;
  }
}
