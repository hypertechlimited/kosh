import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';

interface ErrorBoundaryProps {
  sectionLabel: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Kosh view crashed: ${this.props.sectionLabel}`, error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-status-critical-soft px-6 py-12 text-center"
        >
          <AlertTriangle className="w-8 h-8 text-rose-500 dark:text-rose-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-status-critical">
            {this.props.sectionLabel} could not be displayed.
          </p>
          <p className="max-w-md text-xs text-status-critical">
            Your ledger data is safe on this device. Reload the section, or restart the app if the
            problem repeats.
          </p>
          <Button variant="secondary" size="sm" onClick={this.handleReset}>
            Try again
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
