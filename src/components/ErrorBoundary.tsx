import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Unhandled application error:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-[#08130E] text-stone-100 p-6">
          <div className="max-w-md w-full bg-[#0F2119] border border-stone-700 rounded-xl p-6 space-y-4 shadow-2xl text-center">
            <h1 className="font-display text-2xl font-bold text-amber-300">
              Connection Interrupted
            </h1>
            <p className="text-sm text-stone-300 leading-relaxed">
              Something went wrong while syncing your match with the table server.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Reload Table
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
