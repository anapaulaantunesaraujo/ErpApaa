import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { isDateInClosedMonth } from "@/lib/services/closed-months";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await params;
  try {
    const payable = await prisma.payable.findUnique({
      where: { id },
      include: {
        anexos: true,
        baixas: true,
      },
    });

    if (!payable) {
      return NextResponse.json({ error: "Conta a pagar não encontrada" }, { status: 404 });
    }

    return NextResponse.json({ item: payable });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await params;
  try {
    const existing = await prisma.payable.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Conta a pagar não encontrada" }, { status: 404 });

    if (await isDateInClosedMonth(existing.dataVencimento)) {
      return NextResponse.json(
        { error: "Este lançamento pertence a um mês que está encerrado para edições. Reabra o mês para modificar." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const updateData: any = {};

    if (body.valorOriginal !== undefined) updateData.valorOriginal = Number(body.valorOriginal);
    if (body.valorPago !== undefined) updateData.valorPago = Number(body.valorPago);
    if (body.fornecedorNome) updateData.fornecedorNome = body.fornecedorNome;
    if (body.descricao) updateData.descricao = body.descricao;
    if (body.status) updateData.status = body.status;
    if (body.dataVencimento) updateData.dataVencimento = new Date(body.dataVencimento);
    if (body.dataPagamento) updateData.dataPagamento = new Date(body.dataPagamento);
    if (body.numeroDocumento !== undefined) updateData.numeroDocumento = body.numeroDocumento;
    if (body.categoria !== undefined) updateData.categoria = body.categoria;

    // Atualiza baixas (PaymentRecord) caso tenham sido editadas no modal
    if (Array.isArray(body.baixas) && body.baixas.length > 0) {
      let totalPagoRecalc = 0;
      let latestDate: Date | null = null;

      for (const b of body.baixas) {
        if (!b.id) continue;
        const bDate = b.data ? new Date(b.data) : undefined;
        const bValor = b.valor !== undefined ? Number(b.valor) : undefined;

        await prisma.paymentRecord.update({
          where: { id: b.id },
          data: {
            ...(bDate ? { data: bDate } : {}),
            ...(bValor !== undefined ? { valor: bValor } : {}),
            ...(b.formaPagamento ? { formaPagamento: b.formaPagamento } : {}),
          },
        });

        if (bValor !== undefined) totalPagoRecalc += bValor;
        if (bDate && (!latestDate || bDate > latestDate)) {
          latestDate = bDate;
        }
      }

      if (latestDate) {
        updateData.dataPagamento = latestDate;
      }
      if (totalPagoRecalc > 0) {
        updateData.valorPago = totalPagoRecalc;
      }
    }

    const updated = await prisma.payable.update({
      where: { id },
      data: updateData,
      include: {
        anexos: {
          select: {
            id: true,
            nomeOriginal: true,
            categoria: true,
            mimeType: true,
          },
        },
        baixas: true,
      },
    });

    return NextResponse.json({ success: true, item: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await params;
  try {
    const existing = await prisma.payable.findUnique({ where: { id } });
    if (existing && (await isDateInClosedMonth(existing.dataVencimento))) {
      return NextResponse.json(
        { error: "Este lançamento pertence a um mês que está encerrado para exclusões. Reabra o mês para modificar." },
        { status: 403 }
      );
    }
    // 1. Desvincular transações bancárias conciliadas com este título
    await prisma.bankTransaction.updateMany({
      where: { payableId: id },
      data: { payableId: null, conciliado: false },
    });

    // 2. Desvincular fatura de cartão de crédito associada
    await prisma.cardInvoice.updateMany({
      where: { payableId: id },
      data: { payableId: null },
    });

    // 3. Remover registros de baixas/pagamentos
    await prisma.paymentRecord.deleteMany({
      where: { payableId: id },
    });

    // 4. Remover anexos/documentos vinculados
    await prisma.attachment.deleteMany({
      where: { payableId: id },
    });

    // 5. Excluir o lançamento de conta a pagar
    await prisma.payable.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Conta a pagar removida com sucesso." });
  } catch (error: any) {
    console.error(`[DELETE_PAYABLE] Erro ao excluir título ${id}:`, error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
