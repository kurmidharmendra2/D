import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { toSafeErrorText } from '../utils/safeFetchJson';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Automatically resets error state when this key changes (e.g., switching tabs/modules). */
  resetKey?: string;
  /** Renders a compact in-workspace recovery card instead of replacing the entire shell. */
  inline?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  lastResetKey?: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      lastResetKey: props.resetKey,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState
  ): Partial<ErrorBoundaryState> | null {
    if (props.resetKey !== undefined && props.resetKey !== state.lastResetKey) {
      return {
        hasError: false,
        errorMessage: '',
        lastResetKey: props.resetKey,
      };
    }
    return null;
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  private handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      let parsedError: { error?: unknown; operationType?: string; path?: string } | null = null;
      try {
        parsedError = JSON.parse(this.state.errorMessage);
      } catch {
        parsedError = null;
      }

      const detail = parsedError?.error
        ? `${toSafeErrorText(parsedError.error, this.state.errorMessage)} (${parsedError.operationType ?? 'operation'} on ${parsedError.path ?? 'collection'})`
        : this.state.errorMessage;

      const isDomSyncError = /removeChild|insertBefore|NotFoundError/i.test(detail);

      const card = (
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h2 className="text-base font-bold">
              <span>{isDomSyncError ? 'View Refresh Required' : 'Operational Data Error'}</span>
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <span>
              {isDomSyncError
                ? 'A rapid view transition or browser translation update modified the screen. Click Recover View to restore safely without losing your session.'
                : detail}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Recover View</span>
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <span>Reload Workspace</span>
            </button>
          </div>
        </div>
      );

      if (this.props.inline) {
        return <div className="py-12 px-4 flex items-center justify-center">{card}</div>;
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          {card}
        </div>
      );
    }
    return this.props.children;
  }
}
