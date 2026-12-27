import { useState } from 'react';

import { Button } from '@/components';

/** Take a copy of your data, or delete the account and its workspace. */
export const DataRights: React.FC = () => {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const remove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (typed !== 'DELETE') return;
    setBusy(true);
    const response = await fetch('/auth/account', {
      body: JSON.stringify({ confirm: typed }),
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      method: 'DELETE',
    });
    if (response.ok) {
      window.location.assign('/');
      return;
    }
    setBusy(false);
    setError('The account could not be deleted. Email us and we will do it.');
  };

  return (
    <section className="account-section">
      <h3>Your data</h3>
      <p>
        <a download href="/auth/account/data">
          Download my data
        </a>{' '}
        ·{' '}
        <a download href="/auth/account/files">
          Download my workspace files
        </a>
      </p>
      <form onSubmit={remove}>
        <p className="account-muted">
          Deleting removes your account, workspace and files. It cannot be undone. Type DELETE to
          confirm.
        </p>
        <input
          aria-label="Type DELETE to confirm"
          autoComplete="off"
          onChange={(event) => setTyped(event.target.value)}
          value={typed}
        />{' '}
        <Button disabled={typed !== 'DELETE'} loading={busy} type="submit" variant="danger">
          Delete my account
        </Button>
        {error ? <p role="alert">{error}</p> : null}
      </form>
    </section>
  );
};
