import { ROUTES } from '@/constants';
import { COMPANY_LINKS, COPY } from '../constants';
import { ThemeToggle } from './ThemeToggle';
import { XenMark } from './XenMark';
interface LandingFooterProps {
  children?: never;
}
export const LandingFooter: React.FC<LandingFooterProps> = () => (
  <footer className="landing-footer">
    <div>
      <span className="landing-brand">
        <XenMark />
        <span className="landing-brand__text">
          <span className="landing-brand__company">{COPY.company}</span>
          <span className="landing-brand__product">{COPY.brand}</span>
        </span>
      </span>
      <p>{COPY.footerTagline}</p>
    </div>
    <div className="landing-footer__columns">
      <nav>
        <h3>Product</h3>
        <div className="landing-footer__links">
          <a href="#features">Features</a>
          <a href="#chief-mate">The Chief Mate</a>
          <a href="#compare">Compare</a>
          <a href="#pricing">Pricing</a>
        </div>
      </nav>
      <nav>
        <h3>Resources</h3>
        <div className="landing-footer__links">
          <a href="#faq">FAQ</a>
          <a href="https://github.com/xxmasong/termates">GitHub</a>
        </div>
      </nav>
      <nav>
        <h3>{COPY.company}</h3>
        <div className="landing-footer__links">
          {COMPANY_LINKS.map((link) => (
            <a href={link.href} key={link.href}>
              {link.label}
            </a>
          ))}
        </div>
      </nav>
      <nav>
        <h3>Account</h3>
        <div className="landing-footer__links">
          <a href={ROUTES.LOGIN}>{COPY.signIn}</a>
          <a href={ROUTES.SIGNUP}>{COPY.getStarted}</a>
        </div>
      </nav>
    </div>
    <div className="landing-footer__bottom">
      <p>
        {COPY.footer} <span className="landing-footer__company">{COPY.footerCompany}</span>
      </p>
      <nav aria-label="Legal" className="landing-footer__legal">
        <a href="/terms.html">Terms</a>
        <a href="/privacy.html">Privacy</a>
      </nav>
      <ThemeToggle />
    </div>
  </footer>
);
