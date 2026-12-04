"use client";

import { useEffect } from "react";

const reportedErrors = new Set<string>();

export default function GlobalErrorReporter() {
  useEffect(() => {
    const sendAutoTicket = (titulo: string, descricao: string, stackTrace?: string) => {
      const fingerprint = `${titulo}::${descricao}`.slice(0, 180);
      if (reportedErrors.has(fingerprint)) return;
      reportedErrors.add(fingerprint);

      fetch("/api/chamados", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo: titulo.slice(0, 180),
          descricao,
          origem: "AUTOMATICO",
          severidade: "ALTA",
          url: typeof window !== "undefined" ? window.location.href : "",
          stackTrace: stackTrace || "",
          logs: `UserAgent: ${typeof navigator !== "undefined" ? navigator.userAgent : ""}\nTimestamp: ${new Date().toISOString()}`,
        }),
      }).catch(() => {});
    };

    const handleWindowError = (event: ErrorEvent) => {
      const msg = event.message || "Erro inesperado de execução no navegador";
      if (msg.includes("ResizeObserver")) return;
      sendAutoTicket(
        `[Erro Automático] ${msg}`,
        `Arquivo: ${event.filename || "desconhecido"} (linha ${event.lineno || 0}:${event.colno || 0})\nMensagem: ${msg}`,
        event.error?.stack
      );
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg = reason?.message || String(reason || "Promise rejeitada sem tratamento");
      sendAutoTicket(
        `[Erro Assíncrono] ${msg}`,
        `Exceção não tratada em operação assíncrona:\n${msg}`,
        reason?.stack
      );
    };

    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  return null;
}
