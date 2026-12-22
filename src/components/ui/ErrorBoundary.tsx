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
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-6 py-12 text-center"
        >
          <AlertTriangle className="w-8 h-8 text-rose-500 dark:text-rose-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
            {this.props.sectionLabel} could not be displayed.
          </p>
          <p className="max-w-md text-xs text-rose-700 dark:text-rose-300">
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
