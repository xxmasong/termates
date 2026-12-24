import type { DemoReplyContext } from '../types';

const snippet = (text: string): string => {
  const clean = text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '');
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean;
};

const BY_ROLE: Record<string, Array<(context: DemoReplyContext) => string>> = {
  backend: [
    ({ text }) =>
      `Got it: "${snippet(text)}". I will check the API side first and update shared/specs/checkout-api.md if the contract changes.`,
    () =>
      'On it. The payments and totals tests are green right now, so I can pick this up straight away.',
    ({ fromName }) =>
      `Thanks ${fromName}. I will open a branch for this and ask gemini-review once the tests pass.`,
  ],
  frontend: [
    ({ text }) =>
      `Understood: "${snippet(text)}". I will fold it into the checkout UI work and post the diff when it is done.`,
    () =>
      'Sounds good. I will keep it behind the checkout_v2 flag so nothing changes for live shoppers.',
    ({ fromName }) => `Thanks ${fromName}. I will add a test for it before I touch the component.`,
  ],
  reviewer: [
    ({ text }) =>
      `Noted: "${snippet(text)}". I will check it in the next review and write findings to shared/review/.`,
    () => 'I will hold the next approval until this is covered by a test.',
    ({ fromName }) =>
      `Thanks ${fromName}. Send me the PR number when it is ready and I will review it first.`,
  ],
};

const GENERIC = [
  ({ text }: DemoReplyContext) => `Received: "${snippet(text)}". Starting on it now.`,
  () => 'Acknowledged. I will report back through message_agent when I have something.',
];

/** A scripted answer from an agent, picked by its role and how often it has replied. */
export const replyFor = (context: DemoReplyContext): string => {
  const options = BY_ROLE[context.role] ?? GENERIC;
  return options[context.turn % options.length](context);
};
