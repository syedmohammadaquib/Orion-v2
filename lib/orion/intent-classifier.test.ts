import { describe, expect, it } from 'vitest';
import { IntentClassifier } from './intent-classifier';

describe('IntentClassifier website requests', () => {
  const classifier = new IntentClassifier();

  it('routes a static HTML/CSS website request to frontend generation', () => {
    const result = classifier.classify(
      'Make a website for CakeFactory using HTML, CSS, and JavaScript',
    );

    expect(result.intent).toBe('FRONTEND_ONLY');
    expect(result.framework).toBe('HTML/CSS/JS');
  });

  it('keeps explicit backend requirements in the full-stack workflow', () => {
    const result = classifier.classify(
      'Build a cake shop website with a backend API and database',
    );

    expect(result.intent).toBe('FULL_STACK_APP');
  });

  it('keeps explicit website recreation requests in the clone workflow', () => {
    const result = classifier.classify('Recreate the website at https://example.com');

    expect(result.intent).toBe('UI_CLONE');
  });
});
