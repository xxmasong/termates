export const DEMO_PATH = '/demo';

/** A query string, so it loads on any server that serves /demo. */
export const DEMO_TERMS_HREF = '/demo?terms';

export const DEMO_TERMS_AGREED_KEY = 'termates.demo.agreed';

export const DEMO_SHORT_TERMS: readonly string[] = [
  'This is a shared public demo of Termates, provided by Xen IT Systems.',
  'All data is fictional and is deleted and reset every night at 12:00 AM (Philippine time).',
  'Other visitors can see and change anything you enter. Don’t enter personal, financial or confidential information.',
  'The demo is provided "as is", without warranty, and may be unavailable at any time.',
  'Features that send email, contact other people or move money are switched off.',
];

export const DEMO_TERMS_UPDATED = 'Last updated: December 27, 2026';

export const DEMO_TERMS_INTRO =
  'These Demo Terms of Use ("Terms") govern your access to and use of the public demonstration environment of Termates (the "Demo"), operated by Xen IT Systems ("we", "us"). By opening the Demo you agree to these Terms. If you do not agree, do not use the Demo.';

export const DEMO_TERMS_SECTIONS: ReadonlyArray<readonly [title: string, body: string]> = [
  [
    'Purpose.',
    'The Demo exists only so you can evaluate Termates. It is not a production service, and nothing in it creates any account, subscription or other relationship between you and us.',
  ],
  [
    'Shared, fictional data.',
    'The Demo uses a shared account filled with fictional sample data. Any resemblance to real persons, businesses or events is coincidental. Other visitors use the same account at the same time and can view, change or delete anything in it.',
  ],
  [
    'Your content.',
    'Do not enter personal data, financial details, passwords, confidential information or anything you would not want to be public. Anything you enter may be seen by other visitors and is permanently deleted at the nightly reset. You grant us no rights in it beyond what is needed to display it in the Demo until that reset.',
  ],
  [
    'Nightly reset and maintenance.',
    'The Demo is reset every day at 12:00 AM Philippine time (UTC+8). During the reset, which normally takes about five minutes, the Demo is read-only and actions are disabled.',
  ],
  [
    'Acceptable use.',
    'You must not: (a) attempt to gain unauthorized access to any system or data; (b) probe, scan, load-test or disrupt the Demo; (c) upload malicious code or unlawful, abusive or infringing material; (d) use the Demo to send spam or contact third parties; or (e) use automated means to access the Demo except as we permit. We may block access for any breach.',
  ],
  [
    'Disabled features.',
    'In the Demo, sending email, contacting other people, submitting forms to third parties, processing payments and similar actions are disabled or simulated. Nothing you do in the Demo has effect outside it.',
  ],
  [
    'No advice.',
    'Content in the Demo is illustrative only and is not financial, legal, career or other professional advice.',
  ],
  [
    'No warranty.',
    'The Demo is provided "as is" and "as available", without warranties of any kind, express or implied, including fitness for a particular purpose, accuracy and availability. We may change, suspend or remove the Demo at any time without notice.',
  ],
  [
    'Limitation of liability.',
    'To the fullest extent permitted by law, we are not liable for any indirect, incidental, special or consequential damages, or for any loss of data, arising from your use of the Demo. Our total liability for any claim relating to the Demo is limited to zero, as the Demo is provided free of charge.',
  ],
  [
    'Privacy.',
    'We record basic technical information (such as IP address, browser type and time of access) to keep the Demo secure and working. We do not sell this information.',
  ],
  [
    'Changes.',
    'We may update these Terms at any time. The version shown at /demo/terms applies each time you open the Demo.',
  ],
  ['Governing law.', 'These Terms are governed by the laws of the Republic of the Philippines.'],
  ['Contact.', 'Questions about these Terms: masongxeno@gmail.com.'],
];
