import React from "react";
import { AlertTriangle, RefreshCw, Download } from "lucide-react";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Erro inesperado na interface.",
    };
  }

  componentDidCatch(error, info) {
    console.error("Compasso ErrorBoundary:", error, info);
  }

  handleExportLocal = () => {
    try {
      const raw = localStorage.getItem("vaultfin_pro_state_v3") || "{}";
      const blob = new Blob([raw], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `compasso-recuperacao-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {}
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen bg-[#FAFAF9] dark:bg-[#111113] text-[#18181B] dark:text-[#ECECEF] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#18181B] border border-stone-200 dark:border-[#2E2E34] rounded-[10px] p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-rose-700 dark:text-rose-400">
            <AlertTriangle className="w-5 h-5 shrink-0" strokeWidth={1.5} />
            <h1 className="text-base font-semibold">Algo interrompeu a tela</h1>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Seus dados locais continuam salvos no navegador. Recarregue a página ou baixe uma cópia de segurança antes de tentar novamente.
          </p>
          <div className="p-3 rounded-lg bg-[#F4F4F2] dark:bg-[#222226] text-xs font-mono text-zinc-700 dark:text-zinc-300 break-words">
            {this.state.errorMessage}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary px-4 py-2 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
              Recarregar
            </button>
            <button
              type="button"
              onClick={this.handleExportLocal}
              className="btn-secondary px-4 py-2 text-xs"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
              Baixar backup local
            </button>
          </div>
        </div>
      </div>
    );
  }
}
