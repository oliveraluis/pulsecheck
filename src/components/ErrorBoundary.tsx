import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'Ocurrió un error inesperado.';
    try {
      const parsed = JSON.parse(readable);
      if (parsed?.error) {
        readable = `Error de acceso (${parsed.operationType || 'operación'}): ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('PulseCheck ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#1D2125] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-lg bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6">
            <div className="flex items-center gap-3 text-[#DE350B] dark:text-[#F87168]">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h2 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                Algo interrumpió la vista
              </h2>
            </div>
            <p className="mt-3 text-sm text-[#5E6C84] dark:text-[#8C9BAB] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-sm font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition"
            >
              <RotateCcw className="h-4 w-4" />
              Recargar PulseCheck
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
