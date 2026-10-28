import React from 'react';
import { Link } from 'react-router-dom';

interface Props { children: React.ReactNode; moduleName: string }
interface State { failed: boolean }

/** Prevent a module rendering exception from blanking the entire ERP workspace. */
export class ModuleErrorBoundary extends React.Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" className="max-w-3xl mx-auto rounded-xl bg-slate-900 border border-amber-700/60 p-6 text-slate-100 space-y-3">
        <h2 className="text-lg font-semibold">{this.props.moduleName} could not be displayed</h2>
        <p className="text-sm text-slate-300">
          A page rendering error occurred. Your company records have not been changed by this error.
          Try again, or return to your dashboard and report what happened during beta testing.
        </p>
        <div className="flex gap-3 items-center">
          <button type="button" onClick={() => this.setState({ failed: false })}
            className="px-3 py-2 text-sm bg-blue-600 rounded-lg">Retry page</button>
          <Link to="/dashboard" className="px-3 py-2 text-sm bg-slate-800 rounded-lg">Back to dashboard</Link>
        </div>
      </section>
    );
  }
}
