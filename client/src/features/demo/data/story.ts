import { ansi } from '../backend/ansi';
import { DEMO_AWAIT_MS } from '../constants';
import type { DemoBeat } from '../types';
import { say, tool } from './cliChrome';

const FRONTEND = 'claude-dev';
const BACKEND = 'codex-dev';
const REVIEWER = 'gemini-review';

const print = (agent: string, delay: number, text: string): DemoBeat => ({
  agent,
  delay,
  kind: 'print',
  text,
});

const status = (agent: string, delay: number, next: 'running' | 'idle' | 'awaiting_input') =>
  ({ agent, delay, kind: 'status', status: next }) satisfies DemoBeat;

const message = (from: string, to: string, delay: number, text: string): DemoBeat => ({
  delay,
  from,
  kind: 'message',
  text,
  to,
});

const diff = (...rows: string[]): string[] =>
  rows.map((row) => {
    if (row.startsWith('+')) return ansi.green(row);
    if (row.startsWith('-')) return ansi.red(row);
    return ansi.dim(row);
  });

const reviewNotes = (pr: number): string => `# Review · PR #${pr} payment error states

Reviewer: gemini-review

## Verdict
Approve after one fix.

## Notes
- Copy for \`card_declined\` and \`expired_card\` matches the spec. 👍
- **Fix:** on \`rate_limited\` the retry button must stay disabled until the
  \`Retry-After\` window ends, otherwise users hammer the endpoint.
- Error text has an icon and words, so it does not rely on colour alone.
`;

const apiErrors = `
## Payment errors

| code                 | HTTP | client shows                                  |
| -------------------- | ---- | --------------------------------------------- |
| card_declined        | 402  | "Your card was declined. Try another card."   |
| insufficient_funds   | 402  | "Not enough funds on this card."              |
| expired_card         | 402  | "This card has expired."                      |
| rate_limited         | 429  | "Too many attempts. Try again in 30 seconds." |
`;

