import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { encontrarOuCriarFatura, recalcularTotalFatura } from "@/lib/services/card-invoice-service";

/**
 * POST /api/financeiro/cartoes/taxas
 * Inclui juros, IOF, anuidade, multa ou taxas adicionais diretamente na fatura de um mês/ano específico.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const body = await request.json();
    const { cardId, mes, ano, tipoTaxa, descricao, valor } = body;

    if (!cardId || !mes || !ano || !valor) {
      return NextResponse.json(
        { error: "Cartão, mês, ano e valor são obrigatórios." },
        { status: 400 }
      );
    }

    const card = await prisma.creditCard.findUnique({ where: { id: cardId } });
    if (!card) return NextResponse.json({ error: "Cartão não encontrado." }, { status: 404 });

    const mesNum = parseInt(String(mes), 10);
    const anoNum = parseInt(String(ano), 10);
    const valorNum = Number(valor);

    const invoice = await encontrarOuCriarFatura(
      card.id,
      mesNum,
      anoNum,
      card.diaFechamento,
      card.diaVencimento
    );

    const descFinal = descricao?.trim()
      ? `${tipoTaxa || "Encargos / Taxas"} — ${descricao.trim()}`
      : tipoTaxa || "Juros / Taxas Adicionais da Fatura";

    const expense = await prisma.cardExpense.create({
      data: {
        cardId: card.id,
        invoiceId: invoice.id,
        descricao: descFinal,
        estabelecimento: `${card.nome} (Encargos)`,
        valor: valorNum,
        parcelaAtual: 1,
        totalParcelas: 1,
        dataCompra: new Date(Date.UTC(anoNum, mesNum - 1, Math.min(28, card.diaFechamento || 5), 12, 0, 0)),
        observacoes: "Encargo / Juros / Taxa adicional lançada na fatura",
      },
    });

    const novoTotal = await recalcularTotalFatura(invoice.id);

    return NextResponse.json({
      success: true,
      item: expense,
      novoTotalFatura: novoTotal,
      message: `${descFinal} (R$ ${valorNum.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}) incluído na fatura ${String(mesNum).padStart(2, "0")}/${anoNum}.`,
    });
  } catch (error: any) {
    console.error("Erro ao incluir juros/taxas na fatura:", error);
    return NextResponse.json({ error: error.message || "Erro ao incluir taxa na fatura." }, { status: 500 });
  }
}
