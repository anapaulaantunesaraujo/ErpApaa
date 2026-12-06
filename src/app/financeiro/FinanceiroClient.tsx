"use client";

import { useState, useEffect, useMemo } from "react";
import type { SessionUser } from "@/lib/auth";
import {
  Wallet,
  ArrowDownRight,
  ArrowUpRight,
  FileSpreadsheet,
  FolderArchive,
  Bot,
  Plus,
  Download,
  Send,
  UploadCloud,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  Loader2,
  Calendar,
  DollarSign,
  Search,
  Sparkles,
  Mail,
  CreditCard as CreditCardIcon,
  Landmark,
  PieChart,
  Tag,
  Receipt,
  Layers,
  ChevronRight,
  ExternalLink,
  Eye,
  Edit2,
  Trash2,
  X,
  Terminal,
  Copy,
  Check,
  RefreshCw,
  Lock,
  Unlock,
} from "lucide-react";

interface FinanceiroClientProps {
  user: SessionUser;
}

function formatCurrencyInput(value: number | string | null | undefined): string {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return "";
  return num.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function maskCurrencyInput(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  const num = parseInt(digits, 10) / 100;
  return num.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseCurrencyInput(formatted: string | number | null | undefined): number {
  if (typeof formatted === "number") return Number.isFinite(formatted) ? formatted : 0;
  if (!formatted) return 0;
  const cleaned = String(formatted).trim();
  if (!cleaned) return 0;
  // Se contém vírgula, assume formato pt-BR (1.596,10)
  if (cleaned.includes(",")) {
    const normalized = cleaned.replace(/\./g, "").replace(",", ".");
    const parsed = parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export default function FinanceiroClient({ user }: FinanceiroClientProps) {
  const [activeTab, setActiveTab] = useState<"pagar" | "receber" | "baixas" | "cartao" | "contas" | "extrato" | "ia" | "logs">("pagar");

  // Estados para Aba de Baixas & Liquidações
  const [baixasList, setBaixasList] = useState<any[]>([]);
  const [baixasFilters, setBaixasFilters] = useState({
    busca: "",
    tipo: "TODOS",
    forma: "TODOS",
    dataInicio: "",
    dataFim: "",
  });
  const [baixasSort, setBaixasSort] = useState<{
    key: "data" | "tipo" | "titulo" | "entidade" | "formaPagamento" | "valor";
    dir: "asc" | "desc";
  }>({ key: "data", dir: "desc" });

  const toggleBaixasSort = (key: "data" | "tipo" | "titulo" | "entidade" | "formaPagamento" | "valor") => {
    setBaixasSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }
    );
  };

  // Estados para Conciliação Automática e Manual do Extrato
  const [conciliatingAuto, setConciliatingAuto] = useState(false);
  const [conciliateSearch, setConciliateSearch] = useState("");
  const [conciliateOnlySameValue, setConciliateOnlySameValue] = useState(false);
  const [conciliateModal, setConciliateModal] = useState<{
    open: boolean;
    transaction: any;
    selectedId: string;
    saving: boolean;
  }>({
    open: false,
    transaction: null,
    selectedId: "",
    saving: false,
  });

  const handleAutoConciliate = async () => {
    setConciliatingAuto(true);
    try {
      const res = await fetch("/api/financeiro/conciliacao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "auto", mes: selectedMes, ano: selectedAno }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedbackMsg({ type: "success", text: data.message });
      await loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro na conciliação automática." });
    } finally {
      setConciliatingAuto(false);
    }
  };

  const handleSaveManualConciliation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conciliateModal.transaction) return;
    setConciliateModal((prev) => ({ ...prev, saving: true }));
    try {
      const isCredit = conciliateModal.transaction.valor > 0;
      const res = await fetch("/api/financeiro/conciliacao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "manual",
          transactionId: conciliateModal.transaction.id,
          payableId: !isCredit ? conciliateModal.selectedId || null : null,
          receivableId: isCredit ? conciliateModal.selectedId || null : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedbackMsg({ type: "success", text: data.message });
      setConciliateModal({ open: false, transaction: null, selectedId: "", saving: false });
      await loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao conciliar movimentação." });
    } finally {
      setConciliateModal((prev) => ({ ...prev, saving: false }));
    }
  };

  // Estados para Edição de Fechamento do Cartão, Sincronização de Faturas e Juros/Taxas
  const [syncingCardInvoices, setSyncingCardInvoices] = useState(false);
  const [editCardModal, setEditCardModal] = useState<{
    open: boolean;
    card: any;
    diaFechamento: number;
    diaVencimento: number;
    limite: string;
    saving: boolean;
  }>({
    open: false,
    card: null,
    diaFechamento: 5,
    diaVencimento: 15,
    limite: "",
    saving: false,
  });

  const [cardFeeModal, setCardFeeModal] = useState<{
    open: boolean;
    tipoTaxa: string;
    descricao: string;
    valor: string;
    saving: boolean;
  }>({
    open: false,
    tipoTaxa: "Juros / Encargos",
    descricao: "",
    valor: "",
    saving: false,
  });

  // Estados para Logs & Diagnóstico da IA
  const [logsData, setLogsData] = useState<any[]>([]);
  const [logsPromptMarkdown, setLogsPromptMarkdown] = useState<string>("");
  const [loadingLogs, setLoadingLogs] = useState<boolean>(false);
  const [logsFilter, setLogsFilter] = useState<string>("TODOS");
  const [logsTipoFilter, setLogsTipoFilter] = useState<string>("TODOS");
  const [logsDateFilter, setLogsDateFilter] = useState<string>("");
  const [logsSearch, setLogsSearch] = useState<string>("");
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);

  const fetchLogs = async () => {
    setLoadingLogs(true);
    try {
      const res = await fetch("/api/financeiro/logs");
      const data = await res.json();
      if (data.success) {
        setLogsData(data.logs || []);
        setLogsPromptMarkdown(data.promptMarkdown || "");
      }
    } catch (e) {
      console.error("Erro ao carregar logs:", e);
    } finally {
      setLoadingLogs(false);
    }
  };

  const handleCopyLogsPrompt = () => {
    if (!logsPromptMarkdown) return;
    navigator.clipboard.writeText(logsPromptMarkdown);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 3000);
  };

  const handleClearLogs = async () => {
    if (!window.confirm("Deseja realmente limpar todos os logs de auditoria?")) return;
    try {
      await fetch("/api/financeiro/logs", { method: "DELETE" });
      setLogsData([]);
      setLogsPromptMarkdown("");
    } catch {}
  };

  useEffect(() => {
    if (activeTab === "logs") {
      fetchLogs();
    }
  }, [activeTab]);

  // Dados de Contas a Pagar e Receber
  const [payables, setPayables] = useState<any[]>([]);
  const [receivables, setReceivables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Ordenação das tabelas de Contas a Pagar e Contas a Receber
  const [payableSort, setPayableSort] = useState<{
    key: "dataVencimento" | "fornecedorNome" | "descricao" | "categoria" | "documento" | "valorOriginal" | "status" | "conciliado";
    dir: "asc" | "desc";
  }>({ key: "dataVencimento", dir: "asc" });

  const togglePayableSort = (
    key: "dataVencimento" | "fornecedorNome" | "descricao" | "categoria" | "documento" | "valorOriginal" | "status" | "conciliado"
  ) => {
    setPayableSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }
    );
  };

  const [receivableSort, setReceivableSort] = useState<{
    key: "dataVencimento" | "clienteNome" | "descricao" | "numeroNf" | "valorOriginal" | "status" | "conciliado";
    dir: "asc" | "desc";
  }>({ key: "dataVencimento", dir: "asc" });

  const toggleReceivableSort = (
    key: "dataVencimento" | "clienteNome" | "descricao" | "numeroNf" | "valorOriginal" | "status" | "conciliado"
  ) => {
    setReceivableSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }
    );
  };

  const renderSortIcon = (colKey: string, activeKey: string, dir: "asc" | "desc") => {
    if (colKey !== activeKey) return <span className="ml-1 opacity-40 text-[10px]">↕</span>;
    return <span className="ml-1 text-[#00A6FF] text-[10px]">{dir === "asc" ? "▲" : "▼"}</span>;
  };

  // Filtros completos por aba
  const [payableFilters, setPayableFilters] = useState({
    busca: "",
    status: "TODOS",
    conciliado: "TODOS",
    dataInicio: "",
    dataFim: "",
  });

  const [receivableFilters, setReceivableFilters] = useState({
    busca: "",
    status: "TODOS",
    conciliado: "TODOS",
    dataInicio: "",
    dataFim: "",
  });

  const [cardFilters, setCardFilters] = useState({
    busca: "",
    categoria: "TODAS",
    parcelado: "TODOS",
    dataInicio: "",
    dataFim: "",
  });
  const [cardSort, setCardSort] = useState<{
    key: "dataCompra" | "descricao" | "categoria" | "numeroNf" | "parcelaAtual" | "valor";
    dir: "asc" | "desc";
  }>({ key: "dataCompra", dir: "desc" });

  const toggleCardSort = (
    key: "dataCompra" | "descricao" | "categoria" | "numeroNf" | "parcelaAtual" | "valor"
  ) => {
    setCardSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }
    );
  };

  const [accountFilters, setAccountFilters] = useState({
    busca: "",
    tipo: "TODOS",
    sortBy: "descricao_asc",
  });

  const [extratoFilters, setExtratoFilters] = useState({
    busca: "",
    tipo: "TODOS",
    conciliado: "TODOS",
    dataInicio: "",
    dataFim: "",
  });
  const [extratoSort, setExtratoSort] = useState<{
    key: "data" | "nf" | "descricao" | "valor" | "saldo";
    dir: "asc" | "desc";
  }>({ key: "data", dir: "asc" });

  const toggleExtratoSort = (key: "data" | "nf" | "descricao" | "valor" | "saldo") => {
    setExtratoSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }
    );
  };

  const matchDateRange = (dateValue: any, start: string, end: string) => {
    if (!start && !end) return true;
    if (!dateValue) return false;
    const d = new Date(dateValue);
    if (isNaN(d.getTime())) return false;
    // Usa o mesmo dia local exibido na tabela (YYYY-MM-DD no fuso do navegador)
    const localIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (start && localIso < start) return false;
    if (end && localIso > end) return false;
    return true;
  };
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Contas Bancárias & Saldos Reais
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [showNewAccountModal, setShowNewAccountModal] = useState(false);
  const [newAccountForm, setNewAccountForm] = useState({
    banco: "Sicredi",
    tipo: "CORRENTE",
    agencia: "",
    conta: "",
    descricao: "",
    saldoInicial: "",
    cor: "#0B3D91",
  });

  // Cartões de Crédito & Composição de Fatura
  const [creditCards, setCreditCards] = useState<any[]>([]);
  const [cardExpenses, setCardExpenses] = useState<any[]>([]);
  const [cardAnalytics, setCardAnalytics] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [filterCategoria, setFilterCategoria] = useState<string>("TODAS");
  const [showCategoryReport, setShowCategoryReport] = useState<boolean>(false);

  const formatCategoriaNome = (cat?: string) => {
    if (!cat || cat === "GERAL") return "Despesas Gerais & Operacionais";
    if (cat === "BOLETO") return "Serviços de Terceiros & Contabilidade";
    if (cat === "PRODUTOS") return "Compras de Insumos & Produtos";
    if (cat === "IMPOSTO") return "Obrigações com o Governo / Impostos";
    return cat;
  };
  const [selectedCardId, setSelectedCardId] = useState<string>("");
  const [loadingCards, setLoadingCards] = useState(false);
  const [showNewCardModal, setShowNewCardModal] = useState(false);
  const [newCardForm, setNewCardForm] = useState({
    nome: "",
    bandeira: "MASTERCARD",
    ultimosDigitos: "",
    limite: "",
    diaFechamento: 5,
    diaVencimento: 15,
    bankAccountId: "",
  });

  // Modal para lançamento de compra no cartão (composição da fatura)
  const [showNewCardExpenseModal, setShowNewCardExpenseModal] = useState(false);
  const [newCardExpenseForm, setNewCardExpenseForm] = useState({
    cardId: "",
    descricao: "",
    estabelecimento: "",
    numeroNf: "",
    valor: "",
    dataCompra: new Date().toISOString().slice(0, 10),
    categoryId: "",
    totalParcelas: "1",
    observacoes: "",
  });

  // Mês e Ano de competência para filtros e fechamento
  const now = new Date();
  const [selectedMes, setSelectedMes] = useState<number>(now.getMonth() + 1);
  const [selectedAno, setSelectedAno] = useState<number>(now.getFullYear());

  // Estado para cadastro de nova conta a pagar
  const [showNewPayableModal, setShowNewPayableModal] = useState(false);
  const [newPayableForm, setNewPayableForm] = useState({
    descricao: "",
    fornecedorNome: "",
    fornecedorCpfCnpj: "",
    numeroDocumento: "",
    valorOriginal: "",
    dataVencimento: "",
    categoria: "Despesas Gerais & Operacionais",
    recorrente: false,
  });

  // Modal de Ocorrência para Lançamentos Fixos Mensais (Recorrentes)
  const [occurrenceModal, setOccurrenceModal] = useState<{
    open: boolean;
    ruleId: string;
    descricao: string;
    tipoOcorrencia: "ALTERAR_VALOR" | "ENCERRAR";
    mesReferencia: number;
    anoReferencia: number;
    valorNovo: string;
    motivo: string;
    saving: boolean;
  }>({
    open: false,
    ruleId: "",
    descricao: "",
    tipoOcorrencia: "ALTERAR_VALOR",
    mesReferencia: new Date().getMonth() + 1,
    anoReferencia: new Date().getFullYear(),
    valorNovo: "",
    motivo: "",
    saving: false,
  });

  const handleSaveOccurrence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!occurrenceModal.ruleId) return;
    setOccurrenceModal((prev) => ({ ...prev, saving: true }));
    try {
      const res = await fetch("/api/financeiro/recorrentes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ruleId: occurrenceModal.ruleId,
          tipoOcorrencia: occurrenceModal.tipoOcorrencia,
          mesReferencia: occurrenceModal.mesReferencia,
          anoReferencia: occurrenceModal.anoReferencia,
          valorNovo:
            occurrenceModal.tipoOcorrencia === "ALTERAR_VALOR"
              ? parseCurrencyInput(occurrenceModal.valorNovo)
              : undefined,
          motivo: occurrenceModal.motivo,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedbackMsg({ type: "success", text: data.message });
      setOccurrenceModal((prev) => ({ ...prev, open: false }));
      await loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao registrar ocorrência." });
    } finally {
      setOccurrenceModal((prev) => ({ ...prev, saving: false }));
    }
  };

  // Estado para modal de baixa
  const [baixaModal, setBaixaModal] = useState<{
    open: boolean;
    tipo: "PAGAR" | "RECEBER";
    item: any;
    valor: string;
    data: string;
    forma: string;
    cardId: string;
    totalParcelas: number;
  }>({
    open: false,
    tipo: "PAGAR",
    item: null,
    valor: "",
    data: new Date().toISOString().slice(0, 10),
    forma: "PIX",
    cardId: "",
    totalParcelas: 1,
  });

  // Estado para upload de novos anexos avulsos
  const [uploadingAnexo, setUploadingAnexo] = useState(false);
  const [ofxFile, setOfxFile] = useState<File | null>(null);
  const [txtFile, setTxtFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [uploadingExtrato, setUploadingExtrato] = useState(false);
  const [extratoStatement, setExtratoStatement] = useState<any>(null);

  // Estado para envio de e-mail de fechamento
  const [emailDestinatario, setEmailDestinatario] = useState("");
  const [emailAssunto, setEmailAssunto] = useState("");
  const [emailMensagem, setEmailMensagem] = useState("");
  const [enviandoEmail, setEnviandoEmail] = useState(false);

  // Estado para análise de arquivo com IA
  const [iaFiles, setIaFiles] = useState<File[]>([]);
  const [analyzingIa, setAnalyzingIa] = useState(false);
  const [iaResult, setIaResult] = useState<any>(null);
  const [iaBatchProgress, setIaBatchProgress] = useState<{ current: number; total: number; currentName: string } | null>(null);
  const [iaBatchResults, setIaBatchResults] = useState<Array<{ name: string; ok: boolean; message: string; valor?: number }>>([]);

  // Carrega dados reais do banco de dados para o mês selecionado
  const loadFinanceiroData = async () => {
    setLoading(true);
    try {
      const compStr = `${selectedAno}-${String(selectedMes).padStart(2, "0")}`;
      const [resPagar, resReceber, resExtrato, resBaixas] = await Promise.all([
        fetch(`/api/financeiro/contas-pagar?competencia=${compStr}`),
        fetch(`/api/financeiro/contas-receber?competencia=${compStr}`),
        fetch(`/api/financeiro/extratos?mes=${selectedMes}&ano=${selectedAno}`),
        fetch(`/api/financeiro/baixas?competencia=${compStr}`),
      ]);

      const dataPagar = await resPagar.json();
      const dataReceber = await resReceber.json();
      const dataExtrato = await resExtrato.json();
      const dataBaixas = await resBaixas.json();

      if (dataPagar.items) setPayables(dataPagar.items);
      if (dataReceber.items) setReceivables(dataReceber.items);
      setExtratoStatement(dataExtrato.statement || null);
      if (dataBaixas.items) setBaixasList(dataBaixas.items);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Carrega contas bancárias
  const loadBankAccounts = async () => {
    setLoadingAccounts(true);
    try {
      const res = await fetch("/api/financeiro/contas-bancarias");
      const data = await res.json();
      if (data.items) setBankAccounts(data.items);
    } catch (err) {
      console.error("Erro ao carregar contas bancárias:", err);
    } finally {
      setLoadingAccounts(false);
    }
  };

  // Carrega cartões e compras
  const loadCardsAndExpenses = async () => {
    setLoadingCards(true);
    try {
      const resCards = await fetch("/api/financeiro/cartoes");
      const dataCards = await resCards.json();
      if (dataCards.items) {
        setCreditCards(dataCards.items);
        if (dataCards.items.length > 0 && !selectedCardId) {
          setSelectedCardId(dataCards.items[0].id);
        }
      }
      if (dataCards.categorias) {
        setCategories(
          [...dataCards.categorias].sort((a, b) =>
            (a.nome || "").localeCompare(b.nome || "", "pt-BR", { sensitivity: "base" })
          )
        );
      }

      const urlExpenses = selectedCardId
        ? `/api/financeiro/cartoes/despesas?cardId=${selectedCardId}&mes=${selectedMes}&ano=${selectedAno}`
        : `/api/financeiro/cartoes/despesas?mes=${selectedMes}&ano=${selectedAno}`;

      const resExpenses = await fetch(urlExpenses);
      const dataExpenses = await resExpenses.json();
      if (dataExpenses.items) setCardExpenses(dataExpenses.items);
      if (dataExpenses.analytics) setCardAnalytics(dataExpenses.analytics);
    } catch (err) {
      console.error("Erro ao carregar cartões e despesas:", err);
    } finally {
      setLoadingCards(false);
    }
  };

  // Carrega categorias de despesas
  const loadCategories = async () => {
    try {
      const res = await fetch("/api/financeiro/categorias");
      const data = await res.json();
      if (data.items && data.items.length > 0) {
        setCategories(
          [...data.items].sort((a, b) =>
            (a.nome || "").localeCompare(b.nome || "", "pt-BR", { sensitivity: "base" })
          )
        );
      }
    } catch (err) {
      console.error("Erro ao carregar categorias:", err);
    }
  };

  const handleCreateCategory = async (nome: string, cor: string = "#00A6FF"): Promise<string> => {
    try {
      const res = await fetch("/api/financeiro/categorias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, cor }),
      });
      const data = await res.json();
      if (data.item) {
        setCategories((prev) => {
          const exists = prev.find((c) => c.nome === data.item.nome);
          if (exists) return prev;
          return [...prev, data.item].sort((a, b) =>
            (a.nome || "").localeCompare(b.nome || "", "pt-BR", { sensitivity: "base" })
          );
        });
        return data.item.nome;
      }
    } catch (err) {
      console.error("Erro ao cadastrar categoria:", err);
    }
    return nome;
  };

  useEffect(() => {
    loadFinanceiroData();
    loadBankAccounts();
    loadCardsAndExpenses();
    loadCategories();
  }, [selectedMes, selectedAno, selectedCardId]);

  // Criação de nova conta bancária
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/financeiro/contas-bancarias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newAccountForm,
          saldoInicial: parseCurrencyInput(newAccountForm.saldoInicial),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setFeedbackMsg({ type: "success", text: "Conta bancária cadastrada com sucesso!" });
      setShowNewAccountModal(false);
      setNewAccountForm({
        banco: "Sicredi",
        tipo: "CORRENTE",
        agencia: "",
        conta: "",
        descricao: "",
        saldoInicial: "",
        cor: "#0B3D91",
      });
      loadBankAccounts();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao salvar conta bancária." });
    }
  };

  const handleSyncCardInvoices = async (cardId?: string) => {
    setSyncingCardInvoices(true);
    try {
      const res = await fetch("/api/financeiro/cartoes/sincronizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedbackMsg({ type: "success", text: data.message || "Faturas recalculadas com sucesso!" });
      await loadCardsAndExpenses();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao recalcular faturas." });
    } finally {
      setSyncingCardInvoices(false);
    }
  };

  const handleSaveEditCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCardModal.card) return;
    setEditCardModal((prev) => ({ ...prev, saving: true }));
    try {
      const res = await fetch(`/api/financeiro/cartoes/${editCardModal.card.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diaFechamento: editCardModal.diaFechamento,
          diaVencimento: editCardModal.diaVencimento,
          limite: parseCurrencyInput(editCardModal.limite),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedbackMsg({
        type: "success",
        text: "Fechamento e vencimento do cartão atualizados e faturas recalculadas!",
      });
      setEditCardModal((prev) => ({ ...prev, open: false }));
      await loadCardsAndExpenses();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao atualizar cartão." });
    } finally {
      setEditCardModal((prev) => ({ ...prev, saving: false }));
    }
  };

  const handleAddCardFee = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCardId = selectedCardId || creditCards[0]?.id;
    if (!targetCardId) {
      setFeedbackMsg({ type: "error", text: "Selecione ou cadastre um cartão primeiro." });
      return;
    }
    setCardFeeModal((prev) => ({ ...prev, saving: true }));
    try {
      const res = await fetch("/api/financeiro/cartoes/taxas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: targetCardId,
          mes: selectedMes,
          ano: selectedAno,
          tipoTaxa: cardFeeModal.tipoTaxa,
          descricao: cardFeeModal.descricao,
          valor: parseCurrencyInput(cardFeeModal.valor),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedbackMsg({ type: "success", text: data.message || "Taxa/juros incluído na fatura!" });
      setCardFeeModal({ open: false, tipoTaxa: "Juros / Encargos", descricao: "", valor: "", saving: false });
      await loadCardsAndExpenses();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao incluir juros/taxas na fatura." });
    } finally {
      setCardFeeModal((prev) => ({ ...prev, saving: false }));
    }
  };

  // Criação de novo cartão de crédito
  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/financeiro/cartoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newCardForm,
          limite: parseCurrencyInput(newCardForm.limite),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setFeedbackMsg({ type: "success", text: "Cartão de crédito cadastrado com sucesso!" });
      setShowNewCardModal(false);
      setNewCardForm({
        nome: "",
        bandeira: "MASTERCARD",
        ultimosDigitos: "",
        limite: "",
        diaFechamento: 5,
        diaVencimento: 15,
        bankAccountId: "",
      });
      loadCardsAndExpenses();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao salvar cartão." });
    }
  };

  // Lançamento de compra no cartão (composição da fatura)
  const handleCreateCardExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...newCardExpenseForm,
        valor: parseCurrencyInput(newCardExpenseForm.valor),
        cardId: newCardExpenseForm.cardId || selectedCardId || creditCards[0]?.id,
      };

      const res = await fetch("/api/financeiro/cartoes/despesas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setFeedbackMsg({ type: "success", text: data.message || "Compra lançada na fatura com sucesso!" });
      setShowNewCardExpenseModal(false);
      setNewCardExpenseForm({
        cardId: "",
        descricao: "",
        estabelecimento: "",
        numeroNf: "",
        valor: "",
        dataCompra: new Date().toISOString().slice(0, 10),
        categoryId: "",
        totalParcelas: "1",
        observacoes: "",
      });
      loadCardsAndExpenses();
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao lançar compra no cartão." });
    }
  };

  // Submissão do novo título a pagar
  const handleCreatePayable = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/financeiro/contas-pagar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newPayableForm,
          valorOriginal: parseCurrencyInput(newPayableForm.valorOriginal),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setFeedbackMsg({ type: "success", text: "Conta a pagar cadastrada com sucesso!" });
      setShowNewPayableModal(false);
      setNewPayableForm({
        descricao: "",
        fornecedorNome: "",
        fornecedorCpfCnpj: "",
        numeroDocumento: "",
        valorOriginal: "",
        dataVencimento: "",
        categoria: "Despesas Gerais & Operacionais",
        recorrente: false,
      });
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao salvar conta a pagar." });
    }
  };

  // Submissão da baixa
  const handleConfirmBaixa = async () => {
    if (!baixaModal.item) return;
    try {
      const endpoint =
        baixaModal.tipo === "PAGAR"
          ? `/api/financeiro/contas-pagar/${baixaModal.item.id}/baixar`
          : `/api/financeiro/contas-receber/${baixaModal.item.id}/baixar`;

      const payload =
        baixaModal.tipo === "PAGAR"
          ? {
              dataPagamento: baixaModal.data,
              valorPago: parseCurrencyInput(baixaModal.valor),
              formaPagamento: baixaModal.forma,
              cardId: baixaModal.cardId || (creditCards.length > 0 ? creditCards[0].id : null),
              totalParcelas: baixaModal.forma === "CARTAO_CREDITO" ? baixaModal.totalParcelas : 1,
            }
          : {
              dataRecebimento: baixaModal.data,
              valorRecebido: parseCurrencyInput(baixaModal.valor),
              formaPagamento: baixaModal.forma,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setFeedbackMsg({ type: "success", text: "Baixa registrada com sucesso!" });
      setBaixaModal({ ...baixaModal, open: false });
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao registrar baixa." });
    }
  };

  // Upload dos 3 arquivos de extrato
  const handleUploadExtrato = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ofxFile) {
      setFeedbackMsg({ type: "error", text: "Selecione ao menos o arquivo .ofx do Sicredi." });
      return;
    }

    setUploadingExtrato(true);
    try {
      const formData = new FormData();
      formData.append("ofxFile", ofxFile);
      if (txtFile) formData.append("txtFile", txtFile);
      if (pdfFile) formData.append("pdfFile", pdfFile);
      formData.append("mes", String(selectedMes));
      formData.append("ano", String(selectedAno));

      const res = await fetch("/api/financeiro/extratos", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setExtratoStatement(data.statement);
      setFeedbackMsg({
        type: "success",
        text: `Extrato Sicredi importado com sucesso! ${data.totalTransacoes} transações processadas.`,
      });
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao processar extrato." });
    } finally {
      setUploadingExtrato(false);
    }
  };

  // Disparo do e-mail de fechamento com o ZIP
  const handleSendClosingEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviandoEmail(true);
    try {
      const res = await fetch("/api/financeiro/fechamento/enviar-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinatario: emailDestinatario,
          assunto: emailAssunto,
          mensagem: emailMensagem,
          mes: selectedMes,
          ano: selectedAno,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setFeedbackMsg({
        type: "success",
        text: data.message || "E-mail de fechamento enviado com sucesso!",
      });
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao enviar e-mail." });
    } finally {
      setEnviandoEmail(false);
    }
  };

  // Análise com IA de documento avulso
  const [syncingEmail, setSyncingEmail] = useState(false);
  const [syncEmailResult, setSyncEmailResult] = useState<any>(null);

  const handleSyncGmail = async () => {
    setSyncingEmail(true);
    setSyncEmailResult(null);
    try {
      const res = await fetch("/api/financeiro/ia/sincronizar-email", {
        method: "POST",
      });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        const text = await res.text();
        if (res.status === 504 || text.includes("upstream request timeout") || text.includes("Gateway Timeout")) {
          throw new Error("A requisição demorou mais que o limite do servidor (504). Ajustamos o processo para rodar em lotes rápidos; por favor, clique novamente.");
        }
        throw new Error(`Servidor retornou erro (${res.status}): ${text.slice(0, 100)}`);
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setSyncEmailResult(data.data);
      setFeedbackMsg({
        type: "success",
        text: data.message || "E-mails do Gmail sincronizados com sucesso!",
      });
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({
        type: "error",
        text: err.message || "Erro ao conectar e sincronizar e-mails do Gmail.",
      });
    } finally {
      setSyncingEmail(false);
    }
  };

  // Modal e Ações de Edição e Exclusão de Contas a Pagar
  const [editPayableModal, setEditPayableModal] = useState<{
    open: boolean;
    item: any;
    valor: string;
    descricao: string;
    fornecedor: string;
    vencimento: string;
    dataPagamento: string;
    categoria: string;
    baixas: Array<{ id: string; data: string; valor: string; formaPagamento: string }>;
    saving: boolean;
  }>({
    open: false,
    item: null,
    valor: "",
    descricao: "",
    fornecedor: "",
    vencimento: "",
    dataPagamento: "",
    categoria: "Despesas Gerais & Operacionais",
    baixas: [],
    saving: false,
  });

  const handleOpenEditPayable = (p: any) => {
    setEditPayableModal({
      open: true,
      item: p,
      valor: formatCurrencyInput(p.valorOriginal),
      descricao: p.descricao,
      fornecedor: p.fornecedorNome,
      vencimento: new Date(p.dataVencimento).toISOString().slice(0, 10),
      dataPagamento: p.dataPagamento ? new Date(p.dataPagamento).toISOString().slice(0, 10) : "",
      categoria: p.categoria ? formatCategoriaNome(p.categoria) : "Despesas Gerais & Operacionais",
      baixas: (p.baixas || []).map((b: any) => ({
        id: b.id,
        data: b.data ? new Date(b.data).toISOString().slice(0, 10) : "",
        valor: formatCurrencyInput(b.valor),
        formaPagamento: b.formaPagamento || "PIX",
      })),
      saving: false,
    });
  };

  const handleSaveEditPayable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPayableModal.item) return;
    setEditPayableModal((prev) => ({ ...prev, saving: true }));
    try {
      const parsedVal = parseCurrencyInput(editPayableModal.valor);
      const res = await fetch(`/api/financeiro/contas-pagar/${editPayableModal.item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          valorOriginal: parsedVal,
          valorPago: editPayableModal.item.status === "PAGO" ? parsedVal : undefined,
          descricao: editPayableModal.descricao,
          fornecedorNome: editPayableModal.fornecedor,
          dataVencimento: editPayableModal.vencimento,
          dataPagamento: editPayableModal.dataPagamento || undefined,
          categoria: editPayableModal.categoria,
          baixas: editPayableModal.baixas.map((b) => ({
            id: b.id,
            data: b.data,
            valor: parseCurrencyInput(b.valor),
            formaPagamento: b.formaPagamento,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.item) {
        setPayables((prev) => prev.map((p) => (p.id === data.item.id ? data.item : p)));
      }
      setFeedbackMsg({ type: "success", text: "Lançamento atualizado com sucesso!" });
      setEditPayableModal((prev) => ({ ...prev, open: false }));
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao atualizar lançamento." });
    } finally {
      setEditPayableModal((prev) => ({ ...prev, saving: false }));
    }
  };

  const handleDeletePayable = async (id: string, descricao: string) => {
    if (!window.confirm(`Tem certeza que deseja remover o lançamento "${descricao}"?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/financeiro/contas-pagar/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedbackMsg({ type: "success", text: "Lançamento removido com sucesso!" });
      setPayables((prev) => prev.filter((p) => p.id !== id));
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao excluir lançamento." });
    }
  };

  const handleAddAttachment = async (file: File, payableId?: string, receivableId?: string) => {
    if (!file) return;
    setUploadingAnexo(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (payableId) formData.append("payableId", payableId);
      if (receivableId) formData.append("receivableId", receivableId);
      formData.append("competencia", `${selectedAno}-${String(selectedMes).padStart(2, "0")}`);

      const res = await fetch("/api/financeiro/anexos", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao fazer upload do anexo.");

      setFeedbackMsg({ type: "success", text: `Anexo "${file.name}" incluído com sucesso!` });

      if (payableId && editPayableModal.item && editPayableModal.item.id === payableId) {
        setEditPayableModal((prev) => ({
          ...prev,
          item: {
            ...prev.item,
            anexos: [...(prev.item.anexos || []), data.attachment],
          },
        }));
      }
      if (receivableId && editReceivableModal.item && editReceivableModal.item.id === receivableId) {
        setEditReceivableModal((prev) => ({
          ...prev,
          item: {
            ...prev.item,
            anexos: [...(prev.item.anexos || []), data.attachment],
          },
        }));
      }
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao incluir anexo." });
    } finally {
      setUploadingAnexo(false);
    }
  };

  const handleDeleteAttachment = async (attId: string, nomeOriginal: string, payableId?: string, receivableId?: string) => {
    if (!window.confirm(`Deseja remover o anexo "${nomeOriginal}"?`)) return;
    try {
      const res = await fetch(`/api/financeiro/anexos/${attId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao remover anexo.");

      setFeedbackMsg({ type: "success", text: "Anexo removido com sucesso!" });

      if (payableId && editPayableModal.item) {
        setEditPayableModal((prev) => ({
          ...prev,
          item: {
            ...prev.item,
            anexos: (prev.item.anexos || []).filter((a: any) => a.id !== attId),
          },
        }));
      }
      if (receivableId && editReceivableModal.item) {
        setEditReceivableModal((prev) => ({
          ...prev,
          item: {
            ...prev.item,
            anexos: (prev.item.anexos || []).filter((a: any) => a.id !== attId),
          },
        }));
      }
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao remover anexo." });
    }
  };

  // Modal e Ações de Edição e Exclusão de Contas a Receber
  const [editReceivableModal, setEditReceivableModal] = useState<{
    open: boolean;
    item: any;
    valor: string;
    descricao: string;
    cliente: string;
    vencimento: string;
    numeroNf: string;
    saving: boolean;
  }>({
    open: false,
    item: null,
    valor: "",
    descricao: "",
    cliente: "",
    vencimento: "",
    numeroNf: "",
    saving: false,
  });

  const handleOpenEditReceivable = (item: any) => {
    setEditReceivableModal({
      open: true,
      item,
      valor: formatCurrencyInput(item.valorOriginal),
      descricao: item.descricao,
      cliente: item.clienteNome,
      vencimento: item.dataVencimento ? new Date(item.dataVencimento).toISOString().slice(0, 10) : "",
      numeroNf: item.numeroNf || "",
      saving: false,
    });
  };

  const handleSaveEditReceivable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editReceivableModal.item) return;
    setEditReceivableModal((prev) => ({ ...prev, saving: true }));
    try {
      const res = await fetch(`/api/financeiro/contas-receber/${editReceivableModal.item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          valorOriginal: parseCurrencyInput(editReceivableModal.valor),
          descricao: editReceivableModal.descricao,
          clienteNome: editReceivableModal.cliente,
          dataVencimento: editReceivableModal.vencimento,
          numeroNf: editReceivableModal.numeroNf || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.item) {
        setReceivables((prev) => prev.map((r) => (r.id === data.item.id ? data.item : r)));
      }
      setFeedbackMsg({ type: "success", text: "Conta a receber atualizada com sucesso!" });
      setEditReceivableModal((prev) => ({ ...prev, open: false }));
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao atualizar conta a receber." });
    } finally {
      setEditReceivableModal((prev) => ({ ...prev, saving: false }));
    }
  };

  const handleDeleteReceivable = async (id: string, descricao: string) => {
    if (!window.confirm(`Tem certeza que deseja remover o recebimento "${descricao}"?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/financeiro/contas-receber/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFeedbackMsg({ type: "success", text: "Recebimento removido com sucesso!" });
      setReceivables((prev) => prev.filter((r) => r.id !== id));
      loadFinanceiroData();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message || "Erro ao excluir recebimento." });
    }
  };

  const handleSelectIaFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const allowed = [".pdf", ".png", ".jpg", ".jpeg", ".xml"];
    const filtered = Array.from(fileList).filter((f) => {
      const lower = f.name.toLowerCase();
      return allowed.some((ext) => lower.endsWith(ext));
    });
    setIaFiles(filtered);
    setIaBatchResults([]);
    setIaResult(null);
  };

  const handleAnalyzeWithIA = async () => {
    if (iaFiles.length === 0) return;
    setAnalyzingIa(true);
    setIaResult(null);
    setIaBatchResults([]);

    const results: Array<{ name: string; ok: boolean; message: string; valor?: number }> = [];
    let successCount = 0;

    try {
      for (let i = 0; i < iaFiles.length; i++) {
        const file = iaFiles[i];
        setIaBatchProgress({ current: i + 1, total: iaFiles.length, currentName: file.name });
        try {
          const formData = new FormData();
          formData.append("file", file);

          const res = await fetch("/api/financeiro/ia/analisar-arquivo", {
            method: "POST",
            body: formData,
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Falha na análise");

          successCount++;
          if (iaFiles.length === 1) setIaResult(data);
          results.push({
            name: file.name,
            ok: true,
            message: `${data.createdType || data.analysis?.tipoDocumento || "Lançado"} — ${data.analysis?.descricao || "Processado"}`,
            valor: data.analysis?.valor,
          });
        } catch (err: any) {
          results.push({
            name: file.name,
            ok: false,
            message: err.message || "Erro ao analisar arquivo",
          });
        }
        setIaBatchResults([...results]);
      }

      setFeedbackMsg({
        type: successCount > 0 ? "success" : "error",
        text: `Importação concluída: ${successCount} de ${iaFiles.length} arquivo(s) processado(s) com sucesso.`,
      });
      loadFinanceiroData();
    } finally {
      setAnalyzingIa(false);
      setIaBatchProgress(null);
    }
  };

  // Totais rápidos
  const totalPagarPendente = payables
    .filter((p) => p.status === "PENDENTE" || p.status === "PARCIAL")
    .reduce((acc, p) => acc + (p.valorOriginal - p.valorPago), 0);

  const totalReceberPendente = receivables
    .filter((r) => r.status === "PENDENTE" || r.status === "PARCIAL")
    .reduce((acc, r) => acc + (r.valorOriginal - r.valorRecebido), 0);

  return (
    <div className="space-y-6">
      {/* Alerta de Feedback de Alta Visibilidade */}
      {feedbackMsg && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between gap-3 text-sm font-semibold shadow-md animate-in fade-in ${
            feedbackMsg.type === "success"
              ? "bg-emerald-600 text-white"
              : "bg-rose-600 text-white"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackMsg.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-white" />
            ) : (
              <AlertCircle className="w-5 h-5 text-white" />
            )}
            <span>{feedbackMsg.text}</span>
          </div>
          <button
            onClick={() => setFeedbackMsg(null)}
            className="text-xs font-bold text-white/90 hover:text-white hover:underline cursor-pointer px-2 py-1 rounded bg-black/10 transition-colors"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Topo do Módulo Financeiro com Seletor de Competência */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-card border border-border p-6 rounded-2xl shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#0B3D91] text-white flex items-center justify-center shadow-sm">
              <Wallet className="w-5 h-5 text-[#00A6FF]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Gestão Financeira & Conciliação
              </h1>
              <p className="text-xs text-muted-foreground">
                Contas a Pagar, Contas a Receber, Extrato Sicredi, Automação IA e Fechamento Mensal
              </p>
            </div>
          </div>
        </div>

        {/* Seletor de Competência Mês / Ano */}
        <div className="flex items-center gap-3">
          {loading && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-[#0B3D91] text-xs font-semibold">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Carregando...</span>
            </div>
          )}
          <div className="flex items-center gap-2 bg-slate-50 border border-border px-3 py-2 rounded-xl text-xs font-medium">
            <Calendar className="w-4 h-4 text-[#0B3D91]" />
            <span>Competência:</span>
            <select
              value={selectedMes}
              onChange={(e) => setSelectedMes(Number(e.target.value))}
              className="bg-transparent font-bold focus:outline-none cursor-pointer"
            >
              {[
                "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
              ].map((m, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={selectedAno}
              onChange={(e) => setSelectedAno(Number(e.target.value))}
              className="bg-transparent font-bold focus:outline-none cursor-pointer"
            >
              {[2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Cartões de Indicadores Rápidos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase">A Pagar Pendente</span>
            <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-xs">
              <ArrowDownRight className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          {loading ? (
            <div className="mt-2 space-y-2 animate-pulse">
              <div className="h-7 w-32 bg-slate-200 rounded-lg" />
              <div className="h-3.5 w-40 bg-slate-100 rounded" />
            </div>
          ) : (
            <>
              <p className="text-2xl font-bold text-red-600 mt-2 font-sans tabular-nums">
                R$ {totalPagarPendente.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                {payables.filter((p) => p.status === "PENDENTE").length} títulos aguardando liquidação
              </p>
            </>
          )}
        </div>

        <div className="bg-card border border-border p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase">A Receber Pendente</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <ArrowUpRight className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          {loading ? (
            <div className="mt-2 space-y-2 animate-pulse">
              <div className="h-7 w-32 bg-slate-200 rounded-lg" />
              <div className="h-3.5 w-36 bg-slate-100 rounded" />
            </div>
          ) : (
            <>
              <p className="text-2xl font-bold text-emerald-600 mt-2 font-sans tabular-nums">
                R$ {totalReceberPendente.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                {receivables.filter((r) => r.status === "PENDENTE").length} títulos a receber no mês
              </p>
            </>
          )}
        </div>

        <div className="bg-card border border-border p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase">Sicredi OFX</span>
            <div className="w-8 h-8 rounded-lg bg-[#0B3D91] text-white flex items-center justify-center shadow-xs">
              <FileSpreadsheet className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          {loading ? (
            <div className="mt-2 space-y-2 animate-pulse">
              <div className="h-6 w-28 bg-slate-200 rounded-lg" />
              <div className="h-3.5 w-40 bg-slate-100 rounded" />
            </div>
          ) : (
            <p className="text-lg font-bold text-foreground mt-2 font-sans tabular-nums">
              {extratoStatement ? `${extratoStatement.transacoes?.length || 0} Lançamentos` : "Não Importado"}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground mt-1">
            Extrato bancário da competência
          </p>
        </div>

        <div className="bg-card border border-border p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground uppercase">Inteligência Artificial</span>
            <div className="w-8 h-8 rounded-lg bg-[#FF7A00] text-white flex items-center justify-center shadow-xs">
              <Bot className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <p className="text-lg font-bold text-foreground mt-2 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#FF7A00]" />
            <span>Gemini Multimodal</span>
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">
            Classificação automática ativa
          </p>
        </div>
      </div>

      {/* Abas de Navegação do Módulo */}
      <div className="flex items-center gap-2 border-b border-border overflow-x-auto pb-1">
        {[
          { id: "pagar", label: "Contas a Pagar", icon: ArrowDownRight },
          { id: "receber", label: "Contas a Receber", icon: ArrowUpRight },
          { id: "baixas", label: "Baixas & Liquidações", icon: CheckCircle2 },
          { id: "cartao", label: "Cartão de Crédito & Faturas", icon: CreditCardIcon },
          { id: "contas", label: "Contas Bancárias & Saldos", icon: Landmark },
          { id: "extrato", label: "Extrato, Conciliação & Fechamento", icon: FileSpreadsheet },
          { id: "ia", label: "Automação com IA & Gmail", icon: Bot },
          { id: "logs", label: "Logs & Diagnóstico", icon: Terminal },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-3 border-b-2 font-medium text-xs sm:text-sm whitespace-nowrap transition-all cursor-pointer ${
                isActive
                  ? "border-[#0B3D91] text-[#0B3D91] font-bold"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* ABA 1: CONTAS A PAGAR */}
      {/* ========================================================================= */}
      {activeTab === "pagar" && (() => {
        const filteredPayables = payables
          .filter((p) => {
            if (filterCategoria !== "TODAS" && formatCategoriaNome(p.categoria) !== filterCategoria) return false;
            if (payableFilters.status !== "TODOS" && p.status !== payableFilters.status) return false;
            if (payableFilters.conciliado === "SIM" && !p.conciliado) return false;
            if (payableFilters.conciliado === "NAO" && p.conciliado) return false;
            if (!matchDateRange(p.dataVencimento, payableFilters.dataInicio, payableFilters.dataFim)) return false;
            if (payableFilters.busca.trim()) {
              const q = payableFilters.busca.trim().toLowerCase();
              const hay = [
                p.fornecedorNome,
                p.descricao,
                p.numeroDocumento,
                formatCategoriaNome(p.categoria),
                ...(p.anexos || []).map((a: any) => a.nomeOriginal),
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })
          .sort((a, b) => {
            const mult = payableSort.dir === "asc" ? 1 : -1;
            switch (payableSort.key) {
              case "dataVencimento":
                return (new Date(a.dataVencimento).getTime() - new Date(b.dataVencimento).getTime()) * mult;
              case "fornecedorNome":
                return (a.fornecedorNome || "").localeCompare(b.fornecedorNome || "", "pt-BR", { sensitivity: "base" }) * mult;
              case "descricao":
                return (a.descricao || "").localeCompare(b.descricao || "", "pt-BR", { sensitivity: "base" }) * mult;
              case "categoria":
                return formatCategoriaNome(a.categoria).localeCompare(formatCategoriaNome(b.categoria), "pt-BR", { sensitivity: "base" }) * mult;
              case "documento": {
                const docA = a.numeroDocumento || a.anexos?.[0]?.nomeOriginal || "";
                const docB = b.numeroDocumento || b.anexos?.[0]?.nomeOriginal || "";
                return docA.localeCompare(docB, "pt-BR", { sensitivity: "base" }) * mult;
              }
              case "valorOriginal":
                return ((a.valorOriginal || 0) - (b.valorOriginal || 0)) * mult;
              case "status":
                return (a.status || "").localeCompare(b.status || "", "pt-BR") * mult;
              case "conciliado":
                return (Number(Boolean(a.conciliado)) - Number(Boolean(b.conciliado))) * mult;
              default:
                return 0;
            }
          });

        const catMap = new Map<string, { nome: string; total: number; count: number; cor: string }>();
        const totalGeralPagar = payables.reduce((sum, p) => sum + (p.valorOriginal || 0), 0);

        for (const p of payables) {
          const catKey = formatCategoriaNome(p.categoria);
          const catObj = categories.find((c) => c.nome === catKey);
          const cor = catObj?.cor || "#0B3D91";

          const current = catMap.get(catKey) || { nome: catKey, total: 0, count: 0, cor };
          current.total += p.valorOriginal || 0;
          current.count += 1;
          catMap.set(catKey, current);
        }

        const reportCatItems = Array.from(catMap.values()).sort((a, b) => b.total - a.total);

        return (
          <div className="space-y-4">
            {/* Relatório Visual de Gastos por Categoria */}
            {showCategoryReport && reportCatItems.length > 0 && (
              <div className="bg-card border border-border p-5 rounded-2xl shadow-xs space-y-3 animate-in fade-in duration-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <PieChart className="w-4 h-4 text-[#FF7A00]" />
                      <span>Relatório de Gastos por Categoria ({selectedMes}/{selectedAno})</span>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Total previsto/liquidado a pagar no mês:{" "}
                      <strong className="text-foreground">
                        R$ {totalGeralPagar.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </strong>{" "}
                      em <strong>{reportCatItems.length} categorias</strong>. Clique em uma categoria para filtrar a tabela:
                    </p>
                  </div>

                  {filterCategoria !== "TODAS" && (
                    <button
                      onClick={() => setFilterCategoria("TODAS")}
                      className="text-xs font-bold text-[#00A6FF] hover:underline self-start sm:self-auto cursor-pointer"
                    >
                      Limpar Filtro ({filterCategoria}) ✕
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                  {reportCatItems.map((cat, idx) => {
                    const perc = totalGeralPagar > 0 ? (cat.total / totalGeralPagar) * 100 : 0;
                    const isSelected = filterCategoria === cat.nome;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setFilterCategoria(isSelected ? "TODAS" : cat.nome)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "border-[#00A6FF] bg-blue-50/70 ring-2 ring-[#00A6FF]/40 shadow-xs"
                            : "border-border bg-muted/20 hover:border-slate-300:border-slate-700 hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-semibold text-foreground truncate max-w-[160px]" title={cat.nome}>
                            {cat.nome}
                          </span>
                          <span className="font-bold tabular-nums text-muted-foreground">{perc.toFixed(1)}%</span>
                        </div>
                        <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden mb-1.5">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${perc}%`, backgroundColor: cat.cor || "#0B3D91" }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground">{cat.count} conta(s)</span>
                          <strong className="font-bold tabular-nums text-foreground">
                            R$ {cat.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                          </strong>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-foreground">Lançamentos de Contas a Pagar</h2>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-muted-foreground font-semibold">
                  {filteredPayables.length} títulos
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs bg-card border border-border px-3 py-1.5 rounded-xl shadow-2xs">
                  <Tag className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-muted-foreground font-medium">Categoria:</span>
                  <select
                    value={filterCategoria}
                    onChange={(e) => setFilterCategoria(e.target.value)}
                    className="bg-transparent font-semibold text-foreground outline-none cursor-pointer max-w-[180px] truncate"
                  >
                    <option value="TODAS">Todas as Categorias</option>
                    {categories.map((c) => (
                      <option key={c.id || c.nome} value={c.nome}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setShowCategoryReport((prev) => !prev)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card text-foreground text-xs font-semibold hover:bg-slate-50:bg-slate-800 cursor-pointer shadow-2xs"
                >
                  <PieChart className="w-3.5 h-3.5 text-[#FF7A00]" />
                  <span>{showCategoryReport ? "Ocultar Relatório" : "Ver Relatório"}</span>
                </button>

                <button
                  onClick={() => setShowNewPayableModal(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white text-xs font-semibold shadow-sm transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Novo Pagamento</span>
                </button>
              </div>
            </div>

            <div className="bg-card border border-border rounded-2xl p-3 shadow-xs flex flex-wrap items-end gap-2.5 text-xs">
              <div className="flex-1 min-w-[210px]">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Buscar (Fornecedor / Descrição / Doc)</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filtrar fornecedor, descrição ou NF..."
                    value={payableFilters.busca}
                    onChange={(e) => setPayableFilters({ ...payableFilters, busca: e.target.value })}
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>
              <div className="w-[140px]">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Status</label>
                <select
                  value={payableFilters.status}
                  onChange={(e) => setPayableFilters({ ...payableFilters, status: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="TODOS">Todos</option>
                  <option value="PENDENTE">Pendente</option>
                  <option value="PARCIAL">Parcial</option>
                  <option value="PAGO">Pago / Baixado</option>
                </select>
              </div>
              <div className="w-[120px]">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Conciliado</label>
                <select
                  value={payableFilters.conciliado}
                  onChange={(e) => setPayableFilters({ ...payableFilters, conciliado: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="TODOS">Todos</option>
                  <option value="SIM">Sim</option>
                  <option value="NAO">Não</option>
                </select>
              </div>
              <div className="w-[145px]">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Data Inicial</label>
                <input
                  type="date"
                  value={payableFilters.dataInicio}
                  onChange={(e) => setPayableFilters({ ...payableFilters, dataInicio: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              <div className="w-[145px]">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Data Final</label>
                <input
                  type="date"
                  value={payableFilters.dataFim}
                  onChange={(e) => setPayableFilters({ ...payableFilters, dataFim: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              {(payableFilters.busca || payableFilters.status !== "TODOS" || payableFilters.conciliado !== "TODOS" || payableFilters.dataInicio || payableFilters.dataFim || filterCategoria !== "TODAS") && (
                <button
                  type="button"
                  onClick={() => {
                    setPayableFilters({ busca: "", status: "TODOS", conciliado: "TODOS", dataInicio: "", dataFim: "" });
                    setFilterCategoria("TODAS");
                  }}
                  className="px-3 py-1.5 rounded-xl border border-border bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                  title="Limpar todos os filtros"
                >
                  Limpar
                </button>
              )}
            </div>

            <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[1000px]">
                  <thead className="bg-[#0B3D91] text-white uppercase tracking-wider font-bold">
                    <tr>
                      <th
                        onClick={() => togglePayableSort("dataVencimento")}
                        className="py-2.5 px-3 whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                        title="Ordenar por Vencimento"
                      >
                        Vencimento{renderSortIcon("dataVencimento", payableSort.key, payableSort.dir)}
                      </th>
                      <th
                        onClick={() => togglePayableSort("fornecedorNome")}
                        className="py-2.5 px-3 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                        title="Ordenar por Fornecedor"
                      >
                        Fornecedor{renderSortIcon("fornecedorNome", payableSort.key, payableSort.dir)}
                      </th>
                      <th
                        onClick={() => togglePayableSort("descricao")}
                        className="py-2.5 px-3 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                        title="Ordenar por Descrição"
                      >
                        Descrição{renderSortIcon("descricao", payableSort.key, payableSort.dir)}
                      </th>
                      <th
                        onClick={() => togglePayableSort("categoria")}
                        className="py-2.5 px-3 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                        title="Ordenar por Categoria"
                      >
                        Categoria{renderSortIcon("categoria", payableSort.key, payableSort.dir)}
                      </th>
                      <th
                        onClick={() => togglePayableSort("documento")}
                        className="py-2.5 px-3 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                        title="Ordenar por Documento"
                      >
                        Documento{renderSortIcon("documento", payableSort.key, payableSort.dir)}
                      </th>
                      <th
                        onClick={() => togglePayableSort("valorOriginal")}
                        className="py-2.5 px-3 text-right whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                        title="Ordenar por Valor"
                      >
                        Valor{renderSortIcon("valorOriginal", payableSort.key, payableSort.dir)}
                      </th>
                      <th
                        onClick={() => togglePayableSort("status")}
                        className="py-2.5 px-2 text-center whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                        title="Ordenar por Status"
                      >
                        Status{renderSortIcon("status", payableSort.key, payableSort.dir)}
                      </th>
                      <th
                        onClick={() => togglePayableSort("conciliado")}
                        className="py-2.5 px-2 text-center whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                        title="Ordenar por Conciliado"
                      >
                        Conciliado{renderSortIcon("conciliado", payableSort.key, payableSort.dir)}
                      </th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap sticky right-0 bg-[#0B3D91] text-white z-10 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.2)]">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loading ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center">
                          <div className="inline-flex flex-col items-center gap-2 text-[#0B3D91]">
                            <Loader2 className="w-6 h-6 animate-spin" />
                            <span className="text-xs font-semibold text-muted-foreground">
                              Carregando lançamentos de {String(selectedMes).padStart(2, "0")}/{selectedAno}...
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : filteredPayables.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-muted-foreground">
                          {filterCategoria !== "TODAS"
                            ? `Nenhum lançamento encontrado na categoria "${filterCategoria}".`
                            : "Nenhum registro de conta a pagar para o período selecionado."}
                        </td>
                      </tr>
                    ) : (
                      filteredPayables.map((p) => {
                        const catNome = formatCategoriaNome(p.categoria);
                        const catCor = categories.find((c) => c.nome === catNome)?.cor || "#0B3D91";
                        return (
                          <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                              {new Date(p.dataVencimento).toLocaleDateString("pt-BR")}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-foreground max-w-[160px] truncate" title={p.fornecedorNome}>
                              {p.fornecedorNome}
                            </td>
                            <td className="py-2.5 px-3 text-muted-foreground max-w-[180px]" title={p.descricao}>
                              <div className="truncate">{p.descricao}</div>
                              {typeof p.origem === "string" && p.origem.startsWith("RECORRENTE:") && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOccurrenceModal({
                                      open: true,
                                      ruleId: p.origem.replace("RECORRENTE:", ""),
                                      descricao: p.descricao,
                                      tipoOcorrencia: "ALTERAR_VALOR",
                                      mesReferencia: selectedMes,
                                      anoReferencia: selectedAno,
                                      valorNovo: formatCurrencyInput(p.valorOriginal),
                                      motivo: "",
                                      saving: false,
                                    })
                                  }
                                  className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-[#0B3D91] border border-blue-200 text-[9.5px] font-bold cursor-pointer"
                                  title="Lançar ocorrência (alterar valor futuro ou encerrar cobrança)"
                                >
                                  🔁 Fixo Mensal · Ocorrência
                                </button>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                title={catNome}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 max-w-[170px]"
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: catCor }}
                                />
                                <span className="truncate">{catNome}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 max-w-[160px]">
                              <div className="flex flex-col gap-1">
                                {p.numeroDocumento && (
                                  <span className="font-mono text-slate-700 font-semibold truncate">{p.numeroDocumento}</span>
                                )}
                                {p.anexos && p.anexos.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {p.anexos.map((att: any) => (
                                      <a
                                        key={att.id}
                                        href={`/api/financeiro/anexos/${att.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Abrir/Visualizar: ${att.nomeOriginal}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-medium transition-colors"
                                      >
                                        <FileText className="w-3 h-3 text-[#00A6FF]" />
                                        <span className="truncate max-w-[110px]">{att.nomeOriginal}</span>
                                        <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                                      </a>
                                    ))}
                                  </div>
                                ) : (
                                  !p.numeroDocumento && <span className="text-slate-400 font-mono">-</span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-sans font-bold tabular-nums text-red-600 whitespace-nowrap">
                              R$ {p.valorOriginal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-2 text-center whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  p.status === "PAGO"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : p.status === "PARCIAL"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-red-100 text-red-800"
                                }`}
                              >
                                {p.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-center whitespace-nowrap">
                              {p.conciliado ? (
                                <span className="text-emerald-600 font-bold">Sim</span>
                              ) : (
                                <span className="text-slate-400">Não</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap sticky right-0 bg-card z-10 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)]">
                              <div className="flex items-center justify-center gap-1.5">
                                {p.anexos && p.anexos.length > 0 && (
                                  <a
                                    href={`/api/financeiro/anexos/${p.anexos[0].id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Visualizar documento anexo"
                                    className="p-1.5 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50 text-blue-600 transition-colors"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                <button
                                  onClick={() => handleOpenEditPayable(p)}
                                  title="Editar lançamento"
                                  className="p-1.5 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50 text-amber-600 transition-colors cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeletePayable(p.id, p.descricao)}
                                  title="Excluir lançamento"
                                  className="p-1.5 rounded-lg border border-slate-200 hover:border-red-400 hover:bg-red-50 text-red-600 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                                {p.status !== "PAGO" && (
                                  <button
                                    onClick={() =>
                                      setBaixaModal({
                                        open: true,
                                        tipo: "PAGAR",
                                        item: p,
                                        valor: formatCurrencyInput(p.valorOriginal - p.valorPago),
                                        data: new Date().toISOString().slice(0, 10),
                                        forma: "PIX",
                                        cardId: creditCards.length > 0 ? creditCards[0].id : "",
                                        totalParcelas: 1,
                                      })
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] cursor-pointer"
                                  >
                                    Dar Baixa
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* ABA 2: CONTAS A RECEBER */}
      {/* ========================================================================= */}
      {activeTab === "receber" && (() => {
        const filteredReceivables = receivables
          .filter((r) => {
            if (receivableFilters.status !== "TODOS" && r.status !== receivableFilters.status) return false;
            if (receivableFilters.conciliado === "SIM" && !r.conciliado) return false;
            if (receivableFilters.conciliado === "NAO" && r.conciliado) return false;
            if (!matchDateRange(r.dataVencimento, receivableFilters.dataInicio, receivableFilters.dataFim)) return false;
            if (receivableFilters.busca.trim()) {
              const q = receivableFilters.busca.trim().toLowerCase();
              const hay = [r.clienteNome, r.descricao, r.numeroNf, ...(r.anexos || []).map((a: any) => a.nomeOriginal)]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })
          .sort((a, b) => {
            const mult = receivableSort.dir === "asc" ? 1 : -1;
            switch (receivableSort.key) {
              case "dataVencimento":
                return (new Date(a.dataVencimento).getTime() - new Date(b.dataVencimento).getTime()) * mult;
              case "clienteNome":
                return (a.clienteNome || "").localeCompare(b.clienteNome || "", "pt-BR", { sensitivity: "base" }) * mult;
              case "descricao":
                return (a.descricao || "").localeCompare(b.descricao || "", "pt-BR", { sensitivity: "base" }) * mult;
              case "numeroNf":
                return (a.numeroNf || "").localeCompare(b.numeroNf || "", "pt-BR", { numeric: true }) * mult;
              case "valorOriginal":
                return ((a.valorOriginal || 0) - (b.valorOriginal || 0)) * mult;
              case "status":
                return (a.status || "").localeCompare(b.status || "", "pt-BR") * mult;
              case "conciliado":
                return (Number(Boolean(a.conciliado)) - Number(Boolean(b.conciliado))) * mult;
              default:
                return 0;
            }
          });

        return (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-foreground">Lançamentos de Contas a Receber</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-muted-foreground font-semibold">
                {filteredReceivables.length} títulos
              </span>
            </div>
            <a
              href="/nfse"
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#00A6FF] hover:bg-[#0091e0] text-white text-xs font-semibold shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Emitir NFS-e Nacional</span>
            </a>
          </div>

          <div className="bg-card border border-border rounded-2xl p-3 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs items-end">
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Buscar (Cliente / Descrição / NF)</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filtrar cliente, descrição ou NF..."
                  value={receivableFilters.busca}
                  onChange={(e) => setReceivableFilters({ ...receivableFilters, busca: e.target.value })}
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Status</label>
              <select
                value={receivableFilters.status}
                onChange={(e) => setReceivableFilters({ ...receivableFilters, status: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
              >
                <option value="TODOS">Todos</option>
                <option value="PENDENTE">Pendente</option>
                <option value="PARCIAL">Parcial</option>
                <option value="RECEBIDO">Recebido / Baixado</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Conciliado</label>
              <select
                value={receivableFilters.conciliado}
                onChange={(e) => setReceivableFilters({ ...receivableFilters, conciliado: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
              >
                <option value="TODOS">Todos</option>
                <option value="SIM">Sim</option>
                <option value="NAO">Não</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Data Inicial</label>
              <input
                type="date"
                value={receivableFilters.dataInicio}
                onChange={(e) => setReceivableFilters({ ...receivableFilters, dataInicio: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
              />
            </div>
            <div className="flex items-end gap-1.5">
              <div className="flex-1">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Data Final</label>
                <input
                  type="date"
                  value={receivableFilters.dataFim}
                  onChange={(e) => setReceivableFilters({ ...receivableFilters, dataFim: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              {(receivableFilters.busca || receivableFilters.status !== "TODOS" || receivableFilters.conciliado !== "TODOS" || receivableFilters.dataInicio || receivableFilters.dataFim) && (
                <button
                  type="button"
                  onClick={() => setReceivableFilters({ busca: "", status: "TODOS", conciliado: "TODOS", dataInicio: "", dataFim: "" })}
                  className="px-2.5 py-1.5 rounded-xl border border-border bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer whitespace-nowrap"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[950px]">
                <thead className="bg-[#0B3D91] text-white uppercase tracking-wider font-bold">
                  <tr>
                    <th
                      onClick={() => toggleReceivableSort("dataVencimento")}
                      className="py-2.5 px-3 whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                    >
                      Vencimento{renderSortIcon("dataVencimento", receivableSort.key, receivableSort.dir)}
                    </th>
                    <th
                      onClick={() => toggleReceivableSort("clienteNome")}
                      className="py-2.5 px-3 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                    >
                      Cliente / Tomador{renderSortIcon("clienteNome", receivableSort.key, receivableSort.dir)}
                    </th>
                    <th
                      onClick={() => toggleReceivableSort("descricao")}
                      className="py-2.5 px-3 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                    >
                      Descrição{renderSortIcon("descricao", receivableSort.key, receivableSort.dir)}
                    </th>
                    <th className="py-2.5 px-3 text-white">Documento</th>
                    <th
                      onClick={() => toggleReceivableSort("numeroNf")}
                      className="py-2.5 px-3 whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                    >
                      Nº NF-e / NFS-e{renderSortIcon("numeroNf", receivableSort.key, receivableSort.dir)}
                    </th>
                    <th
                      onClick={() => toggleReceivableSort("valorOriginal")}
                      className="py-2.5 px-3 text-right whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                    >
                      Valor Líquido{renderSortIcon("valorOriginal", receivableSort.key, receivableSort.dir)}
                    </th>
                    <th
                      onClick={() => toggleReceivableSort("status")}
                      className="py-2.5 px-2 text-center whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                    >
                      Status{renderSortIcon("status", receivableSort.key, receivableSort.dir)}
                    </th>
                    <th
                      onClick={() => toggleReceivableSort("conciliado")}
                      className="py-2.5 px-2 text-center whitespace-nowrap text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors"
                    >
                      Conciliado{renderSortIcon("conciliado", receivableSort.key, receivableSort.dir)}
                    </th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap sticky right-0 bg-[#0B3D91] text-white z-10 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.2)]">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center">
                        <div className="inline-flex flex-col items-center gap-2 text-[#0B3D91]">
                          <Loader2 className="w-6 h-6 animate-spin" />
                          <span className="text-xs font-semibold text-muted-foreground">
                            Carregando contas a receber de {String(selectedMes).padStart(2, "0")}/{selectedAno}...
                          </span>
                        </div>
                      </td>
                    </tr>
                  ) : filteredReceivables.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-muted-foreground">
                        Nenhum registro de conta a receber encontrado para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredReceivables.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          {new Date(r.dataVencimento).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-foreground max-w-[160px] truncate" title={r.clienteNome}>{r.clienteNome}</td>
                        <td className="py-2.5 px-3 text-muted-foreground max-w-[180px] truncate" title={r.descricao}>{r.descricao}</td>
                        <td className="py-2.5 px-3 max-w-[160px]">
                          <div className="flex flex-col gap-1">
                            {r.anexos && r.anexos.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {r.anexos.map((att: any) => (
                                  <a
                                    key={att.id}
                                    href={`/api/financeiro/anexos/${att.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Abrir/Visualizar: ${att.nomeOriginal}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-medium transition-colors"
                                  >
                                    <FileText className="w-3 h-3 text-emerald-600" />
                                    <span className="truncate max-w-[120px]">{att.nomeOriginal}</span>
                                    <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                                  </a>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400 font-mono">-</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          {r.numeroNf ? (
                            <span className="font-bold text-[#0B3D91]">{r.numeroNf}</span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-sans font-bold tabular-nums text-emerald-600 whitespace-nowrap">
                          R$ {r.valorOriginal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.status === "RECEBIDO"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          {r.conciliado ? (
                            <span className="text-emerald-600 font-bold">Sim</span>
                          ) : (
                            <span className="text-slate-400">Não</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap sticky right-0 bg-card z-10 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)]">
                          <div className="flex items-center justify-center gap-1.5">
                            {r.anexos && r.anexos.length > 0 && (
                              <a
                                href={`/api/financeiro/anexos/${r.anexos[0].id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Visualizar documento anexo"
                                className="p-1.5 rounded-lg border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50 text-emerald-600 transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              onClick={() => handleOpenEditReceivable(r)}
                              title="Editar recebimento"
                              className="p-1.5 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50 text-amber-600 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteReceivable(r.id, r.descricao)}
                              title="Excluir recebimento"
                              className="p-1.5 rounded-lg border border-slate-200 hover:border-red-400 hover:bg-red-50 text-red-600 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            {r.status !== "RECEBIDO" && (
                              <button
                                onClick={() =>
                                  setBaixaModal({
                                    open: true,
                                    tipo: "RECEBER",
                                    item: r,
                                    valor: formatCurrencyInput(r.valorOriginal - r.valorRecebido),
                                    data: new Date().toISOString().slice(0, 10),
                                    forma: "PIX",
                                    cardId: "",
                                    totalParcelas: 1,
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] cursor-pointer"
                              >
                                Dar Baixa
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* ABA: BAIXAS & LIQUIDAÇÕES */}
      {/* ========================================================================= */}
      {activeTab === "baixas" && (() => {
        const filteredBaixas = baixasList
          .filter((b) => {
            if (baixasFilters.tipo !== "TODOS" && b.tipo !== baixasFilters.tipo) return false;
            if (baixasFilters.forma !== "TODOS" && b.formaPagamento !== baixasFilters.forma) return false;
            if (!matchDateRange(b.data, baixasFilters.dataInicio, baixasFilters.dataFim)) return false;
            if (baixasFilters.busca.trim()) {
              const q = baixasFilters.busca.trim().toLowerCase();
              const hay = [
                b.payable?.descricao,
                b.payable?.fornecedorNome,
                b.receivable?.descricao,
                b.receivable?.clienteNome,
                b.formaPagamento,
                b.observacoes,
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })
          .sort((a, b) => {
            const mult = baixasSort.dir === "asc" ? 1 : -1;
            switch (baixasSort.key) {
              case "data":
                return (new Date(a.data).getTime() - new Date(b.data).getTime()) * mult;
              case "tipo":
                return (a.tipo || "").localeCompare(b.tipo || "", "pt-BR") * mult;
              case "titulo": {
                const tA = a.payable?.descricao || a.receivable?.descricao || "";
                const tB = b.payable?.descricao || b.receivable?.descricao || "";
                return tA.localeCompare(tB, "pt-BR", { sensitivity: "base" }) * mult;
              }
              case "entidade": {
                const eA = a.payable?.fornecedorNome || a.receivable?.clienteNome || "";
                const eB = b.payable?.fornecedorNome || b.receivable?.clienteNome || "";
                return eA.localeCompare(eB, "pt-BR", { sensitivity: "base" }) * mult;
              }
              case "formaPagamento":
                return (a.formaPagamento || "").localeCompare(b.formaPagamento || "", "pt-BR") * mult;
              case "valor":
                return ((a.valor || 0) - (b.valor || 0)) * mult;
              default:
                return 0;
            }
          });

        const totalPagamentos = filteredBaixas.filter((b) => b.tipo === "PAGAMENTO").reduce((s, b) => s + (b.valor || 0), 0);
        const totalRecebimentos = filteredBaixas.filter((b) => b.tipo === "RECEBIMENTO").reduce((s, b) => s + (b.valor || 0), 0);

        return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-bold text-foreground">Baixas & Liquidações ({String(selectedMes).padStart(2, "0")}/{selectedAno})</h2>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-muted-foreground font-semibold">
                  {filteredBaixas.length} registro(s)
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="px-3 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold tabular-nums">
                  Saídas: R$ {totalPagamentos.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold tabular-nums">
                  Entradas: R$ {totalRecebimentos.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="bg-card border border-border rounded-2xl p-3 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs items-end">
              <div className="lg:col-span-2">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Buscar (Título / Fornecedor / Cliente / Obs)</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filtrar baixa..."
                    value={baixasFilters.busca}
                    onChange={(e) => setBaixasFilters({ ...baixasFilters, busca: e.target.value })}
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Tipo</label>
                <select
                  value={baixasFilters.tipo}
                  onChange={(e) => setBaixasFilters({ ...baixasFilters, tipo: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="TODOS">Todos</option>
                  <option value="PAGAMENTO">Pagamento (Saída)</option>
                  <option value="RECEBIMENTO">Recebimento (Entrada)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Forma de Pagamento</label>
                <select
                  value={baixasFilters.forma}
                  onChange={(e) => setBaixasFilters({ ...baixasFilters, forma: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="TODOS">Todas</option>
                  <option value="PIX">PIX</option>
                  <option value="BOLETO">Boleto Bancário</option>
                  <option value="DEBITO_CONTA">Débito em Conta</option>
                  <option value="TED">TED / Transferência</option>
                  <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Data Inicial</label>
                <input
                  type="date"
                  value={baixasFilters.dataInicio}
                  onChange={(e) => setBaixasFilters({ ...baixasFilters, dataInicio: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              <div className="flex items-end gap-1.5">
                <div className="flex-1">
                  <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Data Final</label>
                  <input
                    type="date"
                    value={baixasFilters.dataFim}
                    onChange={(e) => setBaixasFilters({ ...baixasFilters, dataFim: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
                  />
                </div>
                {(baixasFilters.busca || baixasFilters.tipo !== "TODOS" || baixasFilters.forma !== "TODOS" || baixasFilters.dataInicio || baixasFilters.dataFim) && (
                  <button
                    type="button"
                    onClick={() => setBaixasFilters({ busca: "", tipo: "TODOS", forma: "TODOS", dataInicio: "", dataFim: "" })}
                    className="px-2.5 py-1.5 rounded-xl border border-border bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[900px]">
                  <thead className="bg-[#0B3D91] text-white uppercase tracking-wider font-bold">
                    <tr>
                      <th onClick={() => toggleBaixasSort("data")} className="py-2.5 px-3 cursor-pointer select-none hover:bg-[#082e6e]">
                        Data Liquidação{renderSortIcon("data", baixasSort.key, baixasSort.dir)}
                      </th>
                      <th onClick={() => toggleBaixasSort("tipo")} className="py-2.5 px-3 cursor-pointer select-none hover:bg-[#082e6e]">
                        Tipo{renderSortIcon("tipo", baixasSort.key, baixasSort.dir)}
                      </th>
                      <th onClick={() => toggleBaixasSort("entidade")} className="py-2.5 px-3 cursor-pointer select-none hover:bg-[#082e6e]">
                        Fornecedor / Cliente{renderSortIcon("entidade", baixasSort.key, baixasSort.dir)}
                      </th>
                      <th onClick={() => toggleBaixasSort("titulo")} className="py-2.5 px-3 cursor-pointer select-none hover:bg-[#082e6e]">
                        Descrição do Lançamento{renderSortIcon("titulo", baixasSort.key, baixasSort.dir)}
                      </th>
                      <th onClick={() => toggleBaixasSort("formaPagamento")} className="py-2.5 px-3 cursor-pointer select-none hover:bg-[#082e6e]">
                        Forma{renderSortIcon("formaPagamento", baixasSort.key, baixasSort.dir)}
                      </th>
                      <th className="py-2.5 px-3">Observações</th>
                      <th onClick={() => toggleBaixasSort("valor")} className="py-2.5 px-3 text-right cursor-pointer select-none hover:bg-[#082e6e]">
                        Valor Baixado{renderSortIcon("valor", baixasSort.key, baixasSort.dir)}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center">
                          <div className="inline-flex flex-col items-center gap-2 text-[#0B3D91]">
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span className="text-xs font-semibold text-muted-foreground">Carregando baixas...</span>
                          </div>
                        </td>
                      </tr>
                    ) : filteredBaixas.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-muted-foreground">
                          Nenhuma baixa encontrada para os filtros selecionados.
                        </td>
                      </tr>
                    ) : (
                      filteredBaixas.map((b) => (
                        <tr key={b.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                            {new Date(b.data).toLocaleDateString("pt-BR")}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                b.tipo === "RECEBIMENTO"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {b.tipo}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-foreground max-w-[180px] truncate">
                            {b.payable?.fornecedorNome || b.receivable?.clienteNome || "-"}
                          </td>
                          <td className="py-2.5 px-3 text-muted-foreground max-w-[220px] truncate">
                            {b.payable?.descricao || b.receivable?.descricao || "-"}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[10px]">
                              {b.formaPagamento}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-muted-foreground max-w-[220px] truncate" title={b.observacoes || ""}>
                            {b.observacoes || "-"}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-sans font-bold tabular-nums whitespace-nowrap ${
                              b.tipo === "RECEBIMENTO" ? "text-emerald-600" : "text-red-600"
                            }`}
                          >
                            R$ {(b.valor || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* ABA: CARTÃO DE CRÉDITO & FATURAS (COMPOSIÇÃO DE CUSTOS & NOTAS) */}
      {/* ========================================================================= */}
      {activeTab === "cartao" && (
        <div className="space-y-6">
          {/* Topo do Módulo de Cartões */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border border-border p-6 rounded-2xl shadow-xs">
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <CreditCardIcon className="w-5 h-5 text-[#0B3D91]" />
                <span>Cartões Corporativos & Composição de Faturas</span>
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Lance notas de compras, cupons fiscais e recibos no cartão. Cada compra compõe a fatura do mês e é categorizada para planejar economias futuras.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => handleSyncCardInvoices()}
                disabled={syncingCardInvoices}
                className="px-3 py-2 rounded-xl border border-[#0B3D91]/30 bg-blue-50 text-[#0B3D91] hover:bg-blue-100 font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Puxar todas as notas baixadas com Cartão de Crédito e calcular cada parcela na fatura correta"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingCardInvoices ? "animate-spin" : ""}`} />
                <span>{syncingCardInvoices ? "Recalculando..." : "Recalcular Faturas das Baixas"}</span>
              </button>
              <button
                onClick={() => setCardFeeModal({ open: true, tipoTaxa: "Juros / Encargos", descricao: "", valor: "", saving: false })}
                className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Incluir Juros / Taxas</span>
              </button>
              <button
                onClick={() => setShowNewCardModal(true)}
                className="px-3.5 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Novo Cartão</span>
              </button>
              <button
                onClick={() => setShowNewCardExpenseModal(true)}
                className="px-4 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Lançar Compra / Nota no Cartão</span>
              </button>
            </div>
          </div>

          {/* Cartões Cadastrados & Faturas */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {creditCards.map((card) => {
              const isSelected = card.id === selectedCardId;
              const faturaMes = card.faturas?.find((f: any) => f.mes === selectedMes && f.ano === selectedAno);
              const valorFatura = faturaMes ? faturaMes.valorTotal : 0;

              return (
                <div
                  key={card.id}
                  onClick={() => setSelectedCardId(card.id)}
                  className={`p-5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden ${
                    isSelected
                      ? "border-[#0B3D91] ring-2 ring-[#0B3D91]/20 bg-gradient-to-br from-[#0B3D91]/5 via-background to-background"
                      : "border-border bg-card hover:border-slate-400"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="font-bold uppercase tracking-wider">{card.bandeira}</span>
                    <span className="font-mono">•••• {card.ultimosDigitos}</span>
                  </div>

                  <p className="text-base font-bold text-foreground mt-2">{card.nome}</p>

                  <div className="mt-4 pt-4 border-t border-border grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-muted-foreground block uppercase">Fatura {selectedMes}/{selectedAno}</span>
                      <strong className="text-sm font-sans font-bold tabular-nums text-[#0B3D91]">
                        R$ {valorFatura.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-muted-foreground block uppercase">Fecha / Vence</span>
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="font-sans font-semibold tabular-nums">Dia {card.diaFechamento} / {card.diaVencimento}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditCardModal({
                              open: true,
                              card,
                              diaFechamento: card.diaFechamento || 5,
                              diaVencimento: card.diaVencimento || 15,
                              limite: formatCurrencyInput(card.limite || 0),
                              saving: false,
                            });
                          }}
                          title="Editar dia de fechamento e vencimento do cartão"
                          className="p-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-[#0B3D91] cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Gráfico / Mapeamento de Onde Mais Gastamos (Analytics de Economia) */}
          {cardAnalytics && cardAnalytics.rankingCategorias?.length > 0 && (
            <div className="bg-card border border-border p-6 rounded-2xl shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <PieChart className="w-4 h-4 text-[#FF7A00]" />
                    <span>Mapeamento de Gastos por Categoria (Onde economizar)</span>
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Total gasto no cartão no período: <strong>R$ {cardAnalytics.totalGeral.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong> em <strong>{cardAnalytics.totalCompras} compras</strong>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                {cardAnalytics.rankingCategorias.map((cat: any, idx: number) => {
                  const perc = cardAnalytics.totalGeral > 0 ? (cat.total / cardAnalytics.totalGeral) * 100 : 0;
                  return (
                    <div key={idx} className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-foreground truncate">{cat.nome}</span>
                        <span className="font-mono font-bold text-muted-foreground">{perc.toFixed(1)}%</span>
                      </div>
                      <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${perc}%`, backgroundColor: cat.cor || "#0B3D91" }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-1">
                        <span className="text-muted-foreground">{cat.qtd} compra(s)</span>
                        <strong className="font-sans font-bold tabular-nums text-foreground">
                          R$ {cat.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tabela de Compras que Compõem a Fatura do Mês */}
          {(() => {
            const filteredCardExpenses = cardExpenses
              .filter((exp) => {
                if (cardFilters.categoria !== "TODAS" && (exp.category?.nome || "Outros Gastos") !== cardFilters.categoria) return false;
                if (cardFilters.parcelado === "AVISTA" && (exp.totalParcelas || 1) > 1) return false;
                if (cardFilters.parcelado === "PARCELADA" && (exp.totalParcelas || 1) <= 1) return false;
                if (!matchDateRange(exp.dataCompra, cardFilters.dataInicio, cardFilters.dataFim)) return false;
                if (cardFilters.busca.trim()) {
                  const q = cardFilters.busca.trim().toLowerCase();
                  const hay = [exp.descricao, exp.estabelecimento, exp.numeroNf, exp.category?.nome]
                    .filter(Boolean)
                    .join(" ")
                    .toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              })
              .sort((a, b) => {
                const mult = cardSort.dir === "asc" ? 1 : -1;
                switch (cardSort.key) {
                  case "dataCompra":
                    return (new Date(a.dataCompra).getTime() - new Date(b.dataCompra).getTime()) * mult;
                  case "descricao":
                    return (a.descricao || "").localeCompare(b.descricao || "", "pt-BR", { sensitivity: "base" }) * mult;
                  case "categoria":
                    return (a.category?.nome || "Outros Gastos").localeCompare(b.category?.nome || "Outros Gastos", "pt-BR", { sensitivity: "base" }) * mult;
                  case "numeroNf":
                    return (a.numeroNf || "").localeCompare(b.numeroNf || "", "pt-BR", { numeric: true }) * mult;
                  case "parcelaAtual":
                    return ((a.parcelaAtual || 1) - (b.parcelaAtual || 1)) * mult;
                  case "valor":
                    return ((a.valor || 0) - (b.valor || 0)) * mult;
                  default:
                    return 0;
                }
              });

            const cardCatNames = Array.from(new Set(cardExpenses.map((e) => e.category?.nome || "Outros Gastos"))).sort();

            return (
          <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 sm:p-6 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#0B3D91]" />
                  <span>Notas e Compras da Fatura ({selectedMes}/{selectedAno})</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-muted-foreground font-semibold">
                    {filteredCardExpenses.length}
                  </span>
                </h3>
                <p className="text-xs text-muted-foreground">
                  Notas de compras, cupons fiscais e serviços que compõem o valor a pagar do cartão
                </p>
              </div>

              <button
                onClick={() => setShowNewCardExpenseModal(true)}
                className="px-3 py-1.5 rounded-xl bg-[#0B3D91] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Compra</span>
              </button>
            </div>

            <div className="p-3 bg-slate-50/70 border-b border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs items-end">
              <div className="lg:col-span-2">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Buscar (Descrição / Estabelecimento / NF)</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filtrar compra, loja ou NF..."
                    value={cardFilters.busca}
                    onChange={(e) => setCardFilters({ ...cardFilters, busca: e.target.value })}
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-border bg-white focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Categoria</label>
                <select
                  value={cardFilters.categoria}
                  onChange={(e) => setCardFilters({ ...cardFilters, categoria: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-white outline-none cursor-pointer"
                >
                  <option value="TODAS">Todas</option>
                  {cardCatNames.map((cn) => (
                    <option key={cn} value={cn}>{cn}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Parcelamento</label>
                <select
                  value={cardFilters.parcelado}
                  onChange={(e) => setCardFilters({ ...cardFilters, parcelado: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-white outline-none cursor-pointer"
                >
                  <option value="TODOS">Todos</option>
                  <option value="AVISTA">À vista (1x)</option>
                  <option value="PARCELADA">Parceladas (2x+)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Compra Inicial</label>
                <input
                  type="date"
                  value={cardFilters.dataInicio}
                  onChange={(e) => setCardFilters({ ...cardFilters, dataInicio: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-white outline-none"
                />
              </div>
              <div className="flex items-end gap-1.5">
                <div className="flex-1">
                  <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Compra Final</label>
                  <input
                    type="date"
                    value={cardFilters.dataFim}
                    onChange={(e) => setCardFilters({ ...cardFilters, dataFim: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-white outline-none"
                  />
                </div>
                {(cardFilters.busca || cardFilters.categoria !== "TODAS" || cardFilters.parcelado !== "TODOS" || cardFilters.dataInicio || cardFilters.dataFim) && (
                  <button
                    type="button"
                    onClick={() => setCardFilters({ busca: "", categoria: "TODAS", parcelado: "TODOS", dataInicio: "", dataFim: "" })}
                    className="px-2.5 py-1.5 rounded-xl border border-border bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B3D91] text-white uppercase font-bold">
                  <tr>
                    <th onClick={() => toggleCardSort("dataCompra")} className="py-3 px-4 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors">
                      Data Compra{renderSortIcon("dataCompra", cardSort.key, cardSort.dir)}
                    </th>
                    <th onClick={() => toggleCardSort("descricao")} className="py-3 px-4 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors">
                      Descrição / Estabelecimento{renderSortIcon("descricao", cardSort.key, cardSort.dir)}
                    </th>
                    <th onClick={() => toggleCardSort("categoria")} className="py-3 px-4 text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors">
                      Categoria de Custo{renderSortIcon("categoria", cardSort.key, cardSort.dir)}
                    </th>
                    <th onClick={() => toggleCardSort("numeroNf")} className="py-3 px-4 font-mono text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors">
                      Nº NF / Cupom{renderSortIcon("numeroNf", cardSort.key, cardSort.dir)}
                    </th>
                    <th onClick={() => toggleCardSort("parcelaAtual")} className="py-3 px-4 text-center text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors">
                      Parcela{renderSortIcon("parcelaAtual", cardSort.key, cardSort.dir)}
                    </th>
                    <th onClick={() => toggleCardSort("valor")} className="py-3 px-4 text-right text-white cursor-pointer select-none hover:bg-[#082e6e] transition-colors">
                      Valor da Compra{renderSortIcon("valor", cardSort.key, cardSort.dir)}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredCardExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-muted-foreground">
                        Nenhuma compra encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredCardExpenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4 font-mono">
                          {new Date(exp.dataCompra).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-foreground">{exp.descricao}</p>
                          {exp.estabelecimento && (
                            <p className="text-[10px] text-muted-foreground">{exp.estabelecimento}</p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold"
                            style={{
                              backgroundColor: `${exp.category?.cor || "#64748B"}15`,
                              color: exp.category?.cor || "#64748B",
                            }}
                          >
                            <Tag className="w-2.5 h-2.5" />
                            <span>{exp.category?.nome || "Outros Gastos"}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {exp.numeroNf ? (
                            <span className="font-bold text-[#0B3D91]">{exp.numeroNf}</span>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-muted-foreground">
                          {exp.parcelaAtual} / {exp.totalParcelas}
                        </td>
                        <td className="py-3 px-4 text-right font-sans font-bold tabular-nums text-foreground">
                          R$ {exp.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
            );
          })()}
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA: CONTAS BANCÁRIAS & CONTROLE DE SALDO */}
      {/* ========================================================================= */}
      {activeTab === "contas" && (() => {
        const filteredAccounts = bankAccounts
          .filter((acc) => {
            if (accountFilters.tipo !== "TODOS" && acc.tipo !== accountFilters.tipo) return false;
            if (accountFilters.busca.trim()) {
              const q = accountFilters.busca.trim().toLowerCase();
              const hay = [acc.descricao, acc.banco, acc.agencia, acc.conta, acc.tipo]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })
          .sort((a, b) => {
            switch (accountFilters.sortBy) {
              case "descricao_desc":
                return (b.descricao || "").localeCompare(a.descricao || "", "pt-BR");
              case "banco_asc":
                return (a.banco || "").localeCompare(b.banco || "", "pt-BR");
              case "saldo_desc":
                return (b.saldoCalculado ?? b.saldoInicial ?? 0) - (a.saldoCalculado ?? a.saldoInicial ?? 0);
              case "saldo_asc":
                return (a.saldoCalculado ?? a.saldoInicial ?? 0) - (b.saldoCalculado ?? b.saldoInicial ?? 0);
              default:
                return (a.descricao || "").localeCompare(b.descricao || "", "pt-BR");
            }
          });

        return (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border border-border p-6 rounded-2xl shadow-xs">
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <Landmark className="w-5 h-5 text-[#0B3D91]" />
                <span>Contas Bancárias & Controle de Saldo Real</span>
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Acompanhe o saldo inicial, as entradas baixadas e as saídas pagas calculando exatamente quanto deve ter em conta.
              </p>
            </div>

            <button
              onClick={() => setShowNewAccountModal(true)}
              className="px-4 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Conta Bancária</span>
            </button>
          </div>

          {/* Filtros e Ordenação de Contas Bancárias */}
          <div className="bg-card border border-border rounded-2xl p-3 shadow-xs grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs items-end">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Buscar (Conta / Banco / Agência)</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filtrar por nome, banco, agência ou número..."
                  value={accountFilters.busca}
                  onChange={(e) => setAccountFilters({ ...accountFilters, busca: e.target.value })}
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Tipo</label>
              <select
                value={accountFilters.tipo}
                onChange={(e) => setAccountFilters({ ...accountFilters, tipo: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
              >
                <option value="TODOS">Todos os Tipos</option>
                <option value="CORRENTE">Conta Corrente</option>
                <option value="POUPANCA">Poupança</option>
                <option value="INVESTIMENTO">Investimento</option>
                <option value="CAIXA">Caixa Físico</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Ordenar por</label>
              <select
                value={accountFilters.sortBy}
                onChange={(e) => setAccountFilters({ ...accountFilters, sortBy: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
              >
                <option value="descricao_asc">Nome (A-Z)</option>
                <option value="descricao_desc">Nome (Z-A)</option>
                <option value="banco_asc">Banco (A-Z)</option>
                <option value="saldo_desc">Maior Saldo</option>
                <option value="saldo_asc">Menor Saldo</option>
              </select>
            </div>
          </div>

          {/* Cards de Contas Bancárias com Saldo Calculado */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAccounts.map((account) => (
              <div
                key={account.id}
                className="bg-card border border-border p-6 rounded-2xl shadow-xs space-y-4 relative overflow-hidden"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-muted-foreground uppercase">{account.banco}</span>
                    <h3 className="text-base font-bold text-foreground">{account.descricao}</h3>
                  </div>
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-sm"
                    style={{ backgroundColor: account.cor || "#0B3D91" }}
                  >
                    <Landmark className="w-5 h-5" />
                  </div>
                </div>

                <div className="text-xs font-mono text-muted-foreground flex gap-4">
                  <span>Agência: <strong>{account.agencia}</strong></span>
                  <span>Conta: <strong>{account.conta}</strong></span>
                </div>

                <div className="pt-3 border-t border-border space-y-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 border border-border flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-foreground uppercase block">
                        Saldo Conforme Extrato
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {account.dataUltimoExtrato
                          ? `Último lançamento em ${new Date(account.dataUltimoExtrato).toLocaleDateString("pt-BR")} (${account.competenciaUltimoExtrato})`
                          : `Saldo inicial cadastrado`}
                      </span>
                    </div>
                    <strong className="text-base font-sans font-bold tabular-nums text-foreground">
                      R$ {(account.saldoExtrato ?? account.saldoCalculado ?? account.saldoInicial).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </strong>
                  </div>

                  <div className="space-y-1.5 px-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-emerald-600 flex items-center gap-1">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        Entradas após o extrato ({account.qtdEntradasPos || 0}):
                      </span>
                      <span className="font-sans text-emerald-600 font-semibold tabular-nums">
                        + R$ {(account.totalEntradas || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-red-600 flex items-center gap-1">
                        <ArrowDownRight className="w-3.5 h-3.5" />
                        Saídas após o extrato ({account.qtdSaidasPos || 0}):
                      </span>
                      <span className="font-sans text-red-600 font-semibold tabular-nums">
                        - R$ {(account.totalSaidas || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-border flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-[#0B3D91] uppercase block">
                        Saldo Previsto (Próximo Extrato)
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        Extrato + lançamentos com data posterior
                      </span>
                    </div>
                    <strong
                      className={`text-lg font-sans font-bold tabular-nums ${
                        (account.saldoPrevisto ?? account.saldoCalculado ?? account.saldoInicial) >= 0
                          ? "text-[#0B3D91]"
                          : "text-red-600"
                      }`}
                    >
                      R$ {(account.saldoPrevisto ?? account.saldoCalculado ?? account.saldoInicial).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        );
      })()}
      {activeTab === "extrato" && (
        <div className="space-y-6">
          {/* Card de Importação dos 3 Arquivos */}
          <div className="bg-card border border-border p-6 rounded-2xl shadow-xs">
            <h2 className="text-base font-bold text-foreground mb-1">
              Importação do Extrato Bancário Sicredi (3 Arquivos)
            </h2>
            <p className="text-xs text-muted-foreground mb-4">
              Conforme exigido pelo processo contábil, anexe os 3 arquivos gerados pelo banco (OFX, TXT e PDF).
              O sistema armazenará os 3 na pasta de extrato do período e lerá os dados do arquivo <strong>.OFX</strong> para a conciliação.
            </p>

            <form onSubmit={handleUploadExtrato} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="border border-dashed border-border rounded-xl p-4 text-center bg-slate-50">
                <p className="text-xs font-bold text-[#0B3D91] uppercase">1. Arquivo .OFX (Obrigatório)</p>
                <input
                  type="file"
                  accept=".ofx"
                  required
                  onChange={(e) => setOfxFile(e.target.files?.[0] || null)}
                  className="mt-2 text-xs file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:bg-[#0B3D91] file:text-white cursor-pointer"
                />
              </div>

              <div className="border border-dashed border-border rounded-xl p-4 text-center bg-slate-50">
                <p className="text-xs font-bold text-muted-foreground uppercase">2. Arquivo .TXT</p>
                <input
                  type="file"
                  accept=".txt"
                  onChange={(e) => setTxtFile(e.target.files?.[0] || null)}
                  className="mt-2 text-xs file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:bg-slate-700 file:text-white cursor-pointer"
                />
              </div>

              <div className="border border-dashed border-border rounded-xl p-4 text-center bg-slate-50">
                <p className="text-xs font-bold text-muted-foreground uppercase">3. Arquivo .PDF</p>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                  className="mt-2 text-xs file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:bg-slate-700 file:text-white cursor-pointer"
                />
              </div>

              <div className="sm:col-span-3 flex justify-end">
                <button
                  type="submit"
                  disabled={uploadingExtrato}
                  className="px-6 py-2.5 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-semibold text-xs flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {uploadingExtrato ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Processando OFX...</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-4 h-4" />
                      <span>Importar Extrato e Conciliar</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Visualização da Planilha Exatamente no Modelo do Print */}
          <div className="space-y-4">
            {/* Seletor rápido de competência e botões de atalho */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-card border border-border shadow-xs">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <span>Planilha de Conciliação Bancária</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#0B3D91] text-xs font-bold border border-blue-200">
                    {String(selectedMes).padStart(2, "0")}/{selectedAno}
                  </span>
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Visualização fiel ao modelo com débitos destacados em vermelho e saldo da conta Sicredi
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setSelectedMes(10); setSelectedAno(2026); }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    selectedMes === 10
                      ? "bg-[#0B3D91] text-white shadow-sm ring-2 ring-[#00A6FF]/40"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  📁 Outubro / 2026 (Extrato Importado)
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectedMes(11); setSelectedAno(2026); }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    selectedMes === 11
                      ? "bg-[#0B3D91] text-white shadow-sm ring-2 ring-[#00A6FF]/40"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  📁 Novembro / 2026
                </button>

                <button
                  type="button"
                  onClick={handleAutoConciliate}
                  disabled={conciliatingAuto}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00A6FF] hover:bg-[#0091e0] text-[#06152d] font-bold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${conciliatingAuto ? "animate-spin" : ""}`} />
                  <span>{conciliatingAuto ? "Conciliando..." : "Conciliar Automaticamente"}</span>
                </button>

                <a
                  href={`/api/financeiro/conciliacao/exportar-excel?mes=${selectedMes}&ano=${selectedAno}`}
                  download
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm transition-all cursor-pointer ml-1"
                >
                  <Download className="w-4 h-4" />
                  <span>Excel (.xlsx)</span>
                </a>
              </div>
            </div>

            {/* Banner de Ajuda quando visualizando Novembro sem extrato carregado */}
            {selectedMes === 11 && (!extratoStatement || !extratoStatement.transacoes || extratoStatement.transacoes.length === 0) && (
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 text-[#0B3D91] flex items-center justify-center font-bold text-sm shrink-0">
                    ℹ️
                  </div>
                  <div>
                    <p className="font-bold text-sm text-[#0B3D91]">
                      Extrato do Sicredi de Outubro/2026 importado com sucesso!
                    </p>
                    <p className="text-xs text-blue-800 mt-0.5">
                      Os 3 arquivos (.ofx, .txt, .pdf) recebidos por e-mail referem-se à competência de <strong>Outubro/2026</strong> (com 12 movimentações e saldo final de R$ 4.411,00).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { setSelectedMes(10); setSelectedAno(2026); }}
                  className="px-4 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-bold text-xs shadow-sm transition-all cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  Visualizar Outubro/2026 →
                </button>
              </div>
            )}

            {/* Listagem dos arquivos de extrato anexados */}
            {extratoStatement?.anexos && extratoStatement.anexos.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-border text-xs">
                <span className="font-semibold text-muted-foreground">Documentos do Extrato ({extratoStatement.anexos.length}):</span>
                {extratoStatement.anexos.map((att: any) => (
                  <a
                    key={att.id}
                    href={`/api/financeiro/anexos/${att.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-border hover:border-[#00A6FF] text-[#0B3D91] font-medium text-[11px] transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#00A6FF]" />
                    <span>{att.nomeOriginal}</span>
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                ))}
              </div>
            )}

            {/* Filtros do Extrato & Conciliação */}
            <div className="bg-card border border-border rounded-2xl p-3 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs items-end">
              <div className="lg:col-span-2">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Buscar (Descrição / NF / Documento)</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filtrar descrição ou documento..."
                    value={extratoFilters.busca}
                    onChange={(e) => setExtratoFilters({ ...extratoFilters, busca: e.target.value })}
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Tipo</label>
                <select
                  value={extratoFilters.tipo}
                  onChange={(e) => setExtratoFilters({ ...extratoFilters, tipo: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="TODOS">Todos</option>
                  <option value="DEBIT">Débitos (Saídas)</option>
                  <option value="CREDIT">Créditos (Entradas)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Conciliado</label>
                <select
                  value={extratoFilters.conciliado}
                  onChange={(e) => setExtratoFilters({ ...extratoFilters, conciliado: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="TODOS">Todos</option>
                  <option value="SIM">Sim</option>
                  <option value="NAO">Não</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Data Inicial</label>
                <input
                  type="date"
                  value={extratoFilters.dataInicio}
                  onChange={(e) => setExtratoFilters({ ...extratoFilters, dataInicio: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              <div className="flex items-end gap-1.5">
                <div className="flex-1">
                  <label className="block text-[10px] font-semibold text-muted-foreground mb-1">Data Final</label>
                  <input
                    type="date"
                    value={extratoFilters.dataFim}
                    onChange={(e) => setExtratoFilters({ ...extratoFilters, dataFim: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-background outline-none"
                  />
                </div>
                {(extratoFilters.busca || extratoFilters.tipo !== "TODOS" || extratoFilters.conciliado !== "TODOS" || extratoFilters.dataInicio || extratoFilters.dataFim) && (
                  <button
                    type="button"
                    onClick={() => setExtratoFilters({ busca: "", tipo: "TODOS", conciliado: "TODOS", dataInicio: "", dataFim: "" })}
                    className="px-2.5 py-1.5 rounded-xl border border-border bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {/* Tabela Idêntica ao Print */}
            <div className="border border-[#002060] rounded-xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  {/* Linha 1: Instruções em Azul Marinho Escuro */}
                  <thead>
                    <tr className="bg-[#002060] text-white text-[11px] font-bold text-center border-b border-white/20">
                      <th className="py-3 px-3 w-32 border-r border-white/20">
                        Inserir a Data que o fato ocorreu
                      </th>
                      <th className="py-3 px-3 w-28 border-r border-white/20">
                        Inserir o nº da NF se houver
                      </th>
                      <th className="py-3 px-4 border-r border-white/20 text-center">
                        Inserir breve descrição sobre o pagamento ou recebimento
                      </th>
                      <th className="py-3 px-4 w-44 border-r border-white/20 text-center">
                        Valor deve ser exatamente igual ao extrato bancario
                      </th>
                      <th className="py-3 px-4 w-44 text-center border-r border-white/20">
                        Saldo deve ser igual ao saldo da conta bancária
                      </th>
                      <th className="py-3 px-3 w-36 text-center">
                        Vínculo com título
                      </th>
                    </tr>

                    {/* Linha 2: Cabeçalhos das Colunas */}
                    <tr className="bg-[#002060] text-white font-extrabold uppercase text-xs border-b border-slate-300">
                      <th onClick={() => toggleExtratoSort("data")} className="py-2.5 px-3 text-center border-r border-white/20 cursor-pointer select-none hover:bg-[#0B3D91] transition-colors">
                        DATA{renderSortIcon("data", extratoSort.key, extratoSort.dir)}
                      </th>
                      <th onClick={() => toggleExtratoSort("nf")} className="py-2.5 px-3 text-center border-r border-white/20 cursor-pointer select-none hover:bg-[#0B3D91] transition-colors">
                        NF{renderSortIcon("nf", extratoSort.key, extratoSort.dir)}
                      </th>
                      <th onClick={() => toggleExtratoSort("descricao")} className="py-2.5 px-4 text-left border-r border-white/20 cursor-pointer select-none hover:bg-[#0B3D91] transition-colors">
                        DESCRIÇÃO{renderSortIcon("descricao", extratoSort.key, extratoSort.dir)}
                      </th>
                      <th onClick={() => toggleExtratoSort("valor")} className="py-2.5 px-4 text-right border-r border-white/20 cursor-pointer select-none hover:bg-[#0B3D91] transition-colors">
                        VALOR{renderSortIcon("valor", extratoSort.key, extratoSort.dir)}
                      </th>
                      <th onClick={() => toggleExtratoSort("saldo")} className="py-2.5 px-4 text-right border-r border-white/20 cursor-pointer select-none hover:bg-[#0B3D91] transition-colors">
                        SALDO{renderSortIcon("saldo", extratoSort.key, extratoSort.dir)}
                      </th>
                      <th className="py-2.5 px-3 text-center">CONCILIAÇÃO</th>
                    </tr>
                  </thead>

                  <tbody className="bg-white divide-y divide-slate-200 font-mono">
                    {/* Linha 3: Saldo Anterior */}
                    <tr className="bg-slate-50 font-bold">
                      <td className="py-2 px-3 border-r border-slate-200"></td>
                      <td className="py-2 px-3 border-r border-slate-200"></td>
                      <td className="py-2 px-4 border-r border-slate-200 font-sans uppercase">
                        SALDO ANTERIOR
                      </td>
                      <td className="py-2 px-4 border-r border-slate-200 text-right"></td>
                      <td className="py-2 px-4 text-right text-foreground border-r border-slate-200">
                        R${(extratoStatement?.saldoInicial || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-3"></td>
                    </tr>

                    {/* Linhas das Transações */}
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center font-sans">
                          <div className="inline-flex flex-col items-center gap-2 text-[#0B3D91]">
                            <Loader2 className="w-6 h-6 animate-spin" />
                            <span className="text-xs font-semibold text-muted-foreground">
                              Carregando extrato bancário de {String(selectedMes).padStart(2, "0")}/{selectedAno}...
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : extratoStatement?.transacoes && extratoStatement.transacoes.length > 0 ? (
                      [...extratoStatement.transacoes]
                        .filter((t: any) => {
                          if (extratoFilters.tipo === "DEBIT" && t.valor >= 0) return false;
                          if (extratoFilters.tipo === "CREDIT" && t.valor < 0) return false;
                          if (extratoFilters.conciliado === "SIM" && !t.conciliado) return false;
                          if (extratoFilters.conciliado === "NAO" && t.conciliado) return false;
                          if (!matchDateRange(t.data, extratoFilters.dataInicio, extratoFilters.dataFim)) return false;
                          if (extratoFilters.busca.trim()) {
                            const q = extratoFilters.busca.trim().toLowerCase();
                            const hay = [t.descricao, t.receivable?.numeroNf, t.payable?.numeroDocumento, t.numeroDocumento]
                              .filter(Boolean)
                              .join(" ")
                              .toLowerCase();
                            if (!hay.includes(q)) return false;
                          }
                          return true;
                        })
                        .sort((a: any, b: any) => {
                          const mult = extratoSort.dir === "asc" ? 1 : -1;
                          switch (extratoSort.key) {
                            case "data":
                              return (new Date(a.data).getTime() - new Date(b.data).getTime()) * mult;
                            case "nf": {
                              const nfA = a.receivable?.numeroNf || a.payable?.numeroDocumento || a.numeroDocumento || "";
                              const nfB = b.receivable?.numeroNf || b.payable?.numeroDocumento || b.numeroDocumento || "";
                              return String(nfA).localeCompare(String(nfB), "pt-BR", { numeric: true }) * mult;
                            }
                            case "descricao":
                              return (a.descricao || "").localeCompare(b.descricao || "", "pt-BR", { sensitivity: "base" }) * mult;
                            case "valor":
                              return ((a.valor || 0) - (b.valor || 0)) * mult;
                            case "saldo":
                              return ((a.saldo || 0) - (b.saldo || 0)) * mult;
                            default:
                              return 0;
                          }
                        })
                        .map((t: any) => (
                        <tr key={t.id} className="hover:bg-slate-50:bg-slate-800/30">
                          <td className="py-2 px-3 text-center border-r border-slate-200">
                            {new Date(t.data).toLocaleDateString("pt-BR")}
                          </td>
                          <td className="py-2 px-3 text-center border-r border-slate-200 font-sans">
                            {t.receivable?.numeroNf || t.payable?.numeroDocumento || t.numeroDocumento || ""}
                          </td>
                          <td className="py-2 px-4 border-r border-slate-200 font-sans text-foreground">
                            {t.descricao}
                          </td>
                          <td
                            className={`py-2 px-4 text-right border-r border-slate-200 font-bold ${
                              t.valor < 0 ? "text-red-600" : "text-foreground"
                            }`}
                          >
                            {t.valor < 0 ? "-" : ""}R${Math.abs(t.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2 px-4 text-right text-foreground font-bold border-r border-slate-200">
                            R${(t.saldo || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2 px-3 text-center font-sans">
                            {t.conciliado && (t.payableId || t.receivableId) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setConciliateModal({
                                    open: true,
                                    transaction: t,
                                    selectedId: t.payableId || t.receivableId || "",
                                    saving: false,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 hover:bg-emerald-200 text-[10px] font-bold cursor-pointer"
                                title="Clique para alterar ou desvincular"
                              >
                                <Check className="w-3 h-3" />
                                <span>Conciliado</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setConciliateModal({
                                    open: true,
                                    transaction: t,
                                    selectedId: "",
                                    saving: false,
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-[#0B3D91] hover:bg-[#082e6e] text-white text-[10px] font-semibold cursor-pointer"
                              >
                                Conciliar
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-muted-foreground font-sans">
                          Importe o arquivo .OFX acima para visualizar os dados de conciliação deste mês.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* SEÇÃO INTEGRADA: FECHAMENTO MENSAL E ENVIO DE E-MAIL */}
            {(() => {
              const trans = extratoStatement?.transacoes || [];
              const temTransacoes = trans.length > 0;
              const pendentes = trans.filter((t: any) => !t.conciliado || (!t.payableId && !t.receivableId));
              const todasConciliadas = temTransacoes && pendentes.length === 0;

              return (
                <div className="pt-6 border-t border-border space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                        <FolderArchive className="w-5 h-5 text-[#0B3D91]" />
                        <span>Fechamento Mensal e Envio Contábil</span>
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        O fechamento compactado (.ZIP) vincula exatamente os dados, extrato e lançamentos conciliados da competência {String(selectedMes).padStart(2, "0")}/{selectedAno}.
                      </p>
                    </div>

                    {!todasConciliadas && (
                      <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                          {!temTransacoes
                            ? "Importe um extrato bancário para liberar o fechamento."
                            : `${pendentes.length} linha(s) pendente(s) de conciliação.`}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Estrutura do Pacote ZIP */}
                    <div className="bg-card border border-border p-6 rounded-2xl shadow-xs space-y-4">
                      <div>
                        <h4 className="text-sm font-bold text-foreground">
                          Pacote de Fechamento Compactado (.ZIP)
                        </h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Competência: {String(selectedMes).padStart(2, "0")}/{selectedAno}
                        </p>
                      </div>

                      <div className="p-4 rounded-xl bg-slate-50 border border-border text-xs space-y-2 font-mono">
                        <p className="font-bold text-[#0B3D91] flex items-center gap-1.5 font-sans">
                          <FolderArchive className="w-4 h-4" />
                          <span>Fechamento_APAA_{selectedAno}_{String(selectedMes).padStart(2, "0")}.zip</span>
                        </p>
                        <div className="pl-4 space-y-1 text-slate-600">
                          <p>📄 Conciliacao_Bancaria_{selectedAno}_{String(selectedMes).padStart(2, "0")}.xlsx</p>
                          <p>📁 Extrato/ (Arquivos .ofx, .txt, .pdf vinculados a esta tela)</p>
                          <p>📁 NFs emitidas/ (Notas Fiscais conciliadas do período)</p>
                          <p>📁 Boletos e NFs a pagar/ (Boletos e notas conciliadas do período)</p>
                          <p>📁 Comprovantes/ (Comprovantes vinculados às transações conciliadas)</p>
                        </div>
                      </div>

                      <div className="pt-2">
                        {todasConciliadas ? (
                          <a
                            href={`/api/financeiro/fechamento/zip?mes=${selectedMes}&ano=${selectedAno}`}
                            download
                            className="w-full py-3 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                            <span>Baixar Arquivo .ZIP do Período</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="w-full py-3 rounded-xl bg-slate-200 text-slate-400 font-semibold text-xs flex items-center justify-center gap-2 cursor-not-allowed"
                            title="Concilie todas as linhas do extrato para habilitar o download"
                          >
                            <Download className="w-4 h-4" />
                            <span>Baixar Arquivo .ZIP (Bloqueado)</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Formulário de Envio de E-mail */}
                    <div className="bg-card border border-border p-6 rounded-2xl shadow-xs space-y-4">
                      <div>
                        <h4 className="text-sm font-bold text-foreground">
                          Enviar Fechamento por E-mail
                        </h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Remetente: <strong>{user.email}</strong> ({user.name})
                        </p>
                      </div>

                      <form onSubmit={handleSendClosingEmail} className="space-y-3">
                        <div>
                          <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">
                            E-mail do Destinatário (ex: Contabilidade)
                          </label>
                          <input
                            type="email"
                            required
                            placeholder="contabilidade@escritorio.com.br"
                            value={emailDestinatario}
                            onChange={(e) => setEmailDestinatario(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-xs focus:ring-2 focus:ring-[#00A6FF] outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">
                            Assunto
                          </label>
                          <input
                            type="text"
                            placeholder={`Fechamento Financeiro APAA - ${String(selectedMes).padStart(2, "0")}/${selectedAno}`}
                            value={emailAssunto}
                            onChange={(e) => setEmailAssunto(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-xs focus:ring-2 focus:ring-[#00A6FF] outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-muted-foreground uppercase mb-1">
                            Mensagem Adicional
                          </label>
                          <textarea
                            rows={3}
                            placeholder="Olá, segue em anexo o fechamento bancário e contábil deste mês."
                            value={emailMensagem}
                            onChange={(e) => setEmailMensagem(e.target.value)}
                            className="w-full px-3.5 py-2 rounded-xl border border-border bg-background text-xs focus:ring-2 focus:ring-[#00A6FF] outline-none"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={!todasConciliadas || enviandoEmail}
                          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          title={
                            !todasConciliadas
                              ? "Todas as linhas do extrato precisam estar conciliadas para enviar o fechamento"
                              : ""
                          }
                        >
                          {enviandoEmail ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Empacotando e enviando e-mail...</span>
                            </>
                          ) : (
                            <>
                              <Send className="w-4 h-4" />
                              <span>Enviar E-mail com Pacote .ZIP Anexado</span>
                            </>
                          )}
                        </button>
                      </form>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 5: AUTOMAÇÃO COM IA (GEMINI MULTIMODAL & GMAIL) */}
      {/* ========================================================================= */}
      {activeTab === "ia" && (
        <div className="space-y-6">
          {/* Caixa de Sincronização do Marcador Gmail */}
          <div className="bg-gradient-to-r from-[#0B3D91]/10 via-[#00A6FF]/10 to-transparent border border-[#0B3D91]/20 p-6 rounded-2xl shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#0B3D91] text-white">
                  <Mail className="w-3 h-3" />
                  E-mail Oficial: apaaerp@gmail.com
                </span>
                <h3 className="text-base font-bold text-foreground">
                  Captura Automática por Marcador do Gmail
                </h3>
                <p className="text-xs text-muted-foreground max-w-xl">
                  O app acessa a caixa do <strong>apaaerp@gmail.com</strong>, lê os e-mails com notas, comprovantes e boletos anexados, processa os arquivos com IA e efetua os lançamentos e baixas correspondentes.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("logs");
                      fetchLogs();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-[#00A6FF] font-bold hover:underline cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    <span>Ver Logs Técnicos & Diagnóstico da IA</span>
                  </button>
                </div>
              </div>

              <button
                onClick={handleSyncGmail}
                disabled={syncingEmail}
                className="px-5 py-3 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50 shrink-0"
              >
                {syncingEmail ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Conectando e Lendo E-mails...</span>
                  </>
                ) : (
                  <>
                    <Mail className="w-4 h-4" />
                    <span>Verificar e Importar E-mails Agora</span>
                  </>
                )}
              </button>
            </div>

            {/* Resultado da Sincronização do Gmail */}
            {syncEmailResult && (
              <div className="mt-4 p-4 rounded-xl bg-card border border-border text-xs space-y-2">
                <p className="font-bold text-emerald-600 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Sincronização com o Gmail Concluída!</span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center font-mono">
                  <div className="p-2 rounded-lg bg-muted/40">
                    <span className="text-[10px] text-muted-foreground block font-sans">E-mails Lidos</span>
                    <strong className="text-sm">{syncEmailResult.totalEmailsProcessados}</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-muted/40">
                    <span className="text-[10px] text-muted-foreground block font-sans">Anexos Lidos</span>
                    <strong className="text-sm">{syncEmailResult.totalAnexosProcessados}</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-red-50 text-red-600">
                    <span className="text-[10px] block font-sans">Contas a Pagar</span>
                    <strong className="text-sm">{syncEmailResult.contasPagarCriadas}</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                    <span className="text-[10px] block font-sans">Contas a Receber</span>
                    <strong className="text-sm">{syncEmailResult.contasReceberCriadas}</strong>
                  </div>
                </div>
                {syncEmailResult.baixasEfetuadas > 0 && (
                  <p className="text-[11px] text-emerald-700 font-semibold pt-1">
                    ✔ {syncEmailResult.baixasEfetuadas} comprovante(s) liquidaram contas pendentes automaticamente.
                  </p>
                )}
                {syncEmailResult.erros && syncEmailResult.erros.length > 0 && (
                  <div className="text-[11px] text-red-600 pt-1">
                    {syncEmailResult.erros.map((err: string, idx: number) => (
                      <p key={idx}>⚠ {err}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="bg-card border border-border p-6 rounded-2xl shadow-xs">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-xl bg-[#FF7A00]/10 text-[#FF7A00] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Leitura e Classificação Inteligente com IA (Gemini)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Envie qualquer boleto, nota fiscal (PDF, imagem, XML) ou comprovante bancário. A IA reconhecerá o pagador/recebedor pelo CNPJ e efetuará o lançamento ou a baixa automaticamente.
                </p>
              </div>
            </div>

            <div className="mt-4 p-6 border-2 border-dashed border-border rounded-2xl text-center bg-slate-50">
              <UploadCloud className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
              <p className="text-xs font-semibold text-foreground">
                Selecione um, vários arquivos ou uma pasta inteira de documentos
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Formatos aceitos: PDF, Imagens (PNG, JPG), XML (NF-e/NFS-e)
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-semibold text-xs cursor-pointer shadow-xs transition-all">
                  <FileText className="w-4 h-4" />
                  <span>Selecionar Arquivos (Vários)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.xml"
                    onChange={(e) => handleSelectIaFiles(e.target.files)}
                    className="hidden"
                  />
                </label>

                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-semibold text-xs cursor-pointer shadow-xs transition-all">
                  <FolderArchive className="w-4 h-4" />
                  <span>Selecionar Pasta Inteira</span>
                  <input
                    type="file"
                    multiple
                    {...({ webkitdirectory: "", directory: "" } as any)}
                    onChange={(e) => handleSelectIaFiles(e.target.files)}
                    className="hidden"
                  />
                </label>
              </div>

              {iaFiles.length > 0 && (
                <div className="mt-4 space-y-3">
                  <p className="text-xs font-bold text-[#0B3D91]">
                    {iaFiles.length} arquivo(s) selecionado(s) pronto(s) para importação
                  </p>
                  <div className="max-h-32 overflow-y-auto bg-white border border-border rounded-xl p-2 text-left text-[11px] space-y-1">
                    {iaFiles.map((f, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 px-2 py-0.5 rounded hover:bg-slate-50">
                        <span className="truncate font-medium text-foreground">{f.name}</span>
                        <span className="text-muted-foreground shrink-0">{(f.size / 1024).toFixed(1)} KB</span>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={handleAnalyzeWithIA}
                    disabled={analyzingIa}
                    className="px-6 py-2.5 rounded-xl bg-[#FF7A00] hover:bg-[#e06b00] text-white font-semibold text-xs flex items-center gap-2 mx-auto shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {analyzingIa ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>
                          {iaBatchProgress
                            ? `Processando ${iaBatchProgress.current} de ${iaBatchProgress.total}: ${iaBatchProgress.currentName}...`
                            : "A Inteligência Artificial está lendo os documentos..."}
                        </span>
                      </>
                    ) : (
                      <>
                        <Bot className="w-4 h-4" />
                        <span>Importar Todos com IA ({iaFiles.length})</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Resumo da Importação em Lote */}
            {iaBatchResults.length > 0 && (
              <div className="mt-5 p-4 rounded-xl bg-slate-50 border border-border text-xs space-y-2">
                <p className="font-bold text-foreground">
                  Resultado da Importação em Lote ({iaBatchResults.filter((r) => r.ok).length}/{iaBatchResults.length} com sucesso)
                </p>
                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {iaBatchResults.map((r, i) => (
                    <div
                      key={i}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[11px] ${
                        r.ok ? "bg-emerald-50/70 border-emerald-200 text-emerald-900" : "bg-red-50/70 border-red-200 text-red-900"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-bold truncate">{r.name}</p>
                        <p className="text-[10px] opacity-80 truncate">{r.message}</p>
                      </div>
                      {r.ok && r.valor !== undefined && (
                        <span className="font-bold tabular-nums shrink-0">
                          R$ {r.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Resultado da Análise */}
            {iaResult && (
              <div className="mt-6 p-4 rounded-xl bg-slate-50 border border-border text-xs space-y-2">
                <p className="font-bold text-emerald-600 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Documento Processado com Sucesso!</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-foreground">
                  <div>
                    <span className="font-semibold text-muted-foreground">Tipo Identificado:</span>{" "}
                    {iaResult.analysis?.tipoDocumento}
                  </div>
                  <div>
                    <span className="font-semibold text-muted-foreground">Valor Extraído:</span> R${" "}
                    {iaResult.analysis?.valor?.toFixed(2)}
                  </div>
                  <div>
                    <span className="font-semibold text-muted-foreground">Pagador:</span>{" "}
                    {iaResult.analysis?.nomePagador || iaResult.analysis?.cnpjPagador || "Não informado"}
                  </div>
                  <div>
                    <span className="font-semibold text-muted-foreground">Beneficiário:</span>{" "}
                    {iaResult.analysis?.nomeRecebedor || iaResult.analysis?.cnpjRecebedor || "Não informado"}
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-muted-foreground">Ação Realizada pelo App:</span>{" "}
                    <span className="font-bold text-[#0B3D91]">{iaResult.createdType}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 8: LOGS & DIAGNÓSTICO TÉCNICO DA IA */}
      {/* ========================================================================= */}
      {activeTab === "logs" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border border-border p-6 rounded-2xl shadow-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#0B3D91]/10 text-[#0B3D91] flex items-center justify-center">
                  <Terminal className="w-4 h-4" />
                </div>
                <h2 className="text-lg font-bold text-foreground">Logs de Auditoria &amp; Diagnóstico da IA</h2>
              </div>
              <p className="text-xs text-muted-foreground">
                Rastreamento técnico de conexões IMAP, e-mails localizados, anexos desempacotados, valores e eventuais erros.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleCopyLogsPrompt}
                disabled={logsData.length === 0}
                className="px-4 py-2.5 rounded-xl bg-[#00A6FF] hover:bg-[#0091e0] text-[#06152d] font-bold text-xs flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50 transition-all"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-900" />
                    <span>Copiado! Cole no Chat com o Assistente</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copiar Logs no Modelo Prompt</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={fetchLogs}
                disabled={loadingLogs}
                title="Atualizar Logs"
                className="p-2.5 rounded-xl border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-all cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loadingLogs ? "animate-spin" : ""}`} />
              </button>

              <button
                type="button"
                onClick={handleClearLogs}
                title="Limpar Histórico de Logs"
                className="p-2.5 rounded-xl border border-border hover:bg-red-50 hover:text-red-600 text-muted-foreground transition-all cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filtros de Logs Avançados */}
          <div className="bg-card border border-border p-4 rounded-2xl shadow-xs space-y-3">
            {/* Filtros de Nível */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
              <span className="text-xs font-bold text-muted-foreground uppercase mr-1 shrink-0">Nível:</span>
              {["TODOS", "ERROR", "WARN", "SUCCESS", "INFO"].map((flt) => {
                const count = flt === "TODOS" ? logsData.length : logsData.filter((l) => l.nivel === flt).length;
                const isSelected = logsFilter === flt;
                return (
                  <button
                    key={flt}
                    onClick={() => setLogsFilter(flt)}
                    className={`px-3 py-1 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      isSelected
                        ? "bg-[#0B3D91] text-white shadow-xs"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                    }`}
                  >
                    <span>
                      {flt === "TODOS"
                        ? "Todos"
                        : flt === "ERROR"
                        ? "Erros ❌"
                        : flt === "WARN"
                        ? "Alertas ⚠️"
                        : flt === "SUCCESS"
                        ? "Sucesso ✅"
                        : "Info ℹ️"}
                    </span>
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${isSelected ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Filtros por Tipo de Operação, Data e Busca por Palavra-chave */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border text-xs">
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                  Tipo de Operação
                </label>
                <select
                  value={logsTipoFilter}
                  onChange={(e) => setLogsTipoFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-xs font-semibold focus:ring-2 focus:ring-[#00A6FF] outline-none"
                >
                  <option value="TODOS">Todos os Tipos</option>
                  <option value="GMAIL_SYNC">📩 Importação Gmail</option>
                  <option value="FECHAMENTO_EXPORT">📦 Exportação ZIP Fechamento</option>
                  <option value="FECHAMENTO_EMAIL">✉️ Envio Fechamento E-mail</option>
                  <option value="ANEXO_DOWNLOAD">📥 Download Anexos</option>
                  <option value="IA_EXTRACAO">🤖 IA & Processamento</option>
                  <option value="SISTEMA">⚙️ Sistema & Outros</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                  Filtrar por Data
                </label>
                <input
                  type="date"
                  value={logsDateFilter}
                  onChange={(e) => setLogsDateFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-xs focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                  Buscar no Título ou Conteúdo
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Ex: extrato, zip, erro, email..."
                    value={logsSearch}
                    onChange={(e) => setLogsSearch(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background text-xs focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                  {(logsSearch || logsDateFilter || logsTipoFilter !== "TODOS" || logsFilter !== "TODOS") && (
                    <button
                      type="button"
                      onClick={() => {
                        setLogsFilter("TODOS");
                        setLogsTipoFilter("TODOS");
                        setLogsDateFilter("");
                        setLogsSearch("");
                      }}
                      className="absolute right-2 top-2 text-[10px] text-red-600 font-bold hover:underline"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Lista de Logs */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs divide-y divide-border">
            {loadingLogs ? (
              <div className="p-8 text-center text-muted-foreground flex flex-col items-center justify-center gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-[#00A6FF]" />
                <span className="text-xs">Carregando histórico de logs...</span>
              </div>
            ) : logsData.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground space-y-2">
                <Terminal className="w-8 h-8 mx-auto text-slate-400" />
                <p className="text-xs font-semibold">Nenhum log registrado ainda.</p>
              </div>
            ) : (() => {
              const filteredLogs = logsData.filter((log) => {
                if (logsFilter !== "TODOS" && log.nivel !== logsFilter) return false;
                if (logsTipoFilter !== "TODOS" && log.tipo !== logsTipoFilter) return false;
                if (logsDateFilter) {
                  const d = new Date(log.createdAt);
                  const year = d.getFullYear();
                  const month = String(d.getMonth() + 1).padStart(2, "0");
                  const day = String(d.getDate()).padStart(2, "0");
                  const localLogDateStr = `${year}-${month}-${day}`;
                  if (localLogDateStr !== logsDateFilter) return false;
                }
                if (logsSearch.trim()) {
                  const query = logsSearch.toLowerCase();
                  const matchTitle = (log.titulo || "").toLowerCase().includes(query);
                  const matchMsg = (log.mensagem || "").toLowerCase().includes(query);
                  const matchDetails = (log.detalhes || "").toLowerCase().includes(query);
                  if (!matchTitle && !matchMsg && !matchDetails) return false;
                }
                return true;
              });

              if (filteredLogs.length === 0) {
                return (
                  <div className="p-8 text-center text-muted-foreground space-y-2">
                    <Terminal className="w-8 h-8 mx-auto text-slate-400" />
                    <p className="text-xs font-semibold">Nenhum log encontrado para os filtros selecionados.</p>
                  </div>
                );
              }

              return filteredLogs.map((log) => {
                const nivelColors =
                  log.nivel === "ERROR"
                    ? "border-l-red-500 bg-red-50/20"
                    : log.nivel === "WARN"
                    ? "border-l-amber-500 bg-amber-50/20"
                    : log.nivel === "SUCCESS"
                    ? "border-l-emerald-500 bg-emerald-50/20"
                    : "border-l-blue-500 bg-blue-50/20";

                const badgeColors =
                  log.tipo === "FECHAMENTO_EXPORT" || log.tipo === "FECHAMENTO_EMAIL"
                    ? "bg-purple-100 text-purple-900 border border-purple-200"
                    : log.nivel === "ERROR"
                    ? "bg-red-100 text-red-800"
                    : log.nivel === "WARN"
                    ? "bg-amber-100 text-amber-800"
                    : log.nivel === "SUCCESS"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-blue-100 text-blue-800";

                const isFechamento = log.tipo === "FECHAMENTO_EXPORT" || log.tipo === "FECHAMENTO_EMAIL";

                return (
                  <div key={log.id} className={`p-4 border-l-4 text-xs space-y-1.5 transition-colors ${nivelColors}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${badgeColors}`}>
                          {isFechamento ? (log.tipo === "FECHAMENTO_EXPORT" ? "📦 Fechamento ZIP" : "✉️ Fechamento E-mail") : log.tipo}
                        </span>
                        <strong className="text-foreground text-sm font-semibold">{log.titulo}</strong>
                      </div>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {new Date(log.createdAt).toLocaleDateString("pt-BR")} às{" "}
                        {new Date(log.createdAt).toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </span>
                    </div>

                    <p className="text-muted-foreground leading-relaxed">{log.mensagem}</p>

                    {log.detalhes && (
                      <details className="mt-2 group">
                        <summary className="cursor-pointer font-bold text-[11px] text-[#00A6FF] hover:underline select-none">
                          Ver Detalhes do Registro
                        </summary>
                        <pre className="mt-2 p-3 rounded-xl bg-slate-900 text-slate-100 text-[10px] font-mono overflow-x-auto whitespace-pre-wrap">
                          {log.detalhes}
                        </pre>
                      </details>
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: NOVO CONTAS A PAGAR */}
      {/* ========================================================================= */}
      {showNewPayableModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-base font-bold text-foreground mb-4">Novo Título a Pagar</h3>
            <form onSubmit={handleCreatePayable} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Fornecedor</label>
                <input
                  type="text"
                  required
                  placeholder="Nome do fornecedor ou empresa"
                  value={newPayableForm.fornecedorNome}
                  onChange={(e) => setNewPayableForm({ ...newPayableForm, fornecedorNome: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Descrição</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Assinatura de Software, Aluguel, etc."
                  value={newPayableForm.descricao}
                  onChange={(e) => setNewPayableForm({ ...newPayableForm, descricao: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Valor (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="0,00"
                    value={newPayableForm.valorOriginal}
                    onChange={(e) => setNewPayableForm({ ...newPayableForm, valorOriginal: maskCurrencyInput(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none font-sans font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Vencimento</label>
                  <input
                    type="date"
                    required
                    value={newPayableForm.dataVencimento}
                    onChange={(e) => setNewPayableForm({ ...newPayableForm, dataVencimento: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Nº Documento / NF</label>
                  <input
                    type="text"
                    placeholder="Opcional"
                    value={newPayableForm.numeroDocumento}
                    onChange={(e) => setNewPayableForm({ ...newPayableForm, numeroDocumento: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">CNPJ / CPF</label>
                  <input
                    type="text"
                    placeholder="Opcional"
                    value={newPayableForm.fornecedorCpfCnpj}
                    onChange={(e) => setNewPayableForm({ ...newPayableForm, fornecedorCpfCnpj: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-muted-foreground">Categoria da Despesa</label>
                  <button
                    type="button"
                    onClick={async () => {
                      const nova = prompt("Nome da nova categoria de despesa (ex: Licenças de Aplicativos, Compras de Insumos, etc.):");
                      if (nova && nova.trim()) {
                        const catNome = await handleCreateCategory(nova.trim());
                        setNewPayableForm((prev) => ({ ...prev, categoria: catNome }));
                      }
                    }}
                    className="text-[11px] font-bold text-[#00A6FF] hover:underline cursor-pointer flex items-center gap-0.5"
                  >
                    + Nova Categoria
                  </button>
                </div>
                <select
                  value={newPayableForm.categoria}
                  onChange={async (e) => {
                    if (e.target.value === "NOVA") {
                      const nova = prompt("Nome da nova categoria de despesa:");
                      if (nova && nova.trim()) {
                        const catNome = await handleCreateCategory(nova.trim());
                        setNewPayableForm((prev) => ({ ...prev, categoria: catNome }));
                      }
                    } else {
                      setNewPayableForm({ ...newPayableForm, categoria: e.target.value });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                >
                  <option value="Despesas Gerais & Operacionais">Despesas Gerais & Operacionais</option>
                  {categories.map((c) => (
                    <option key={c.id || c.nome} value={c.nome}>
                      {c.nome}
                    </option>
                  ))}
                  <option value="NOVA">+ Cadastrar Nova Categoria...</option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/70 border border-blue-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newPayableForm.recorrente}
                  onChange={(e) => setNewPayableForm({ ...newPayableForm, recorrente: e.target.checked })}
                  className="mt-0.5 cursor-pointer"
                />
                <div>
                  <span className="block font-bold text-[#0B3D91]">
                    🔁 Valor Fixo Mensal (Recorrente por tempo indeterminado)
                  </span>
                  <span className="block text-[10.5px] text-blue-900/80 mt-0.5">
                    Gera automaticamente este lançamento todo mês no mesmo dia de vencimento até você lançar uma ocorrência de encerramento ou alteração de valor.
                  </span>
                </div>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowNewPayableModal(false)}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0B3D91] text-white font-semibold shadow-sm hover:bg-[#082e6e] cursor-pointer"
                >
                  Salvar Título
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: REGISTRAR BAIXA */}
      {/* ========================================================================= */}
      {baixaModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-foreground">
              Registrar Baixa de {baixaModal.tipo === "PAGAR" ? "Pagamento" : "Recebimento"}
            </h3>
            <p className="text-xs text-muted-foreground">
              {baixaModal.item?.descricao} (Total original: R${" "}
              {formatCurrencyInput(baixaModal.item?.valorOriginal)})
            </p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Valor Efetivo (R$)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={baixaModal.valor}
                  onChange={(e) => setBaixaModal({ ...baixaModal, valor: maskCurrencyInput(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">
                  {baixaModal.forma === "CARTAO_CREDITO" ? "Data da Compra no Cartão" : "Data da Liquidação"}
                </label>
                <input
                  type="date"
                  value={baixaModal.data}
                  onChange={(e) => setBaixaModal({ ...baixaModal, data: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">
                  {baixaModal.tipo === "PAGAR" ? "Forma de Pagamento" : "Forma de Recebimento"}
                </label>
                <select
                  value={baixaModal.forma}
                  onChange={(e) => {
                    const forma = e.target.value;
                    let suggestedDate = baixaModal.data;
                    if (forma === "CARTAO_CREDITO" && baixaModal.item?.dataVencimento) {
                      try {
                        suggestedDate = new Date(baixaModal.item.dataVencimento).toISOString().slice(0, 10);
                      } catch {}
                    }
                    setBaixaModal({
                      ...baixaModal,
                      forma,
                      data: suggestedDate,
                      cardId: baixaModal.cardId || (creditCards.length > 0 ? creditCards[0].id : ""),
                      totalParcelas: baixaModal.totalParcelas || 1,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                >
                  <option value="PIX">PIX</option>
                  <option value="BOLETO">Boleto Bancário</option>
                  <option value="DEBITO_CONTA">Débito em Conta (Sicredi)</option>
                  <option value="TED">TED / Transferência</option>
                  {baixaModal.tipo === "PAGAR" && (
                    <option value="CARTAO_CREDITO">💳 Cartão de Crédito</option>
                  )}
                </select>
              </div>

              {baixaModal.tipo === "PAGAR" && baixaModal.forma === "CARTAO_CREDITO" && (
                <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-border">
                  <div>
                    <label className="block font-semibold text-muted-foreground mb-1">Cartão de Crédito</label>
                    {creditCards.length > 0 ? (
                      <select
                        value={baixaModal.cardId || creditCards[0]?.id}
                        onChange={(e) => setBaixaModal({ ...baixaModal, cardId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                      >
                        {creditCards.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome} ({c.bandeira} •••• {c.ultimosDigitos})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/60 text-blue-700 text-xs">
                        Sicredi Mastercard Corporativo (Padrão)
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-muted-foreground mb-1">Número de Parcelas</label>
                    <select
                      value={baixaModal.totalParcelas}
                      onChange={(e) => setBaixaModal({ ...baixaModal, totalParcelas: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer font-medium"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24].map((n) => {
                        const valTotal = parseCurrencyInput(baixaModal.valor);
                        const valParcela = formatCurrencyInput(valTotal / n);
                        const valTotalFmt = formatCurrencyInput(valTotal);
                        return (
                          <option key={n} value={n}>
                            {n === 1
                              ? `1x de R$ ${valTotalFmt} (À vista)`
                              : `${n}x de R$ ${valParcela} (Total: R$ ${valTotalFmt})`}
                          </option>
                        );
                      })}
                    </select>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      As {baixaModal.totalParcelas} parcela(s) serão lançadas automaticamente na fatura do cartão correspondente.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBaixaModal({ ...baixaModal, open: false })}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBaixa}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm cursor-pointer"
                >
                  Confirmar Baixa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: NOVA CONTA BANCÁRIA */}
      {/* ========================================================================= */}
      {showNewAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-foreground">Cadastrar Conta Bancária</h3>
            <form onSubmit={handleCreateAccount} className="space-y-3">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Nome / Descrição da Conta</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Sicredi Principal APAA"
                  value={newAccountForm.descricao}
                  onChange={(e) => setNewAccountForm({ ...newAccountForm, descricao: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Instituição Bancária</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Sicredi, Itaú, BB"
                    value={newAccountForm.banco}
                    onChange={(e) => setNewAccountForm({ ...newAccountForm, banco: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Tipo de Conta</label>
                  <select
                    value={newAccountForm.tipo}
                    onChange={(e) => setNewAccountForm({ ...newAccountForm, tipo: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                  >
                    <option value="CORRENTE">Conta Corrente</option>
                    <option value="POUPANCA">Poupança</option>
                    <option value="INVESTIMENTO">Investimento</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Agência</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: 0101"
                    value={newAccountForm.agencia}
                    onChange={(e) => setNewAccountForm({ ...newAccountForm, agencia: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Número da Conta</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: 12345-6"
                    value={newAccountForm.conta}
                    onChange={(e) => setNewAccountForm({ ...newAccountForm, conta: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Saldo Inicial (R$)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={newAccountForm.saldoInicial}
                  onChange={(e) => setNewAccountForm({ ...newAccountForm, saldoInicial: maskCurrencyInput(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewAccountModal(false)}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0B3D91] text-white font-semibold shadow-sm hover:bg-[#082e6e] cursor-pointer"
                >
                  Salvar Conta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: NOVO CARTÃO DE CRÉDITO */}
      {/* ========================================================================= */}
      {showNewCardModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-foreground">Novo Cartão de Crédito Corporativo</h3>
            <form onSubmit={handleCreateCard} className="space-y-3">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Nome Identificador do Cartão</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Sicredi Mastercard Corporativo"
                  value={newCardForm.nome}
                  onChange={(e) => setNewCardForm({ ...newCardForm, nome: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Bandeira</label>
                  <select
                    value={newCardForm.bandeira}
                    onChange={(e) => setNewCardForm({ ...newCardForm, bandeira: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                  >
                    <option value="MASTERCARD">Mastercard</option>
                    <option value="VISA">Visa</option>
                    <option value="ELO">Elo</option>
                    <option value="AMEX">American Express</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Últimos 4 Dígitos</label>
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="Ex: 4321"
                    value={newCardForm.ultimosDigitos}
                    onChange={(e) => setNewCardForm({ ...newCardForm, ultimosDigitos: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-[#00A6FF] outline-none text-center"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Limite (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={newCardForm.limite}
                    onChange={(e) => setNewCardForm({ ...newCardForm, limite: maskCurrencyInput(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Dia Fechamento</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={newCardForm.diaFechamento}
                    onChange={(e) => setNewCardForm({ ...newCardForm, diaFechamento: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-[#00A6FF] outline-none text-center"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Dia Vencimento</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={newCardForm.diaVencimento}
                    onChange={(e) => setNewCardForm({ ...newCardForm, diaVencimento: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-[#00A6FF] outline-none text-center"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Conta para Débito da Fatura (Opcional)</label>
                <select
                  value={newCardForm.bankAccountId}
                  onChange={(e) => setNewCardForm({ ...newCardForm, bankAccountId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                >
                  <option value="">Selecione uma conta vinculada</option>
                  {bankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.banco} - {acc.descricao} (Ag: {acc.agencia} / Cc: {acc.conta})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewCardModal(false)}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0B3D91] text-white font-semibold shadow-sm hover:bg-[#082e6e] cursor-pointer"
                >
                  Salvar Cartão
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: LANÇAR COMPRA / NOTA NO CARTÃO (COMPOSIÇÃO DA FATURA) */}
      {/* ========================================================================= */}
      {showNewCardExpenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 text-xs animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0B3D91] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Lançar Compra / Nota no Cartão</h3>
                <p className="text-muted-foreground text-xs">
                  Esta despesa compõe automaticamente a fatura do cartão e alimenta o gráfico de custos para economia.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateCardExpense} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Cartão Utilizado</label>
                  <select
                    required
                    value={newCardExpenseForm.cardId || selectedCardId}
                    onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, cardId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                  >
                    {creditCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} (•••• {c.ultimosDigitos})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Categoria de Custo</label>
                  <select
                    value={newCardExpenseForm.categoryId}
                    onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, categoryId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                  >
                    <option value="">Selecione para mapear gastos</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Descrição da Compra / Serviço</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Licença Canva Pro, Material de Escritório, Hospedagem"
                  value={newCardExpenseForm.descricao}
                  onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, descricao: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Estabelecimento / Loja</label>
                  <input
                    type="text"
                    placeholder="Ex: Kalunga, Google, Amazon"
                    value={newCardExpenseForm.estabelecimento}
                    onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, estabelecimento: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Nº Nota Fiscal / Cupom</label>
                  <input
                    type="text"
                    placeholder="Ex: NF-e 12450"
                    value={newCardExpenseForm.numeroNf}
                    onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, numeroNf: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Valor Total (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="0,00"
                    value={newCardExpenseForm.valor}
                    onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, valor: maskCurrencyInput(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Data da Compra</label>
                  <input
                    type="date"
                    required
                    value={newCardExpenseForm.dataCompra}
                    onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, dataCompra: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Parcelas</label>
                  <select
                    value={newCardExpenseForm.totalParcelas}
                    onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, totalParcelas: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((p) => (
                      <option key={p} value={p}>
                        {p}x {p === 1 ? "(À vista)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Observações (Opcional)</label>
                <input
                  type="text"
                  placeholder="Detalhes ou justificativa do custo..."
                  value={newCardExpenseForm.observacoes}
                  onChange={(e) => setNewCardExpenseForm({ ...newCardExpenseForm, observacoes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewCardExpenseModal(false)}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-semibold shadow-sm cursor-pointer"
                >
                  Confirmar Lançamento na Fatura
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Edição de Conta a Pagar */}
      {editPayableModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-[#00A6FF]" />
                <span>Editar Lançamento de Conta a Pagar</span>
              </h3>
              <button
                onClick={() => setEditPayableModal({ ...editPayableModal, open: false })}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditPayable} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Descrição</label>
                <input
                  type="text"
                  required
                  value={editPayableModal.descricao}
                  onChange={(e) => setEditPayableModal({ ...editPayableModal, descricao: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Fornecedor / Beneficiário</label>
                <input
                  type="text"
                  required
                  value={editPayableModal.fornecedor}
                  onChange={(e) => setEditPayableModal({ ...editPayableModal, fornecedor: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Valor (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="0,00"
                    value={editPayableModal.valor}
                    onChange={(e) => setEditPayableModal({ ...editPayableModal, valor: maskCurrencyInput(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums text-red-600 focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Data de Vencimento</label>
                  <input
                    type="date"
                    required
                    value={editPayableModal.vencimento}
                    onChange={(e) => setEditPayableModal({ ...editPayableModal, vencimento: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-[#00A6FF] outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-muted-foreground">Categoria da Despesa</label>
                  <button
                    type="button"
                    onClick={async () => {
                      const nova = prompt("Nome da nova categoria de despesa (ex: Licenças de Aplicativos, Compras de Insumos, etc.):");
                      if (nova && nova.trim()) {
                        const catNome = await handleCreateCategory(nova.trim());
                        setEditPayableModal((prev) => ({ ...prev, categoria: catNome }));
                      }
                    }}
                    className="text-[11px] font-bold text-[#00A6FF] hover:underline cursor-pointer flex items-center gap-0.5"
                  >
                    + Nova Categoria
                  </button>
                </div>
                <select
                  value={editPayableModal.categoria}
                  onChange={async (e) => {
                    if (e.target.value === "NOVA") {
                      const nova = prompt("Nome da nova categoria de despesa:");
                      if (nova && nova.trim()) {
                        const catNome = await handleCreateCategory(nova.trim());
                        setEditPayableModal((prev) => ({ ...prev, categoria: catNome }));
                      }
                    } else {
                      setEditPayableModal({ ...editPayableModal, categoria: e.target.value });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                >
                  <option value="Despesas Gerais & Operacionais">Despesas Gerais & Operacionais</option>
                  {categories.map((c) => (
                    <option key={c.id || c.nome} value={c.nome}>
                      {c.nome}
                    </option>
                  ))}
                  <option value="NOVA">+ Cadastrar Nova Categoria...</option>
                </select>
              </div>

              {/* Edição de Baixas / Data de Liquidação */}
              {editPayableModal.baixas.length > 0 ? (
                <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2.5">
                  <span className="block font-bold text-emerald-900">
                    Baixas / Liquidações Registradas ({editPayableModal.baixas.length})
                  </span>
                  {editPayableModal.baixas.map((b, idx) => (
                    <div
                      key={b.id}
                      className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-lg bg-white border border-emerald-200/80"
                    >
                      <div>
                        <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                          Data da Liquidação
                        </label>
                        <input
                          type="date"
                          required
                          value={b.data}
                          onChange={(e) => {
                            const updated = [...editPayableModal.baixas];
                            updated[idx] = { ...updated[idx], data: e.target.value };
                            setEditPayableModal({ ...editPayableModal, baixas: updated });
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-border bg-background font-mono text-[11px] focus:ring-2 focus:ring-[#00A6FF] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                          Valor (R$)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          placeholder="0,00"
                          value={b.valor}
                          onChange={(e) => {
                            const updated = [...editPayableModal.baixas];
                            updated[idx] = { ...updated[idx], valor: maskCurrencyInput(e.target.value) };
                            setEditPayableModal({ ...editPayableModal, baixas: updated });
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-border bg-background font-sans font-bold tabular-nums text-[11px] focus:ring-2 focus:ring-[#00A6FF] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                          Forma de Pagamento
                        </label>
                        <select
                          value={b.formaPagamento}
                          onChange={(e) => {
                            const updated = [...editPayableModal.baixas];
                            updated[idx] = { ...updated[idx], formaPagamento: e.target.value };
                            setEditPayableModal({ ...editPayableModal, baixas: updated });
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-border bg-background text-[11px] focus:ring-2 focus:ring-[#00A6FF] outline-none cursor-pointer"
                        >
                          <option value="PIX">PIX</option>
                          <option value="BOLETO">Boleto Bancário</option>
                          <option value="DEBITO_CONTA">Débito em Conta</option>
                          <option value="TED">TED / Transferência</option>
                          <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                editPayableModal.item?.status === "PAGO" && (
                  <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
                    <label className="block font-semibold text-emerald-900 mb-1">
                      Data da Liquidação (Pagamento)
                    </label>
                    <input
                      type="date"
                      value={editPayableModal.dataPagamento}
                      onChange={(e) =>
                        setEditPayableModal({ ...editPayableModal, dataPagamento: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-border bg-white font-mono focus:ring-2 focus:ring-[#00A6FF] outline-none"
                    />
                  </div>
                )
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-muted-foreground">Documentos Anexados:</span>
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00A6FF] hover:bg-[#0091e0] text-[#06152d] font-bold text-xs cursor-pointer shadow-xs transition-colors">
                    {uploadingAnexo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                    <span>Incluir Anexo</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && editPayableModal.item) {
                          handleAddAttachment(file, editPayableModal.item.id, undefined);
                        }
                      }}
                    />
                  </label>
                </div>
                {editPayableModal.item?.anexos && editPayableModal.item.anexos.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {editPayableModal.item.anexos.map((att: any) => (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-medium"
                      >
                        <a
                          href={`/api/financeiro/anexos/${att.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#00A6FF]" />
                          <span>{att.nomeOriginal}</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </a>
                        <button
                          type="button"
                          title="Remover anexo"
                          onClick={() => handleDeleteAttachment(att.id, att.nomeOriginal, editPayableModal.item.id, undefined)}
                          className="ml-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">Nenhum anexo associado a este lançamento.</p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditPayableModal({ ...editPayableModal, open: false })}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editPayableModal.saving}
                  className="px-5 py-2 rounded-xl bg-[#00A6FF] hover:bg-[#0091e0] text-[#06152d] font-bold shadow-sm cursor-pointer flex items-center gap-1.5"
                >
                  {editPayableModal.saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Salvar Alterações"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Edição de Conta a Receber */}
      {editReceivableModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-emerald-600" />
                <span>Editar Lançamento de Conta a Receber</span>
              </h3>
              <button
                onClick={() => setEditReceivableModal({ ...editReceivableModal, open: false })}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditReceivable} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Descrição</label>
                <input
                  type="text"
                  required
                  value={editReceivableModal.descricao}
                  onChange={(e) => setEditReceivableModal({ ...editReceivableModal, descricao: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Cliente / Tomador</label>
                <input
                  type="text"
                  required
                  value={editReceivableModal.cliente}
                  onChange={(e) => setEditReceivableModal({ ...editReceivableModal, cliente: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Valor Líquido (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="0,00"
                    value={editReceivableModal.valor}
                    onChange={(e) => setEditReceivableModal({ ...editReceivableModal, valor: maskCurrencyInput(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums text-emerald-600 focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Data de Vencimento</label>
                  <input
                    type="date"
                    required
                    value={editReceivableModal.vencimento}
                    onChange={(e) => setEditReceivableModal({ ...editReceivableModal, vencimento: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Nº NF-e / NFS-e</label>
                  <input
                    type="text"
                    value={editReceivableModal.numeroNf}
                    onChange={(e) => setEditReceivableModal({ ...editReceivableModal, numeroNf: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-muted-foreground">Documentos Anexados:</span>
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer shadow-xs transition-colors">
                    {uploadingAnexo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                    <span>Incluir Anexo</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && editReceivableModal.item) {
                          handleAddAttachment(file, undefined, editReceivableModal.item.id);
                        }
                      }}
                    />
                  </label>
                </div>
                {editReceivableModal.item?.anexos && editReceivableModal.item.anexos.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {editReceivableModal.item.anexos.map((att: any) => (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium"
                      >
                        <a
                          href={`/api/financeiro/anexos/${att.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <FileText className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{att.nomeOriginal}</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </a>
                        <button
                          type="button"
                          title="Remover anexo"
                          onClick={() => handleDeleteAttachment(att.id, att.nomeOriginal, undefined, editReceivableModal.item.id)}
                          className="ml-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">Nenhum anexo associado a este lançamento.</p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditReceivableModal({ ...editReceivableModal, open: false })}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editReceivableModal.saving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm cursor-pointer flex items-center gap-1.5"
                >
                  {editReceivableModal.saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Salvar Alterações"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Ocorrência em Lançamento Fixo Mensal (Alterar Valor Futuro ou Encerrar) */}
      {occurrenceModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">
                Ocorrência — Lançamento Fixo Mensal
              </h3>
              <button
                onClick={() => setOccurrenceModal((prev) => ({ ...prev, open: false }))}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Lançamento: <strong className="text-foreground">{occurrenceModal.descricao}</strong>
              <br />
              Competência de referência:{" "}
              <strong>
                {String(occurrenceModal.mesReferencia).padStart(2, "0")}/{occurrenceModal.anoReferencia}
              </strong>
            </p>
            <form onSubmit={handleSaveOccurrence} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Tipo de Ocorrência</label>
                <select
                  value={occurrenceModal.tipoOcorrencia}
                  onChange={(e) =>
                    setOccurrenceModal({
                      ...occurrenceModal,
                      tipoOcorrencia: e.target.value as "ALTERAR_VALOR" | "ENCERRAR",
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none cursor-pointer font-semibold"
                >
                  <option value="ALTERAR_VALOR">💰 Alterar valor a partir deste mês (mantém meses anteriores baixados)</option>
                  <option value="ENCERRAR">🛑 Encerrar cobrança (não acontecerá mais a partir deste mês)</option>
                </select>
              </div>

              {occurrenceModal.tipoOcorrencia === "ALTERAR_VALOR" && (
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">
                    Novo Valor Mensal (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="0,00"
                    value={occurrenceModal.valorNovo}
                    onChange={(e) =>
                      setOccurrenceModal({ ...occurrenceModal, valorNovo: maskCurrencyInput(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Motivo / Observação (Opcional)</label>
                <input
                  type="text"
                  placeholder={
                    occurrenceModal.tipoOcorrencia === "ENCERRAR"
                      ? "Ex: Contrato cancelado / serviço encerrado"
                      : "Ex: Reajuste anual do contrato"
                  }
                  value={occurrenceModal.motivo}
                  onChange={(e) => setOccurrenceModal({ ...occurrenceModal, motivo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOccurrenceModal((prev) => ({ ...prev, open: false }))}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={occurrenceModal.saving}
                  className={`px-5 py-2 rounded-xl text-white font-bold cursor-pointer ${
                    occurrenceModal.tipoOcorrencia === "ENCERRAR"
                      ? "bg-red-600 hover:bg-red-700"
                      : "bg-[#0B3D91] hover:bg-[#082e6e]"
                  }`}
                >
                  {occurrenceModal.saving
                    ? "Aplicando..."
                    : occurrenceModal.tipoOcorrencia === "ENCERRAR"
                    ? "Confirmar Encerramento"
                    : "Aplicar Novo Valor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Conciliação Manual de Linha do Extrato */}
      {conciliateModal.open && conciliateModal.transaction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">
                Conciliar Movimentação do Extrato
              </h3>
              <button
                onClick={() => setConciliateModal({ open: false, transaction: null, selectedId: "", saving: false })}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-border text-xs space-y-1">
              <p className="font-bold text-foreground">{conciliateModal.transaction.descricao}</p>
              <p className="text-muted-foreground">
                Data: <strong>{new Date(conciliateModal.transaction.data).toLocaleDateString("pt-BR")}</strong> · Valor:{" "}
                <strong className={conciliateModal.transaction.valor < 0 ? "text-red-600" : "text-emerald-600"}>
                  R$ {Math.abs(conciliateModal.transaction.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </strong>
              </p>
            </div>
            <form onSubmit={handleSaveManualConciliation} className="space-y-3 text-xs">
              {(() => {
                const isCredit = conciliateModal.transaction.valor > 0;
                const targetVal = Math.abs(conciliateModal.transaction.valor || 0);
                const rawList = isCredit ? receivables : payables;

                const filteredList = rawList
                  .filter((item) => {
                    if (conciliateOnlySameValue && Math.abs((item.valorOriginal || 0) - targetVal) > 0.05) {
                      return false;
                    }
                    if (conciliateSearch.trim()) {
                      const q = conciliateSearch.trim().toLowerCase();
                      const nome = isCredit ? item.clienteNome : item.fornecedorNome;
                      const dtStr = item.dataVencimento
                        ? new Date(item.dataVencimento).toLocaleDateString("pt-BR")
                        : "";
                      const valStr = (item.valorOriginal || 0).toLocaleString("pt-BR", {
                        minimumFractionDigits: 2,
                      });
                      const hay = `${nome || ""} ${item.descricao || ""} ${dtStr} ${valStr} ${item.numeroDocumento || item.numeroNf || ""}`.toLowerCase();
                      if (!hay.includes(q)) return false;
                    }
                    return true;
                  })
                  .sort((a, b) => {
                    // Prioriza itens com valor igual ao da movimentação do extrato
                    const diffA = Math.abs((a.valorOriginal || 0) - targetVal);
                    const diffB = Math.abs((b.valorOriginal || 0) - targetVal);
                    if (diffA < 0.05 && diffB >= 0.05) return -1;
                    if (diffB < 0.05 && diffA >= 0.05) return 1;
                    return new Date(a.dataVencimento).getTime() - new Date(b.dataVencimento).getTime();
                  });

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-semibold text-muted-foreground">
                        {isCredit ? "Pesquisar Conta a Receber:" : "Pesquisar Conta a Pagar:"}
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0B3D91] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={conciliateOnlySameValue}
                          onChange={(e) => setConciliateOnlySameValue(e.target.checked)}
                          className="cursor-pointer"
                        />
                        <span>Mesmo valor (R$ {targetVal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})</span>
                      </label>
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Pesquisar por fornecedor, descrição, valor ou data (ex: 11/11/2026)..."
                        value={conciliateSearch}
                        onChange={(e) => setConciliateSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-border bg-background focus:ring-2 focus:ring-[#00A6FF] outline-none"
                      />
                    </div>

                    <div className="max-h-56 overflow-y-auto border border-border rounded-xl divide-y divide-border bg-background">
                      <button
                        type="button"
                        onClick={() => setConciliateModal({ ...conciliateModal, selectedId: "" })}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors cursor-pointer ${
                          conciliateModal.selectedId === ""
                            ? "bg-blue-50 text-[#0B3D91] font-bold"
                            : "hover:bg-slate-50 text-muted-foreground"
                        }`}
                      >
                        -- Sem vínculo (desvincular) --
                      </button>

                      {filteredList.length === 0 ? (
                        <div className="py-5 text-center text-muted-foreground text-xs">
                          Nenhum lançamento encontrado para esta pesquisa.
                        </div>
                      ) : (
                        filteredList.map((item) => {
                          const isSelected = conciliateModal.selectedId === item.id;
                          const isExactVal = Math.abs((item.valorOriginal || 0) - targetVal) < 0.05;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setConciliateModal({ ...conciliateModal, selectedId: item.id })}
                              className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-[#0B3D91] text-white"
                                  : isExactVal
                                  ? "bg-emerald-50/50 hover:bg-emerald-50 text-foreground"
                                  : "hover:bg-slate-50 text-foreground"
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="font-bold truncate">
                                  {isCredit ? item.clienteNome : item.fornecedorNome}
                                </p>
                                <p className={`text-[11px] truncate ${isSelected ? "text-white/85" : "text-muted-foreground"}`}>
                                  {item.descricao} · {new Date(item.dataVencimento).toLocaleDateString("pt-BR")}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-sans font-bold tabular-nums">
                                  R$ {(item.valorOriginal || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                                </p>
                                {isExactVal && (
                                  <span
                                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                                      isSelected ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-800"
                                    }`}
                                  >
                                    Valor exato
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })()}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConciliateModal({ open: false, transaction: null, selectedId: "", saving: false })}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={conciliateModal.saving}
                  className="px-5 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-bold cursor-pointer"
                >
                  {conciliateModal.saving ? "Salvando..." : "Salvar Conciliação"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar Fechamento / Vencimento do Cartão */}
      {editCardModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-sm p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">
                Configurar Fechamento — {editCardModal.card?.nome}
              </h3>
              <button
                onClick={() => setEditCardModal({ ...editCardModal, open: false })}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditCard} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Dia que Fecha a Fatura</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={editCardModal.diaFechamento}
                    onChange={(e) => setEditCardModal({ ...editCardModal, diaFechamento: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold text-center"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Dia de Vencimento</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    required
                    value={editCardModal.diaVencimento}
                    onChange={(e) => setEditCardModal({ ...editCardModal, diaVencimento: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold text-center"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Limite (R$)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={editCardModal.limite}
                  onChange={(e) => setEditCardModal({ ...editCardModal, limite: maskCurrencyInput(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Ao salvar, todas as parcelas baixadas neste cartão serão recalculadas automaticamente nas faturas correspondentes.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditCardModal({ ...editCardModal, open: false })}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editCardModal.saving}
                  className="px-5 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#082e6e] text-white font-bold cursor-pointer"
                >
                  {editCardModal.saving ? "Salvando..." : "Salvar e Recalcular"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Incluir Juros / Taxas Adicionais na Fatura */}
      {cardFeeModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-sm p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">
                Incluir Juros / Taxas na Fatura ({String(selectedMes).padStart(2, "0")}/{selectedAno})
              </h3>
              <button
                onClick={() => setCardFeeModal({ ...cardFeeModal, open: false })}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddCardFee} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Tipo de Encargo / Taxa</label>
                <select
                  value={cardFeeModal.tipoTaxa}
                  onChange={(e) => setCardFeeModal({ ...cardFeeModal, tipoTaxa: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none cursor-pointer"
                >
                  <option value="Juros / Encargos">Juros / Encargos Rotativos</option>
                  <option value="IOF">IOF (Imposto sobre Operações Financeiras)</option>
                  <option value="Anuidade">Anuidade do Cartão</option>
                  <option value="Multa por Atraso">Multa por Atraso</option>
                  <option value="Taxa Adicional">Outra Taxa Adicional</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Descrição / Detalhe (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ex: IOF compras internacionais"
                  value={cardFeeModal.descricao}
                  onChange={(e) => setCardFeeModal({ ...cardFeeModal, descricao: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Valor (R$)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="0,00"
                  value={cardFeeModal.valor}
                  onChange={(e) => setCardFeeModal({ ...cardFeeModal, valor: maskCurrencyInput(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background font-sans font-bold tabular-nums text-red-600 outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCardFeeModal({ ...cardFeeModal, open: false })}
                  className="px-4 py-2 rounded-xl border border-border text-muted-foreground font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={cardFeeModal.saving}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                >
                  {cardFeeModal.saving ? "Incluindo..." : "Incluir na Fatura"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

