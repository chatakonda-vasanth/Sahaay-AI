import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { buildAnalysis } from '../../src/core/analysis';
import { analyzeRequestSchema } from '../../src/core/schema';

const FLOOD = 'I am near the old bridge, the water is rising fast and my grandmother is with me.';

function responseFor(text: string) {
  const request = analyzeRequestSchema.parse({ text });
  const analysis = buildAnalysis({
    request,
    ai: null,
    engine: 'rules',
    model: null,
    durationMs: 4,
    id: 'an_a11y',
    now: new Date('2026-12-05T10:00:00.000Z'),
  });
  return { analysis, engine: 'rules', notices: [] };
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/health')) {
        return new Response(
          JSON.stringify({
            status: 'ok',
            aiConfigured: false,
            model: null,
            directoryRegion: 'India (static directory)',
            promptVersion: 'v1',
            timestamp: '2026-12-05T10:00:00.000Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      const body = JSON.parse(String(init?.body)) as { text: string };
      return new Response(JSON.stringify(responseFor(body.text)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * axe-core in jsdom cannot evaluate colour contrast (no layout engine), so that
 * one rule is disabled here and covered separately by a manual contrast token
 * audit in docs/ACCESSIBILITY.md. Every other rule, including ARIA, labels,
 * landmarks, heading order and link names, runs for real.
 */
async function scan(context: HTMLElement) {
  return axe.run(context, {
    rules: {
      'color-contrast': { enabled: false },
    },
  });
}

describe('automated accessibility scan', () => {
  it('has no axe violations on the landing page and input form', async () => {
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    const results = await scan(document.body);
    expect(results.violations).toEqual([]);
  });

  it('has no axe violations after an analysis is rendered', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.type(screen.getByLabelText(/what is happening/i), FLOOD);
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));
    await screen.findByRole('heading', { name: /what we understood/i });
    const results = await scan(document.body);
    expect(results.violations).toEqual([]);
  });

  it('has no axe violations with the confirmation dialog open', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.type(screen.getByLabelText(/what is happening/i), FLOOD);
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));
    await screen.findByRole('heading', { name: /what we understood/i });
    const gate = screen.getAllByRole('button', { name: /show calling options/i })[0];
    if (gate) await user.click(gate);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const results = await scan(document.body);
    expect(results.violations).toEqual([]);
  });
});

describe('keyboard and focus behaviour', () => {
  it('exposes a skip link as the first focusable control', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.tab();
    expect(screen.getByRole('link', { name: /skip to main content/i })).toHaveFocus();
  });

  it('keeps the dialog focus inside and restores it on close', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.type(screen.getByLabelText(/what is happening/i), FLOOD);
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));
    await screen.findByRole('heading', { name: /what we understood/i });

    const gate = screen.getAllByRole('button', { name: /show calling options/i })[0];
    if (!gate) throw new Error('gate missing');
    await user.click(gate);

    const cancel = screen.getByRole('button', { name: /cancel/i });
    const confirm = screen.getByRole('button', { name: /i understand, show numbers/i });
    expect(cancel).toHaveFocus();

    await user.tab();
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gate).toHaveFocus();
  });

  it('announces loading and completion through a live region', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.type(screen.getByLabelText(/what is happening/i), FLOOD);
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));
    const statuses = screen.getAllByRole('status');
    expect(statuses.length).toBeGreaterThan(0);
    await screen.findByRole('heading', { name: /what we understood/i });
    expect(screen.getByRole('status')).toHaveTextContent(/analysis ready/i);
  });
});
