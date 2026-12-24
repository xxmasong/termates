import { Icon } from '@/components';

import {
  DEMO_BANNER_DETAIL,
  DEMO_BANNER_LEAD,
  DEMO_SIGNUP_LABEL,
  DEMO_SIGNUP_PATH,
} from '../constants';
import { useDemoBanner } from '../hooks';
import '../styles.css';

interface DemoBannerProps {
  children?: never;
}

export const DemoBanner: React.FC<DemoBannerProps> = () => {
  const { dismiss, open } = useDemoBanner();

  if (!open) {
    return null;
  }

  return (
    <aside aria-label="Demo notice" className="demo-banner">
      <span aria-hidden className="demo-banner__dot" />
      <p className="demo-banner__text" title={`${DEMO_BANNER_LEAD} · ${DEMO_BANNER_DETAIL}`}>
        <strong>{DEMO_BANNER_LEAD}</strong>
        <span className="demo-banner__detail"> · {DEMO_BANNER_DETAIL}</span>
      </p>
      <a className="demo-banner__link" href={DEMO_SIGNUP_PATH}>
        {DEMO_SIGNUP_LABEL}
        <Icon name="arrowR" size={12} />
      </a>
      <button
        aria-label="Dismiss demo notice"
        className="demo-banner__close"
        onClick={dismiss}
        type="button"
      >
        <Icon name="x" size={12} />
      </button>
    </aside>
  );
};
