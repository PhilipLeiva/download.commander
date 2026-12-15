import React, { useState } from 'react';
import { login } from '../lib/runner';
import { button, FIELD } from './ui';

/** Shown in place of container features until the access token has been entered. */
const SignInForm: React.FC<{ title: string; reload: () => void }> = ({ title, reload }) => {
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = await login(token);
    if (problem) return setError(problem);
    setToken('');
    reload();
  };

  return (
    <form onSubmit={submit} className="mt-6 bg-slate-800/50 rounded-xl border border-slate-700 p-4 text-left">
      <label htmlFor="auth-token" className="block text-xs font-semibold text-slate-200 mb-1">
        {title}
      </label>
      <p className="text-xs text-slate-400 mb-2">This is the AUTH_TOKEN set in compose.yaml or your environment.</p>
      <div className="flex gap-2">
        <input
          id="auth-token"
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoComplete="current-password"
          className={`${FIELD} min-w-0 flex-1 px-3 py-2 text-sm`}
        />
        <button type="submit" disabled={!token} className={button('primary', 'md')}>
          Sign in
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {error}
        </p>
      )}
    </form>
  );
};

export default SignInForm;
