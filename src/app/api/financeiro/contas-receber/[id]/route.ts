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
    const receivable = await prisma.receivable.findUnique({
      where: { id },
      include: {
        anexos: true,
        baixas: true,
      },
    });

    if (!receivable) {
      return NextResponse.json({ error: "Conta a receber não encontrada" }, { status: 404 });
    }

    return NextResponse.json({ item: receivable });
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
    const existing = await prisma.receivable.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Conta a receber não encontrada" }, { status: 404 });

    if (await isDateInClosedMonth(existing.dataVencimento)) {
      return NextResponse.json(
        { error: "Este lançamento pertence a um mês que está encerrado para edições. Reabra o mês para modificar." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const updateData: any = {};

    if (body.valorOriginal !== undefined) updateData.valorOriginal = Number(body.valorOriginal);
    if (body.valorRecebido !== undefined) updateData.valorRecebido = Number(body.valorRecebido);
    if (body.clienteNome) updateData.clienteNome = body.clienteNome;
    if (body.clienteCpfCnpj !== undefined) updateData.clienteCpfCnpj = body.clienteCpfCnpj;
    if (body.descricao) updateData.descricao = body.descricao;
    if (body.status) updateData.status = body.status;
    if (body.dataVencimento) updateData.dataVencimento = new Date(body.dataVencimento);
    if (body.dataRecebimento) updateData.dataRecebimento = new Date(body.dataRecebimento);
    if (body.numeroNf !== undefined) updateData.numeroNf = body.numeroNf;

    if (Array.isArray(body.baixas) && body.baixas.length > 0) {
      let totalRecRecalc = 0;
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

        if (bValor !== undefined) totalRecRecalc += bValor;
        if (bDate && (!latestDate || bDate > latestDate)) {
          latestDate = bDate;
        }
      }

      if (latestDate) {
        updateData.dataRecebimento = latestDate;
      }
      if (totalRecRecalc > 0) {
        updateData.valorRecebido = totalRecRecalc;
      }
    }

    const updated = await prisma.receivable.update({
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
    const existing = await prisma.receivable.findUnique({ where: { id } });
    if (existing && (await isDateInClosedMonth(existing.dataVencimento))) {
      return NextResponse.json(
        { error: "Este lançamento pertence a um mês que está encerrado para exclusões. Reabra o mês para modificar." },
        { status: 403 }
      );
    }
    // 1. Desvincular transações bancárias conciliadas com este título
    await prisma.bankTransaction.updateMany({
      where: { receivableId: id },
      data: { receivableId: null, conciliado: false },
    });

    // 2. Remover registros de baixas/recebimentos
    await prisma.paymentRecord.deleteMany({
      where: { receivableId: id },
    });

    // 3. Remover anexos/documentos vinculados
    await prisma.attachment.deleteMany({
      where: { receivableId: id },
    });

    // 4. Excluir o lançamento de conta a receber
    await prisma.receivable.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: "Conta a receber removida com sucesso." });
  } catch (error: any) {
    console.error(`[DELETE_RECEIVABLE] Erro ao excluir título ${id}:`, error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
