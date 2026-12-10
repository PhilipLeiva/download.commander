import React from 'react';

interface State {
  error: Error | null;
}

/** Shows the error instead of a blank page if rendering fails. */
export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen bg-violet-950 text-violet-100 flex items-center justify-center p-6">
        <div className="max-w-lg bg-slate-900 border border-slate-700 rounded-xl p-6 space-y-3">
          <h1 className="text-xl font-bold text-red-400">Something went wrong</h1>
          <pre className="text-xs text-slate-300 whitespace-pre-wrap break-words">{this.state.error.message}</pre>
          <div className="flex gap-2">
            <button
              onClick={() => this.setState({ error: null })}
              className="px-3 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-sm cursor-pointer"
            >
              Try again
            </button>
            <button
              onClick={() => {
                localStorage.removeItem('dl-commander-config');
                location.reload();
              }}
              className="px-3 py-1.5 rounded bg-red-700 hover:bg-red-600 text-sm cursor-pointer"
            >
              Reset saved settings and reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
