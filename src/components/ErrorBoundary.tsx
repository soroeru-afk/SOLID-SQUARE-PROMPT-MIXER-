import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  declare state: ErrorBoundaryState;
  declare props: Readonly<ErrorBoundaryProps>;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'Unexpected application error';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    console.error('Unhandled UI Error caught by ErrorBoundary:', error, errorInfo);
  }

  handleReload = (): void => {
    try {
      window.location.reload();
    } catch {
      window.location.href = window.location.href;
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="fixed inset-0 z-[9999] flex items-center justify-center p-6 font-mono select-none bg-bg-base text-text-main"
      >
        <div className="w-full max-w-md border border-border-main bg-bg-panel p-6 shadow-xl">
          <div className="text-[11px] font-bold tracking-[0.18em] uppercase pb-3 mb-4 border-b border-border-main text-text-dim">
            SYSTEM RECOVERY // SOLID SQUARE PROMPT MIXER
          </div>

          <h1 className="text-sm font-bold tracking-wider uppercase mb-2 text-text-main">
            APPLICATION ERROR DETECTED
          </h1>
          <p className="text-xs leading-relaxed mb-4 text-text-dim">
            表示処理中に予期しないエラーが発生しました。保存済みデータは保護されています。再読み込みで復旧してください。
          </p>

          {this.state.errorMessage && (
            <pre className="text-[11px] leading-snug p-3 mb-5 border border-border-main bg-bg-input text-text-main overflow-auto max-h-28 whitespace-pre-wrap break-words select-text">
              {this.state.errorMessage}
            </pre>
          )}

          <button
            type="button"
            onClick={this.handleReload}
            className="w-full py-2.5 px-4 text-xs font-bold tracking-[0.2em] uppercase border border-text-main bg-text-main text-bg-base transition-opacity hover:opacity-85 cursor-pointer"
          >
            RELOAD
          </button>
        </div>
      </div>
    );
  }
}
