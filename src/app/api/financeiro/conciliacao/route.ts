import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

/**
 * POST /api/financeiro/conciliacao
 * - action: "auto" -> concilia automaticamente transações do extrato com Contas a Pagar/Receber (janela de 15 dias)
 * - action: "manual" -> vincula manualmente uma transação do extrato a um Payable ou Receivable (ou desvincula)
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const body = await request.json();
    const { action } = body;

    if (action === "manual") {
      const { transactionId, payableId, receivableId } = body;
      if (!transactionId) {
        return NextResponse.json({ error: "transactionId é obrigatório." }, { status: 400 });
      }

      const trn = await prisma.bankTransaction.findUnique({ where: { id: transactionId } });
      if (!trn) {
        return NextResponse.json({ error: "Movimentação do extrato não encontrada." }, { status: 404 });
      }

      // Desvincula registros anteriores se existirem
      if (trn.payableId && trn.payableId !== payableId) {
        await prisma.payable.update({
          where: { id: trn.payableId },
          data: { conciliado: false, dataConciliacao: null },
        }).catch(() => {});
      }
      if (trn.receivableId && trn.receivableId !== receivableId) {
        await prisma.receivable.update({
          where: { id: trn.receivableId },
          data: { conciliado: false, dataConciliacao: null },
        }).catch(() => {});
      }

      const isLinking = Boolean(payableId || receivableId);

      const updatedTrn = await prisma.bankTransaction.update({
        where: { id: transactionId },
        data: {
          payableId: payableId || null,
          receivableId: receivableId || null,
          conciliado: isLinking,
        },
        include: { payable: true, receivable: true },
      });

      if (payableId) {
        const pay = await prisma.payable.findUnique({ where: { id: payableId } });
        if (pay) {
          await prisma.payable.update({
            where: { id: payableId },
            data: {
              conciliado: true,
              dataConciliacao: trn.data,
              ...(pay.status === "PENDENTE"
                ? {
                    status: "PAGO",
                    valorPago: Math.abs(trn.valor),
                    dataPagamento: trn.data,
                  }
                : {}),
            },
          });
        }
      }

      if (receivableId) {
        const rec = await prisma.receivable.findUnique({ where: { id: receivableId } });
        if (rec) {
          await prisma.receivable.update({
            where: { id: receivableId },
            data: {
              conciliado: true,
              dataConciliacao: trn.data,
              ...(rec.status === "PENDENTE"
                ? {
                    status: "RECEBIDO",
                    valorRecebido: Math.abs(trn.valor),
                    dataRecebimento: trn.data,
                  }
                : {}),
            },
          });
        }
      }

      return NextResponse.json({
        success: true,
        transaction: updatedTrn,
        message: isLinking
          ? "Movimentação conciliada com sucesso!"
          : "Conciliação removida com sucesso.",
      });
    }

    // Conciliação Automática (janela ampliada de 15 dias + match por valor exato)
    const mes = body.mes ? parseInt(String(body.mes), 10) : undefined;
    const ano = body.ano ? parseInt(String(body.ano), 10) : undefined;

    const statement = await prisma.bankStatement.findFirst({
      where: mes && ano ? { mes, ano } : undefined,
      include: { transacoes: true },
      orderBy: [{ ano: "desc" }, { mes: "desc" }, { createdAt: "desc" }],
    });

    if (!statement) {
      return NextResponse.json({ success: true, conciliadas: 0, message: "Nenhum extrato encontrado." });
    }

    let conciliadas = 0;
    const margemDias = 15;

    for (const trn of statement.transacoes) {
      if (trn.conciliado && (trn.payableId || trn.receivableId)) continue;

      const dataTrn = new Date(trn.data);
      const dataMin = new Date(dataTrn.getTime() - margemDias * 86400000);
      const dataMax = new Date(dataTrn.getTime() + margemDias * 86400000);
      const valorAbs = Math.abs(trn.valor);

      if (trn.valor > 0) {
        // Crédito -> busca Conta a Receber compatível
        const matchRec = await prisma.receivable.findFirst({
          where: {
            valorOriginal: { gte: valorAbs - 0.05, lte: valorAbs + 0.05 },
            dataVencimento: { gte: dataMin, lte: dataMax },
            conciliado: false,
          },
        });

        if (matchRec) {
          await prisma.bankTransaction.update({
            where: { id: trn.id },
            data: { receivableId: matchRec.id, conciliado: true },
          });
          await prisma.receivable.update({
            where: { id: matchRec.id },
            data: {
              conciliado: true,
              dataConciliacao: dataTrn,
              ...(matchRec.status === "PENDENTE"
                ? { status: "RECEBIDO", valorRecebido: valorAbs, dataRecebimento: dataTrn }
                : {}),
            },
          });
          conciliadas++;
        }
      } else {
        // Débito -> busca Conta a Pagar compatível
        const matchPay = await prisma.payable.findFirst({
          where: {
            valorOriginal: { gte: valorAbs - 0.05, lte: valorAbs + 0.05 },
            dataVencimento: { gte: dataMin, lte: dataMax },
            conciliado: false,
          },
        });

        if (matchPay) {
          await prisma.bankTransaction.update({
            where: { id: trn.id },
            data: { payableId: matchPay.id, conciliado: true },
          });
          await prisma.payable.update({
            where: { id: matchPay.id },
            data: {
              conciliado: true,
              dataConciliacao: dataTrn,
              ...(matchPay.status === "PENDENTE"
                ? { status: "PAGO", valorPago: valorAbs, dataPagamento: dataTrn }
                : {}),
            },
          });
          conciliadas++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      conciliadas,
      message:
        conciliadas > 0
          ? `${conciliadas} movimentação(ões) conciliada(s) automaticamente!`
          : "Todas as movimentações compatíveis já estavam conciliadas.",
    });
  } catch (error: any) {
    console.error("Erro na conciliação:", error);
    return NextResponse.json({ error: error.message || "Erro ao conciliar extrato." }, { status: 500 });
  }
}