/** Cycle A: the frontend needs error codes, the backend documents them, review closes it out. */
const paymentErrors = (pr: number, baseSpec: string): DemoBeat[] => [
  status(FRONTEND, 0, 'running'),
  print(FRONTEND, 600, say('claude', 'Next up: inline error states on the payment step.')),
  print(FRONTEND, 900, tool('claude', 'Read(src/checkout/PaymentStep.tsx)', 'Read 214 lines')),
  print(FRONTEND, 700, tool('claude', 'Read(../shared/specs/checkout-api.md)', 'Read 31 lines')),
  print(
    FRONTEND,
    900,
    say('claude', 'The spec does not list the error codes yet. Asking codex-dev before I guess.'),
  ),
  message(
    FRONTEND,
    BACKEND,
    800,
    'Which error codes can POST /api/payments return? I need them for the inline states on the payment step.',
  ),
  status(BACKEND, 400, 'running'),
  print(
    BACKEND,
    900,
    tool('codex', 'Ran rg "PaymentError\\(" src/payments', '7 matches in 3 files'),
  ),
  print(
    BACKEND,
    1_100,
    tool('codex', 'Explored', 'Read src/payments/errors.ts, src/payments/provider.ts'),
  ),
  {
    agent: BACKEND,
    content: `${baseSpec.trimEnd()}\n${apiErrors}`,
    delay: 1_000,
    filename: 'specs/checkout-api.md',
    kind: 'content',
  },
  print(BACKEND, 200, tool('codex', 'Edited ../shared/specs/checkout-api.md (+12 -0)')),
  message(
    BACKEND,
    FRONTEND,
    700,
    'Four codes: card_declined, insufficient_funds, expired_card (all 402) and rate_limited (429, Retry-After: 30). The table is in shared/specs/checkout-api.md.',
  ),
  status(BACKEND, 300, 'idle'),
  print(
    FRONTEND,
    1_200,
    tool(
      'claude',
      'Update(src/checkout/PaymentStep.tsx)',
      'Updated src/checkout/PaymentStep.tsx with 38 additions and 6 removals',
      ...diff(
        '  41   const [error, setError] = useState<PaymentError | null>(null);',
        '- 58   if (!res.ok) throw new Error("Payment failed");',
        '+ 58   if (!res.ok) return setError(await readPaymentError(res));',
        '+ 59   // 402s are fixable by the shopper, 429 waits out Retry-After.',
      ),
    ),
  ),
  print(
    FRONTEND,
    900,
    tool(
      'claude',
      'Write(src/checkout/paymentErrors.ts)',
      'Wrote 44 lines to src/checkout/paymentErrors.ts',
    ),
  ),
  print(
    FRONTEND,
    1_000,
    tool(
      'claude',
      'Bash(npm test -- PaymentStep)',
      `${ansi.green('PASS')} src/checkout/PaymentStep.test.tsx (6 tests)`,
      `${ansi.green('PASS')} src/checkout/paymentErrors.test.ts (6 tests)`,
      'Tests: 12 passed, 12 total · Time: 3.41 s',
    ),
  ),
  print(
    FRONTEND,
    800,
    `${ansi.yellow('?')} Run ${ansi.bold(`git commit -m "checkout: inline payment error states"`)}?\r\n  ${ansi.cyan('❯ 1. Yes')}   2. Yes, and don't ask again   3. No\r\n`,
  ),
  status(FRONTEND, 100, 'awaiting_input'),
  print(
    FRONTEND,
    DEMO_AWAIT_MS,
    `  ${ansi.dim('↳ approved by project rule: commits on feature branches')}\r\n\r\n`,
  ),
  status(FRONTEND, 100, 'running'),
  print(
    FRONTEND,
    700,
    tool(
      'claude',
      'Bash(git commit -am "checkout: inline payment error states")',
      `[feat/payment-errors 3f9c2a${pr % 10}] checkout: inline payment error states`,
      ' 3 files changed, 82 insertions(+), 6 deletions(-)',
    ),
  ),
  message(
    FRONTEND,
    REVIEWER,
    700,
    `PR #${pr} is ready: inline error states on the payment step. Could you check the copy and the retry logic?`,
  ),
  status(REVIEWER, 300, 'running'),
  print(REVIEWER, 900, tool('gemini', 'ReadFile web/src/checkout/PaymentStep.tsx')),
  print(REVIEWER, 600, tool('gemini', 'ReadFile shared/specs/checkout-api.md')),
  print(
    REVIEWER,
    800,
    tool(
      'gemini',
      'Shell git diff main...feat/payment-errors --stat',
      '3 files changed, 82 insertions(+), 6 deletions(-)',
    ),
  ),
  print(
    REVIEWER,
    1_100,
    say(
      'gemini',
      'The 402 copy matches the spec. The rate_limited path lets the shopper retry straight away, which ignores Retry-After.',
    ),
  ),
  {
    agent: REVIEWER,
    content: reviewNotes(pr),
    delay: 900,
    filename: `review/pr-${pr}-notes.md`,
    kind: 'content',
  },
  print(
    REVIEWER,
    200,
    tool('gemini', `WriteFile shared/review/pr-${pr}-notes.md`, 'Wrote 14 lines'),
  ),
  message(
    REVIEWER,
    FRONTEND,
    700,
    `Nearly there. One fix: keep the retry button disabled for the Retry-After window on rate_limited. Notes in shared/review/pr-${pr}-notes.md.`,
  ),
  status(REVIEWER, 300, 'idle'),
  print(
    FRONTEND,
    1_200,
    tool(
      'claude',
      'Update(src/checkout/PaymentStep.tsx)',
      'Updated src/checkout/PaymentStep.tsx with 9 additions and 2 removals',
      ...diff(
        '+ 77   const retryIn = useCountdown(error?.retryAfterSeconds ?? 0);',
        '- 81   <Button onClick={submit}>Try again</Button>',
        '+ 81   <Button disabled={retryIn > 0} onClick={submit}>',
        '+ 82     {retryIn > 0 ? `Try again in ${retryIn}s` : "Try again"}',
      ),
    ),
  ),
  print(
    FRONTEND,
    1_000,
    tool(
      'claude',
      'Bash(npm test)',
      `${ansi.green('PASS')} 9 test files`,
      'Tests: 48 passed, 48 total · Time: 6.02 s',
    ),
  ),
  message(
    FRONTEND,
    REVIEWER,
    700,
    'Fixed: retry waits out Retry-After and shows a countdown. All 48 tests pass.',
  ),
  status(REVIEWER, 300, 'running'),
  print(REVIEWER, 900, tool('gemini', 'Shell npm test --prefix web', '48 passed')),
  print(REVIEWER, 600, say('gemini', `Approved PR #${pr}. Ready to merge behind checkout_v2.`)),
  message(REVIEWER, FRONTEND, 500, `Approved PR #${pr}. Merge when you are ready.`),
  status(REVIEWER, 300, 'idle'),
  print(
    FRONTEND,
    900,
    say('claude', `Merged PR #${pr}. Ticking "inline error states" on the release checklist.`),
  ),
  status(FRONTEND, 400, 'idle'),
];

