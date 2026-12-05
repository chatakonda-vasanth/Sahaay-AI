import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { buildAnalysis } from '../../src/core/analysis';
import { analyzeRequestSchema, analyzeResponseSchema } from '../../src/core/schema';

const FLOOD = 'I am near the old bridge, the water is rising fast and my grandmother is with me.';

function payloadFor(text: string) {
  const request = analyzeRequestSchema.parse({ text });
  const analysis = buildAnalysis({
    request,
    ai: null,
    engine: 'rules',
    model: null,
    durationMs: 7,
    id: 'an_ui',
    now: new Date('2026-12-05T10:00:00.000Z'),
  });
  return analyzeResponseSchema.parse({
    analysis,
    engine: 'rules',
    notices: [
      'No Gemini API key is configured on the server, so the deterministic safety analyzer produced this result.',
    ],
  });
}

const HEALTH = {
  status: 'ok',
  aiConfigured: false,
  model: null,
  directoryRegion: 'India (static directory)',
  promptVersion: 'sahaayai-analysis-v1',
  timestamp: '2026-12-05T10:00:00.000Z',
};

let analyzeCalls: Array<Record<string, unknown>> = [];

function installFetch(options: { analyzeStatus?: number; analyzeError?: unknown; delayMs?: number } = {}) {
  analyzeCalls = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/api/health')) {
      return new Response(JSON.stringify(HEALTH), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.includes('/api/analyze')) {
      analyzeCalls.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      if (options.analyzeStatus && options.analyzeStatus >= 400) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'RATE_LIMITED',
              message: 'Too many analyses from this address. Try again in a minute.',
            },
          }),
          { status: options.analyzeStatus, headers: { 'content-type': 'application/json' } },
        );
      }
      const body = JSON.parse(String(init?.body)) as { text: string };
      return new Response(JSON.stringify(payloadFor(body.text)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error(`Unexpected fetch to ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function submitFlood() {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText(/deterministic analyzer only/i);
  await user.type(screen.getByLabelText(/what is happening/i), FLOOD);
  await user.click(screen.getByRole('button', { name: /get safe next steps/i }));
  await screen.findByRole('heading', { name: /what we understood/i });
  return user;
}

beforeEach(() => {
  installFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SahaayAI end-to-end journey (component level)', () => {
  it('shows the purpose, the engine status and the empty state', async () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: /say it however you can/i }),
    ).toBeInTheDocument();
    await screen.findByText(/deterministic analyzer only/i);
    expect(screen.getByRole('heading', { name: /your structured result appears here/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /get safe next steps/i })).toBeEnabled();
  });

  it('turns a typed description into a structured, confirmation-gated plan', async () => {
    await submitFlood();

    expect(analyzeCalls).toHaveLength(1);
    expect(analyzeCalls[0]?.text).toContain('grandmother');
    expect(analyzeCalls[0]?.inputMode).toBe('text');

    expect(screen.getAllByText(/urgency: critical/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: /do this next/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /what is verified, and what is not/i })).toBeInTheDocument();
    expect(screen.getByText(/live data unavailable/i)).toBeInTheDocument();
    expect(screen.getAllByText(/not verified/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/deterministic safety analyzer/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: /answer these to sharpen the plan/i })).toBeInTheDocument();
    expect(
      screen
        .getAllByRole('status')
        .map((element) => element.textContent ?? '')
        .join(' '),
    ).toMatch(/analysis ready/i);
  });

  it('validates an empty submission and explains why, without a dead button', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/add a sentence or two/i);
    expect(screen.getByLabelText(/what is happening/i)).toHaveFocus();
    expect(analyzeCalls).toHaveLength(0);
  });

  it('requires an explicit confirmation before showing calling options', async () => {
    const user = await submitFlood();

    const gate = screen.getAllByRole('button', { name: /show calling options/i })[0];
    expect(gate).toBeDefined();
    if (!gate) return;
    await user.click(gate);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName(/call the single emergency number/i);
    expect(screen.queryByRole('link', { name: /call emergency response/i })).toBeNull();

    await user.click(screen.getByRole('button', { name: /i understand, show numbers/i }));
    expect(screen.queryByRole('dialog')).toBeNull();

    const callLink = screen.getByRole('link', { name: /call emergency response/i });
    expect(callLink).toHaveAttribute('href', 'tel:112');
  });

  it('closes the confirmation dialog on Escape and reveals nothing', async () => {
    const user = await submitFlood();
    const gate = screen.getAllByRole('button', { name: /show calling options/i })[0];
    if (!gate) throw new Error('no gate');
    await user.click(gate);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancel/i })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gate).toHaveFocus();
    expect(screen.queryByRole('link', { name: /call emergency response/i })).toBeNull();
  });

  it('disables the submit button while a request is in flight', async () => {
    let release: (() => void) | undefined;
    analyzeCalls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/health')) {
          return new Response(JSON.stringify(HEALTH), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        const body = JSON.parse(String(init?.body)) as { text: string };
        analyzeCalls.push(body);
        const payload = JSON.stringify(payloadFor(body.text));
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return new Response(payload, { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );

    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.type(screen.getByLabelText(/what is happening/i), FLOOD);
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));

    const busy = await screen.findByRole('button', { name: /analysing/i });
    expect(busy).toBeDisabled();
    await user.click(busy);
    expect(analyzeCalls).toHaveLength(1);
    release?.();
    await screen.findByRole('heading', { name: /what we understood/i });
  });

  it('surfaces a rate-limit error with a retry and no echoed input', async () => {
    installFetch({ analyzeStatus: 429 });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.type(screen.getByLabelText(/what is happening/i), FLOOD);
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/too many analyses/i);
    expect(alert).not.toHaveTextContent(/grandmother/i);
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.getByText(/error code: rate_limited/i)).toBeInTheDocument();
  });

  it('fills the form from an example scenario and runs the real pipeline', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.click(screen.getByRole('button', { name: /forwarded dam message/i }));
    const textarea = screen.getByLabelText(/what is happening/i) as HTMLTextAreaElement;
    expect(textarea.value).toContain('WhatsApp');
    expect(textarea).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));
    await screen.findByRole('heading', { name: /what we understood/i });
    expect(screen.getAllByText(/public safety claim/i).length).toBeGreaterThan(0);
    expect(analyzeCalls[0]?.text).toContain('dam');
  });

  it('renders hostile HTML as inert text and never executes it', async () => {
    const hostile =
      'There is smoke and fire in the kitchen <img src=x onerror="window.__sahaayXss=1"> <script>window.__sahaayXss=2</script>';
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    await user.type(screen.getByLabelText(/what is happening/i), hostile);
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));
    await screen.findByRole('heading', { name: /what we understood/i });

    expect(document.querySelector('img[onerror]')).toBeNull();
    expect(document.body.textContent).toContain('<img src=x onerror=');
    expect((window as unknown as { __sahaayXss?: number }).__sahaayXss).toBeUndefined();
  });

  it('labels voice input as unsupported in a browser without a speech engine', async () => {
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);
    expect(screen.getByRole('button', { name: /dictate instead/i })).toBeDisabled();
    expect(screen.getByText(/voice input is not available in this browser/i)).toBeInTheDocument();
  });

  it('advertises the confirmation as a dialog and keeps focus after confirming', async () => {
    const user = await submitFlood();

    const gate = screen.getAllByRole('button', { name: /show calling options/i })[0];
    if (!gate) throw new Error('no gate');
    expect(gate).toHaveAttribute('aria-haspopup', 'dialog');

    await user.click(gate);
    await user.click(screen.getByRole('button', { name: /i understand, show numbers/i }));

    // The gate button is unmounted by the reveal, so focus must move to the
    // revealed options instead of falling back to the document body.
    const revealed = screen.getByRole('status', { name: /calling options/i });
    expect(revealed).toHaveFocus();
    expect(screen.getByRole('link', { name: /call emergency response/i })).toHaveAttribute('href', 'tel:112');
  });

  it('links the validation message to the field it describes', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/deterministic analyzer only/i);

    await user.type(screen.getByLabelText(/what is happening/i), 'a');
    await user.click(screen.getByRole('button', { name: /get safe next steps/i }));

    const textarea = screen.getByLabelText(/what is happening/i);
    const alert = screen.getByRole('alert');
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    expect(alert.id).not.toBe('');
    expect(textarea.getAttribute('aria-describedby')).toContain(alert.id);
  });
});
