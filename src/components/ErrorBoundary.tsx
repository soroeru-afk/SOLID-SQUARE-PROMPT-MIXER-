import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/** Catches unexpected runtime/render errors so the UI never collapses to a blank background. */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  declare props: { children: React.ReactNode };
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error);
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown) {
    console.error('Prompt Mixer UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full flex flex-col items-center justify-center p-6 bg-bg-base text-text-main font-mono gap-4">
          <div className="max-w-lg w-full border border-border-main bg-bg-panel p-6 flex flex-col gap-3">
            <div className="text-sm font-bold tracking-wider uppercase">
              RENDER RECOVERY
            </div>
            <p className="text-xs text-text-dim break-all">
              表示エラーが発生しましたが、データは保護されています。再読み込みして復旧してください。
            </p>
            {this.state.message && (
              <pre className="text-[11px] bg-bg-input border border-border-main p-2 overflow-auto max-h-32 text-text-main">
                {this.state.message}
              </pre>
            )}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-bold border border-border-main bg-bg-surface hover:bg-bg-input text-text-main cursor-pointer"
              >
                RELOAD
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
