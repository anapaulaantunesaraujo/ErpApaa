"use client";

import { useState, useEffect } from "react";
import type { SessionUser } from "@/lib/auth";
import {
  LifeBuoy,
  Plus,
  Search,
  Copy,
  Check,
  MessageSquare,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  X,
  RefreshCw,
} from "lucide-react";

interface Ticket {
  id: string;
  codigo: number;
  titulo: string;
  descricao: string;
  origem: "MANUAL" | "AUTOMATICO";
  status: string;
  severidade: string;
  url?: string | null;
  stackTrace?: string | null;
  logs?: string | null;
  usuarioNome?: string | null;
  resposta?: string | null;
  respondidoEm?: string | null;
  createdAt: string;
}

export default function ChamadosClient({ user }: { user: SessionUser }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Filtros
  const [busca, setBusca] = useState("");
  const [statusFilter, setStatusFilter] = useState("TODOS");
  const [origemFilter, setOrigemFilter] = useState("TODOS");

  // Modal Novo Chamado
  const [showNewModal, setShowNewModal] = useState(false);
  const [newForm, setNewForm] = useState({ titulo: "", descricao: "", severidade: "MEDIA" });
  const [savingNew, setSavingNew] = useState(false);

  // Modal Resposta em Lote
  const [showReplyModal, setShowReplyModal] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replyStatus, setReplyStatus] = useState("RESOLVIDO");
  const [savingReply, setSavingReply] = useState(false);

  const loadTickets = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/chamados");
      const data = await res.json();
      if (data.items) setTickets(data.items);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
  }, []);

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter !== "TODOS" && t.status !== statusFilter) return false;
    if (origemFilter !== "TODOS" && t.origem !== origemFilter) return false;
    if (busca.trim()) {
      const q = busca.trim().toLowerCase();
      const hay = [t.titulo, t.descricao, t.url, t.usuarioNome, t.resposta, String(t.codigo)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredTickets.length && filteredTickets.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredTickets.map((t) => t.id));
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNew(true);
    try {
      const res = await fetch("/api/chamados", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newForm,
          origem: "MANUAL",
          url: window.location.href,
          usuarioNome: user.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedback({ type: "success", text: "Chamado aberto com sucesso!" });
      setShowNewModal(false);
      setNewForm({ titulo: "", descricao: "", severidade: "MEDIA" });
      loadTickets();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message || "Erro ao abrir chamado." });
    } finally {
      setSavingNew(false);
    }
  };

  const handleBatchReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setSavingReply(true);
    try {
      const res = await fetch("/api/chamados", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: selectedIds,
          resposta: replyText,
          status: replyStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedback({ type: "success", text: data.message });
      setShowReplyModal(false);
      setReplyText("");
      setSelectedIds([]);
      loadTickets();
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message || "Erro ao responder chamados." });
    } finally {
      setSavingReply(false);
    }
  };

  const handleExportSelectedPrompt = async () => {
    const selected = tickets.filter((t) => selectedIds.includes(t.id));
    if (selected.length === 0) return;

    const lines: string[] = [
      `# RELATÓRIO DE CHAMADOS SELECIONADOS — ERP APAA`,
      `Gerado em: ${new Date().toLocaleString("pt-BR")}`,
      `Total de chamados selecionados: ${selected.length}`,
      ``,
      `Por favor, analise e corrija os seguintes chamados:`,
      ``,
    ];

    for (const t of selected) {
      lines.push(`## Chamado #${t.codigo} — ${t.titulo}`);
      lines.push(`- **Origem**: ${t.origem} | **Status**: ${t.status} | **Severidade**: ${t.severidade}`);
      lines.push(`- **Data**: ${new Date(t.createdAt).toLocaleString("pt-BR")} | **Usuário**: ${t.usuarioNome || "-"}`);
      if (t.url) lines.push(`- **URL**: ${t.url}`);
      lines.push(`\n**Descrição:**\n${t.descricao}`);
      if (t.stackTrace) lines.push(`\n**Stack Trace:**\n\`\`\`\n${t.stackTrace}\n\`\`\``);
      if (t.logs) lines.push(`\n**Logs:**\n\`\`\`\n${t.logs}\n\`\`\``);
      if (t.resposta) lines.push(`\n**Resposta anterior:**\n${t.resposta}`);
      lines.push(`\n---\n`);
    }

    const promptText = lines.join("\n");
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      setFeedback({
        type: "success",
        text: `Prompt com ${selected.length} chamado(s) copiado para a área de transferência!`,
      });
      setTimeout(() => setCopiedPrompt(false), 3000);
    } catch {
      setFeedback({ type: "error", text: "Não foi possível copiar automaticamente." });
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl flex items-center justify-between text-xs font-semibold shadow-sm ${
            feedback.type === "success" ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="px-2 py-0.5 rounded bg-black/15 cursor-pointer">
            Fechar
          </button>
        </div>
      )}

      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border border-border p-5 rounded-2xl shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B3D91] text-white flex items-center justify-center shadow-sm">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">Central de Chamados & Erros Automáticos</h1>
            <p className="text-xs text-muted-foreground">
              Abra chamados manuais ou acompanhe erros capturados automaticamente pelo sistema com logs técnicos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadTickets}
            className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
          <button
            onClick={() => setShowNewModal(true)}
            className="px-4 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Abrir Novo Chamado</span>
          </button>
        </div>
      </div>

      {/* Barra de Ações em Lote (quando há chamados selecionados) */}
      {selectedIds.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-bold text-[#0B3D91]">
            {selectedIds.length} chamado(s) selecionado(s)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportSelectedPrompt}
              className="px-3.5 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPrompt ? "Prompt Copiado!" : "Exportar Selecionados como Prompt"}</span>
            </button>
            <button
              onClick={() => setShowReplyModal(true)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Responder Selecionados em Lote</span>
            </button>
            <button
              onClick={() => setSelectedIds([])}
              className="px-3 py-2 rounded-xl border border-blue-300 bg-white text-[#0B3D91] font-semibold cursor-pointer"
            >
              Desmarcar
            </button>
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-card border border-border rounded-2xl p-3 shadow-xs grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs items-end">
        <div className="sm:col-span-2">
          <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Buscar</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filtrar por código, título, descrição ou usuário..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
            />
          </div>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
          >
            <option value="TODOS">Todos</option>
            <option value="ABERTO">Aberto</option>
            <option value="RESPONDIDO">Respondido</option>
            <option value="RESOLVIDO">Resolvido</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Origem</label>
          <select
            value={origemFilter}
            onChange={(e) => setOrigemFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
          >
            <option value="TODOS">Todas</option>
            <option value="MANUAL">Manual</option>
            <option value="AUTOMATICO">Erro Automático</option>
          </select>
        </div>
      </div>

      {/* Tabela de Chamados */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[850px]">
            <thead className="bg-[#0B3D91] text-white uppercase font-bold">
              <tr>
                <th className="py-2.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={filteredTickets.length > 0 && selectedIds.length === filteredTickets.length}
                    onChange={toggleSelectAll}
                    className="cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3">Código</th>
                <th className="py-2.5 px-3">Data</th>
                <th className="py-2.5 px-3">Origem</th>
                <th className="py-2.5 px-3">Título / Detalhes</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Resposta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center">
                    <Loader2 className="w-5 h-5 animate-spin text-[#0B3D91] mx-auto" />
                  </td>
                </tr>
              ) : filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-foreground">
                    Nenhum chamado encontrado.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((t) => (
                  <tr
                    key={t.id}
                    className={`hover:bg-slate-50 transition-colors ${
                      selectedIds.includes(t.id) ? "bg-blue-50/50" : ""
                    }`}
                  >
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(t.id)}
                        onChange={() => toggleSelect(t.id)}
                        className="cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-[#0B3D91]">#{t.codigo}</td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap">
                      {new Date(t.createdAt).toLocaleString("pt-BR")}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.origem === "AUTOMATICO"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-blue-100 text-blue-900"
                        }`}
                      >
                        {t.origem === "AUTOMATICO" && <AlertTriangle className="w-3 h-3" />}
                        {t.origem}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-[340px]">
                      <p className="font-bold text-foreground">{t.titulo}</p>
                      <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">{t.descricao}</p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.status === "RESOLVIDO"
                            ? "bg-emerald-100 text-emerald-800"
                            : t.status === "RESPONDIDO"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {t.status === "RESOLVIDO" && <CheckCircle2 className="w-3 h-3" />}
                        {t.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-[240px] text-muted-foreground">
                      {t.resposta ? <p className="line-clamp-2 text-foreground">{t.resposta}</p> : "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Abrir Novo Chamado */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">Abrir Novo Chamado</h3>
              <button onClick={() => setShowNewModal(false)} className="text-muted-foreground cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateTicket} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Título</label>
                <input
                  type="text"
                  required
                  placeholder="Resumo do problema ou solicitação"
                  value={newForm.titulo}
                  onChange={(e) => setNewForm({ ...newForm, titulo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Severidade</label>
                <select
                  value={newForm.severidade}
                  onChange={(e) => setNewForm({ ...newForm, severidade: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="BAIXA">Baixa</option>
                  <option value="MEDIA">Média</option>
                  <option value="ALTA">Alta</option>
                  <option value="CRITICA">Crítica</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Descrição Detalhada</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Descreva o ocorrido, tela e passos para reproduzir..."
                  value={newForm.descricao}
                  onChange={(e) => setNewForm({ ...newForm, descricao: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="px-5 py-2 rounded-xl bg-[#0B3D91] text-white font-bold cursor-pointer"
                >
                  {savingNew ? "Salvando..." : "Abrir Chamado"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Responder Vários Chamados em Lote */}
      {showReplyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">
                Responder {selectedIds.length} Chamado(s) em Lote
              </h3>
              <button onClick={() => setShowReplyModal(false)} className="text-muted-foreground cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBatchReply} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Novo Status</label>
                <select
                  value={replyStatus}
                  onChange={(e) => setReplyStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="RESPONDIDO">Respondido</option>
                  <option value="RESOLVIDO">Resolvido</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Resposta para todos os selecionados</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Digite a resposta que será aplicada a todos os chamados selecionados..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReplyModal(false)}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingReply}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  {savingReply ? "Aplicando..." : `Responder Todos (${selectedIds.length})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
