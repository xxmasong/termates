import { Spinner } from '@/components';

import type { OAuthProviderId } from '../types';

interface OAuthButtonsProps {
  mode: 'login' | 'signup';
  onSelect: (provider: OAuthProviderId) => void;
  pendingProvider?: OAuthProviderId | null;
}

const GoogleMark: React.FC = () => (
  <svg aria-hidden="true" className="auth-oauth__mark" viewBox="0 0 18 18">
    <text
      fill="currentColor"
      fontFamily="Arial, sans-serif"
      fontSize="16"
      fontWeight="700"
      x="1"
      y="14"
    >
      G
    </text>
  </svg>
);

const PROVIDERS: ReadonlyArray<{ id: OAuthProviderId; label: string; Mark: React.FC }> = [
  { id: 'google', label: 'Google', Mark: GoogleMark },
];

export const OAuthButtons: React.FC<OAuthButtonsProps> = ({ mode, onSelect, pendingProvider }) => {
  const verb = mode === 'login' ? 'Continue with' : 'Sign up with';
  return (
    <div className="auth-oauth">
      {PROVIDERS.map(({ id, label, Mark }) => (
        <button
          disabled={Boolean(pendingProvider)}
          key={id}
          onClick={() => onSelect(id)}
          type="button"
        >
          {pendingProvider === id ? <Spinner size={16} /> : <Mark />}
          {verb} {label}
        </button>
      ))}
    </div>
  );
};
