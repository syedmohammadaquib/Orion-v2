import { describe, expect, it } from 'vitest';
import { getTasksForIntent } from './task-templates';

describe('frontend task templates', () => {
  it('uses a single static-site task for explicit HTML/CSS/JS requests', () => {
    const tasks = getTasksForIntent('FRONTEND_ONLY', 'HTML/CSS/JS');

    expect(tasks).toHaveLength(1);
    expect(tasks[0].assignedTo).toBe('engineering');
    expect(tasks[0].description).toContain('static index.html, styles.css');
    expect(tasks[0].description).toContain('and script.js files');
    expect(tasks[0].description).toContain('working, accessible JavaScript interactions');
    expect(tasks[0].description).toContain('do not use any framework or build tooling');
  });

  it('keeps the framework workflow for framework-based frontend requests', () => {
    const tasks = getTasksForIntent('FRONTEND_ONLY', 'React + Vite');

    expect(tasks).toHaveLength(6);
    expect(tasks.some((task) => task.id === 'eng_components')).toBe(true);
  });
});
