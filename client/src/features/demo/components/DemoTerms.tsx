import { useState } from 'react';

import {
  DEMO_PATH,
  DEMO_SHORT_TERMS,
  DEMO_TERMS_AGREED_KEY,
  DEMO_TERMS_HREF,
  DEMO_TERMS_INTRO,
  DEMO_TERMS_SECTIONS,
  DEMO_TERMS_UPDATED,
} from '../terms';
import '../styles.css';

/** Today in Philippine time; an agreement never carries over to another day. */
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(Date.now());

const readAgreed = () => {
  try {
    return window.sessionStorage.getItem(DEMO_TERMS_AGREED_KEY) === today();
  } catch {
    return false;
  }
};

const FullTerms: React.FC = () => (
  <main className="demo-terms">
    <article className="demo-terms__sheet">
      <a className="demo-terms__link" href={DEMO_PATH}>
        Back to the demo
      </a>
      <h1>Termates Demo Terms of Use</h1>
      <p className="demo-terms__updated">{DEMO_TERMS_UPDATED}</p>
      <p>{DEMO_TERMS_INTRO}</p>
      <ol>
        {DEMO_TERMS_SECTIONS.map(([title, body]) => (
          <li key={title}>
            <strong>{title}</strong> {body}
          </li>
        ))}
      </ol>
      <a className="demo-terms__link" href={DEMO_PATH}>
        Back to the demo
      </a>
      <a className="demo-terms__link" href="/privacy.html">
        Privacy Policy
      </a>
    </article>
  </main>
);

const Agreement: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const [ticked, setTicked] = useState(false);

  return (
    <main className="demo-terms">
      <form
        className="demo-terms__sheet"
        onSubmit={(event) => {
          event.preventDefault();
          if (ticked) onOpen();
        }}
      >
        <h1>Demo terms</h1>
        <ul>
          {DEMO_SHORT_TERMS.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ul>
        <label className="demo-terms__agree">
          <input
            checked={ticked}
            onChange={(event) => setTicked(event.target.checked)}
            required
            type="checkbox"
          />
          I have read and agree to the Demo Terms of Use
        </label>
        <button className="demo-terms__open" disabled={!ticked} type="submit">
          Open the demo
        </button>
        <a className="demo-terms__link" href={DEMO_TERMS_HREF}>
          Read the full Demo Terms of Use
        </a>
        <a className="demo-terms__link" href="/privacy.html">
          Privacy Policy
        </a>
      </form>
    </main>
  );
};

interface DemoTermsGateProps {
  children: React.ReactNode;
}

/** Nothing of the demo mounts until the visitor agrees to its terms. */
export const DemoTermsGate: React.FC<DemoTermsGateProps> = ({ children }) => {
  const [agreed, setAgreed] = useState(readAgreed);
  const { pathname, search } = window.location;

  if (pathname.startsWith(`${DEMO_PATH}/terms`) || new URLSearchParams(search).has('terms')) {
    return <FullTerms />;
  }

  if (agreed) {
    return <>{children}</>;
  }

  const open = () => {
    try {
      window.sessionStorage.setItem(DEMO_TERMS_AGREED_KEY, today());
    } catch {
      // Storage is blocked: the agreement holds until the page is left.
    }
    setAgreed(true);
  };

  return <Agreement onOpen={open} />;
};
