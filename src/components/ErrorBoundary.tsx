import React from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  State
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Une erreur inattendue est survenue.',
    };
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {error?: string; operationType?: string};
        if (parsed.error) {
          friendly = `Accès protégé (${parsed.operationType || 'opération'}) : ${parsed.error}`;
        }
      } catch {
        // Keep raw message
      }

      return (
        <div className="min-h-screen bg-[#0A0A0A] text-[#FAF7F2] flex items-center justify-center p-6">
          <div className="jlk-glass max-w-lg w-full rounded-2xl p-8 space-y-5">
            <div className="flex items-center gap-3 text-[#D4AF37]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="font-display text-2xl">Protection JLK Services</h2>
            </div>
            <p className="text-sm text-[#FAF7F2]/80 leading-relaxed break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="jlk-gold-btn inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
            >
              <RotateCcw className="w-4 h-4" />
              Réinitialiser l’interface
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