const decisionMinorUnits = `

## 2026-12-24 · Money is integer minor units everywhere
\`total\` (a float) is replaced by \`totalMinor\` plus \`currency\`. Floats rounded
$0.01 wrong on 3-item carts with 8.875% tax. The client formats with Intl.NumberFormat.
`;

/** Cycle B: the backend finds a rounding bug, fixes it and tells the frontend about the API change. */
const roundingFix = (pr: number, baseDecisions: string): DemoBeat[] => [
  status(BACKEND, 0, 'running'),
  print(BACKEND, 600, say('codex', 'Running the order total tests against the new tax tables.')),
  print(
    BACKEND,
    1_100,
    tool(
      'codex',
      'Ran npm run test:api -- totals',
      `${ansi.red('✗')} totals › three items with 8.875% tax`,
      `  expected 3266 · received 3265`,
      `${ansi.green('✓')} 30 passed  ${ansi.red('✗ 1 failed')}`,
    ),
  ),
  print(
    BACKEND,
    900,
    say(
      'codex',
      'Off by one cent: tax is rounded per line on floats. Moving the math to integer minor units.',
    ),
  ),
  print(
    BACKEND,
    1_200,
    tool(
      'codex',
      'Edited src/orders/totals.ts (+21 -14)',
      ...diff(
        '- const tax = items.reduce((sum, i) => sum + i.price * rate, 0);',
        '+ const taxMinor = Math.round(subtotalMinor * rateBasisPoints / 10_000);',
      ),
    ),
  ),
  print(
    BACKEND,
    1_000,
    tool('codex', 'Ran npm run test:api', `${ansi.green('✓')} 31 passed (2.1s)`),
  ),
  message(
    BACKEND,
    FRONTEND,
    700,
    'Heads up: GET /api/orders/:id/summary now returns totalMinor + currency instead of total. Can you switch the order summary card?',
  ),
  status(FRONTEND, 400, 'running'),
  print(FRONTEND, 900, tool('claude', 'Read(src/checkout/OrderSummary.tsx)', 'Read 97 lines')),
  print(
    FRONTEND,
    1_100,
    tool(
      'claude',
      'Update(src/checkout/OrderSummary.tsx)',
      'Updated src/checkout/OrderSummary.tsx with 7 additions and 4 removals',
      ...diff(
        '- <Money value={summary.total} />',
        '+ <Money currency={summary.currency} minor={summary.totalMinor} />',
      ),
    ),
  ),
  print(
    FRONTEND,
    1_000,
    tool('claude', 'Bash(npm test -- OrderSummary)', 'Tests: 9 passed, 9 total · Time: 2.18 s'),
  ),
  message(FRONTEND, BACKEND, 700, 'Summary card now reads totalMinor. Tests pass on my side.'),
  message(
    BACKEND,
    REVIEWER,
    900,
    `PR #${pr} fixes a one-cent tax rounding bug by moving totals to minor units. Could you review it?`,
  ),
  status(REVIEWER, 300, 'running'),
  print(REVIEWER, 900, tool('gemini', 'ReadFile api/src/orders/totals.ts')),
  print(
    REVIEWER,
    900,
    say('gemini', 'The fix is right. Writing this down in the wiki so nobody brings floats back.'),
  ),
  {
    agent: REVIEWER,
    content: `${baseDecisions.trimEnd()}${decisionMinorUnits}`,
    delay: 900,
    filename: 'decisions.md',
    kind: 'content',
    wiki: true,
  },
  print(
    REVIEWER,
    200,
    tool(
      'gemini',
      'WriteFile wiki/decisions.md',
      'Added "Money is integer minor units everywhere"',
    ),
  ),
  message(
    REVIEWER,
    BACKEND,
    700,
    `Approved PR #${pr}. I recorded the decision in the wiki under Decisions.`,
  ),
  status(REVIEWER, 300, 'idle'),
  print(BACKEND, 800, say('codex', `Merged PR #${pr}.`)),
  status(BACKEND, 300, 'idle'),
  status(FRONTEND, 200, 'idle'),
];

export interface StoryFiles {
  spec: string;
  decisions: string;
}

/** One run of the scripted session; `round` keeps PR numbers moving between loops. */
export const buildStory = (round: number, files: StoryFiles): DemoBeat[] => {
  const pr = 482 + round * 2;
  return [...paymentErrors(pr, files.spec), ...roundingFix(pr + 1, files.decisions)];
};
