import { Component } from 'react';
import { AlertTriangle, ArrowLeft, ChevronDown, ChevronUp, Loader2, RotateCcw } from 'lucide-react';
import { isChunkLoadError, triggerGuardedChunkReload } from '../utils/lazyWithRetry.js';

export default class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      reloadingChunk: false,
      errorMessage: '',
      rawError: '',
      errorStack: '',
      detailsOpen: false,
    };
  }

  static getDerivedStateFromError(error) {
    const rawMsg = error?.message ? String(error.message) : String(error || 'Unknown error');
    const stackSnippet = error?.stack
      ? String(error.stack).split('\n').slice(0, 5).join('\n')
      : '';
    return {
      hasError: true,
      reloadingChunk: isChunkLoadError(error),
      errorMessage:
        import.meta.env?.DEV && rawMsg
          ? rawMsg.slice(0, 200)
          : 'An unexpected hiccup interrupted this screen. Your saved progress is safe.',
      rawError: rawMsg.slice(0, 320),
      errorStack: stackSnippet.slice(0, 600),
      detailsOpen: false,
    };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info?.componentStack || '');
    if (isChunkLoadError(error)) {
      const reloaded = triggerGuardedChunkReload();
      if (!reloaded) {
        this.setState({ reloadingChunk: false });
      }
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.routeKey !== this.props.routeKey && this.state.hasError) {
      this.setState({
        hasError: false,
        errorMessage: '',
        rawError: '',
        errorStack: '',
        detailsOpen: false,
      });
    }
  }

  handleGoHub = () => {
    this.setState({
      hasError: false,
      errorMessage: '',
      rawError: '',
      errorStack: '',
      detailsOpen: false,
    });
    if (typeof this.props.onGoHome === 'function') {
      this.props.onGoHome();
    } else if (typeof window !== 'undefined') {
      window.location.assign('/');
    }
  };

  render() {
    if (this.state.hasError && this.state.reloadingChunk) {
      return (
        <div
          role="status"
          data-testid="chunk-reload-recovery"
          className="min-h-[60vh] flex items-center justify-center px-4 py-12"
        >
          <div className="w-full max-w-sm rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-cyan-400/35 px-6 py-7 text-center shadow-2xl space-y-3">
            <Loader2 className="w-7 h-7 text-cyan-300 animate-spin mx-auto" />
            <div className="font-display text-sm font-black uppercase tracking-wider text-white">
              Updating to Latest Version…
            </div>
            <p className="text-xs text-slate-300">
              Refreshing newly deployed game assets.
            </p>
          </div>
        </div>
      );
    }

    if (this.state.hasError) {
      return (
        <div
          role="alert"
          data-testid="global-error-boundary"
          className="min-h-[60vh] flex items-center justify-center px-4 py-12"
        >
          <div className="w-full max-w-lg rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-rose-400/35 ring-1 ring-inset ring-white/10 px-6 py-8 text-center shadow-[0_20px_60px_rgba(0,0,0,0.6)] space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/40 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6 text-rose-400" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-black uppercase tracking-wide text-white">
                Something went wrong
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                data-testid="error-boundary-retry-btn"
                onClick={() =>
                  this.setState({
                    hasError: false,
                    errorMessage: '',
                    rawError: '',
                    errorStack: '',
                    detailsOpen: false,
                  })
                }
                className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-400 to-sky-300 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(34,211,238,0.3)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry
              </button>
              <button
                type="button"
                data-testid="error-boundary-hub-btn"
                onClick={this.handleGoHub}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-white/15 text-slate-100 text-xs font-bold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
                Back to Hub
              </button>
            </div>

            {this.state.rawError && (
              <div className="pt-2 border-t border-white/10 text-left">
                <button
                  type="button"
                  data-testid="error-boundary-details-toggle"
                  onClick={() =>
                    this.setState((prev) => ({ detailsOpen: !prev.detailsOpen }))
                  }
                  className="mx-auto flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  <span>Error Details</span>
                  {this.state.detailsOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                {this.state.detailsOpen && (
                  <pre
                    data-testid="error-boundary-details-body"
                    className="mt-2.5 p-3 rounded-xl bg-slate-950/90 border border-rose-400/25 text-[11px] font-mono text-rose-200 whitespace-pre-wrap break-words max-h-40 overflow-y-auto"
                  >
                    {this.state.rawError}
                    {this.state.errorStack ? `\n\n${this.state.errorStack}` : ''}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
