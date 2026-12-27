export const DEMO_PATH = '/demo';

/** A query string, so it loads on any server that serves /demo. */
export const DEMO_TERMS_HREF = '/demo?terms';

export const DEMO_TERMS_AGREED_KEY = 'termates.demo.agreed';

export const DEMO_SHORT_TERMS: readonly string[] = [
  'This is a public demo of Termates, provided by Xen IT Systems.',
  'All data is fictional and is deleted and reset every night at 12:00 AM (UTC+8).',
  'This demo runs in your own browser with fictional sample data. Nothing you type is sent to other visitors. Don’t enter real secrets or credentials anyway.',
  'The demo is provided "as is", without warranty, and may be unavailable at any time.',
  'Features that send email, contact other people or move money are switched off.',
];
