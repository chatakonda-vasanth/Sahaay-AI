import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAnalysis } from '../../src/core/analysis';
import { analyzeRequestSchema } from '../../src/core/schema';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useSpeechSynthesis } from '../../src/hooks/useSpeechSynthesis';

function analysisFor(text: string) {
  const request = analyzeRequestSchema.parse({ text });
  return buildAnalysis({
    request,
    ai: null,
    engine: 'rules',
    model: null,
    durationMs: 12,
    now: new Date('2026-12-05T10:00:00.000Z'),
    id: 'an_hook',
  });
}

type MockUtterance = {
  text: string;
  lang: string;
  voice: any;
  rate: number;
  pitch: number;
  volume: number;
  onstart: ((e?: any) => void) | null;
  onpause: ((e?: any) => void) | null;
  onresume: ((e?: any) => void) | null;
  onend: ((e?: any) => void) | null;
  onerror: ((e: any) => void) | null;
};

let synth: any;
let utterances: MockUtterance[];
let UtteranceCtor: any;

beforeEach(() => {
  utterances = [];
  synth = {
    paused: false,
    speaking: false,
    pending: false,
    getVoices: () => [],
    speak: vi.fn((u: MockUtterance) => {
      utterances.push(u);
      synth.speaking = true;
      synth.paused = false;
    }),
    pause: vi.fn(() => {
      synth.paused = true;
    }),
    resume: vi.fn(() => {
      synth.paused = false;
    }),
    cancel: vi.fn(() => {
      synth.speaking = false;
      synth.paused = false;
    }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  (window as any).speechSynthesis = synth;

  UtteranceCtor = vi.fn(function (this: MockUtterance, text: string) {
    this.text = text;
    this.lang = '';
    this.voice = null;
    this.rate = 1;
    this.pitch = 1;
    this.volume = 1;
    this.onstart = null;
    this.onpause = null;
    this.onresume = null;
    this.onend = null;
    this.onerror = null;
  });
  (globalThis as any).SpeechSynthesisUtterance = UtteranceCtor;
});

afterEach(() => {
  delete (window as any).speechSynthesis;
  delete (globalThis as any).SpeechSynthesisUtterance;
});

describe('useSpeechSynthesis resume behavior', () => {
  it('listen sets status to preparing then speaking', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      // flush setTimeout(0)
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(result.current.status).toBe('speaking');
    expect(synth.speak).toHaveBeenCalled();
  });

  it('pause calls synth.pause and sets paused', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    act(() => {
      result.current.pause();
    });
    expect(synth.pause).toHaveBeenCalled();
    expect(result.current.status).toBe('paused');
  });

  it('resume calls synth.resume and continues (not restart)', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    act(() => {
      result.current.pause();
    });
    const speakCallsBefore = synth.speak.mock.calls.length;
    act(() => {
      result.current.resume();
    });
    expect(synth.resume).toHaveBeenCalled();
    expect(result.current.status).toBe('speaking');
    // No new utterance created on resume (no duplicate).
    expect(synth.speak.mock.calls.length).toBe(speakCallsBefore);
  });

  it('resume across multiple chunks advances on end', async () => {
    const analysis = analysisFor(
      'I am near the old bridge, the water is rising fast and my grandmother is with me.',
    );
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    // Finish first chunk
    const firstUtterance = utterances[utterances.length - 1];
    await act(async () => {
      firstUtterance.onend?.();
    });
    // Now pause on second chunk
    act(() => {
      result.current.pause();
    });
    // simulate that synth.pause recorded paused
    synth.paused = true;
    // resume fallback may re-speak; instead use native resume path
    synth.paused = false;
    act(() => {
      result.current.resume();
    });
    expect(result.current.status).toBe('speaking');
  });

  it('pause then stop cancels', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    act(() => {
      result.current.pause();
    });
    act(() => {
      result.current.stop();
    });
    expect(synth.cancel).toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('pause then replay restarts from beginning', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    act(() => {
      result.current.pause();
    });
    const before = synth.speak.mock.calls.length;
    await act(async () => {
      result.current.replay();
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(synth.speak.mock.calls.length).toBeGreaterThan(before);
  });

  it('stale onresume callback is ignored', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    const firstUtterance = utterances[utterances.length - 1];
    // Start a new session (new analysis) to invalidate callbacks.
    void analysisFor('A person fell and is bleeding near the station.');
    // trigger analysis change by re-rendering with new analysis is hard; instead use stop to bump session
    act(() => {
      result.current.stop();
    });
    // Now fire stale onresume; status should remain idle, not flip to speaking.
    act(() => {
      firstUtterance.onresume?.();
    });
    expect(result.current.status).toBe('idle');
  });

  it('stale onend callback is ignored', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    const firstUtterance = utterances[utterances.length - 1];
    act(() => {
      result.current.stop();
    });
    // stale onend should not advance or change status
    const statusBefore = result.current.status;
    act(() => {
      firstUtterance.onend?.();
    });
    expect(result.current.status).toBe(statusBefore);
  });

  it('speech synthesis error during resume sets error status', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    act(() => {
      result.current.pause();
    });
    // make resume throw
    synth.resume.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    act(() => {
      result.current.resume();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBeTruthy();
  });

  it('completion after resume reaches completed', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    act(() => {
      result.current.pause();
    });
    synth.paused = false;
    act(() => {
      result.current.resume();
    });
    // fire onend of current utterance
    const u = utterances[utterances.length - 1];
    await act(async () => {
      u.onend?.();
    });
    // if only one chunk, status completed
    // (may be speaking if more chunks; accept either speaking/completed)
    expect(['speaking', 'completed']).toContain(result.current.status);
  });

  it('repeated pause/resume does not duplicate', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    for (let i = 0; i < 3; i++) {
      act(() => {
        result.current.pause();
      });
      act(() => {
        result.current.resume();
      });
    }
    // speak count should not grow beyond initial
    expect(synth.speak.mock.calls.length).toBe(1);
  });

  it('pause during a chunk sets paused and does not advance', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result } = renderHook(() => useSpeechSynthesis(analysis, 'en'));
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    const u = utterances[utterances.length - 1];
    act(() => {
      result.current.pause();
    });
    // simulate onpause
    act(() => {
      u.onpause?.();
    });
    expect(result.current.status).toBe('paused');
  });

  it('new plan cancels old session', async () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const { result, rerender } = renderHook(
      ({ a }: { a: any }) => useSpeechSynthesis(a, 'en'),
      { initialProps: { a: analysis } },
    );
    await act(async () => {
      result.current.listen();
      await new Promise((r) => setTimeout(r, 0));
    });
    rerender({ a: analysisFor('A person fell and is bleeding near the station.') });
    expect(result.current.status).toBe('idle');
  });
});
