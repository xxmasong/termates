export const DEMO_PROJECT_ID = 'demo-checkout-revamp';

export const DEMO_SIGNUP_PATH = '/signup';

export const DEMO_BANNER_LEAD = 'Live demo';

export const DEMO_BANNER_DETAIL = 'sample data · resets on reload and at midnight';

export const DEMO_SIGNUP_LABEL = 'Have an invite? Create your workspace';

/** The scripted session waits this long before its first beat. */
export const DEMO_STORY_START_MS = 1_200;

/** Pause between one run of the story and the next. */
export const DEMO_STORY_LOOP_PAUSE_MS = 6_000;

/** Delay between characters when a prompt is "typed" into a terminal. */
export const DEMO_TYPING_MS = 28;

/** How long a teammate takes to answer a message sent from the demo UI. */
export const DEMO_REPLY_DELAY_MS = 2_600;

/** How long an agent waits in awaiting_input before the scripted approval. */
export const DEMO_AWAIT_MS = 5_000;

/** Typing into a terminal shows the read-only notice at most this often. */
export const DEMO_INPUT_NOTICE_MS = 4_000;

/** Kept per terminal so a reattach replays recent output, like a real PTY. */
export const DEMO_SCROLLBACK_CHARS = 120_000;

export const DEMO_ACTIVITY_LIMIT = 300;

/** A restart shows the stop, then the boot screen this much later. */
export const DEMO_RESTART_MS = 700;
