import { Component } from 'react';
import { AlertTriangle, ArrowLeft, RotateCcw } from 'lucide-react';

export default class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage:
        import.meta.env?.DEV && error?.message
          ? String(error.message).slice(0, 200)
          : 'An unexpected hiccup interrupted this screen. Your saved progress is safe.',
    };
  }

  componentDidCatch(error) {
    if (import.meta.env?.DEV) {
      console.error('[ErrorBoundary]', error);
    }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.routeKey !== this.props.routeKey && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  handleGoHub = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onGoHome === 'function') {
      this.props.onGoHome();
    } else if (typeof window !== 'undefined') {
      window.location.assign('/');
    }
  };

  render() {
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
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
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
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
