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

    // Intercepta erros HTTP 500+ em chamadas /api/* para abrir chamado automático com os detalhes
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await originalFetch(...args);
      try {
        const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] as Request)?.url || "";
        if (response.status >= 500 && reqUrl.includes("/api/") && !reqUrl.includes("/api/chamados")) {
          const clone = response.clone();
          const bodyText = await clone.text().catch(() => "");
          sendAutoTicket(
            `[Erro API ${response.status}] ${reqUrl}`,
            `Falha na requisição para ${reqUrl} (HTTP ${response.status}).\nResposta do servidor:\n${bodyText.slice(0, 1500)}`
          );
        }
      } catch {}
      return response;
    };

    return () => {
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
      window.fetch = originalFetch;
    };
  }, []);

  return null;
}
