/**
 * Milestone flag for phone tests. The agent marks a milestone when a change is
 * ready to try on the phone; a Stop hook asks the person once per milestone.
 */

export interface Milestone {
  /** What changed, in one line. */
  title: string;
  /** Numbered steps the person follows on the phone, each with what should be seen. */
  route: string[];
  /** Page to open on the phone. */
  url?: string;
  createdAt: string;
  askedAt?: string;
}

export function parseMilestone(text: string | undefined): Milestone | undefined {
  if (!text) return undefined;
  try {
    const m = JSON.parse(text) as Partial<Milestone>;
    if (typeof m.title !== 'string' || !Array.isArray(m.route) || typeof m.createdAt !== 'string')
      return undefined;
    return m as Milestone;
  } catch {
    return undefined;
  }
}

export interface ConfirmDecision {
  /** JSON printed for the Stop hook's confirmCommand. */
  output: string;
  /** The flag to write back (marked as asked), if any. */
  next?: Milestone;
}

/** Asks only when a milestone exists that has not been asked about yet. */
export function confirmDecision(m: Milestone | undefined, nowIso: string): ConfirmDecision {
  if (!m || m.askedAt) return { output: JSON.stringify({ skip: true }) };
  const question = `Phone test ready: ${m.title}. Test it on the phone now?`;
  return {
    output: JSON.stringify({
      question,
      options: [
        { id: 'test', label: 'Test now', run: true },
        { id: 'later', label: 'Not now', run: false },
      ],
    }),
    next: { ...m, askedAt: nowIso },
  };
}

/** Instructions handed to the agent when the person accepts. */
export function consumeMessage(m: Milestone | undefined): string {
  if (!m) return 'No phone test is pending.';
  const steps = m.route.map((s, i) => `${i + 1}. ${s}`).join('\n');
  return [
    `The person accepted a phone test for: ${m.title}.`,
    'Follow the device-test-session skill. Open the page, start the recording after the AR session has begun, guide the person through the route below, then stop the recording and analyse the contact sheet and telemetry.',
    m.url ? `Page: ${m.url}` : '',
    'Route:',
    steps,
  ]
    .filter((l) => l !== '')
    .join('\n');
}
