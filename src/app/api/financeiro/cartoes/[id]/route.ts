import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { sincronizarBaixasCartaoNasFaturas } from "@/lib/services/card-invoice-service";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await params;
  try {
    const body = await request.json();
    const updateData: any = {};

    if (body.nome !== undefined) updateData.nome = body.nome;
    if (body.bandeira !== undefined) updateData.bandeira = body.bandeira;
    if (body.ultimosDigitos !== undefined) updateData.ultimosDigitos = String(body.ultimosDigitos).slice(-4);
    if (body.limite !== undefined) updateData.limite = Number(body.limite) || 0;
    if (body.diaFechamento !== undefined) updateData.diaFechamento = Math.max(1, Math.min(31, parseInt(String(body.diaFechamento), 10) || 5));
    if (body.diaVencimento !== undefined) updateData.diaVencimento = Math.max(1, Math.min(31, parseInt(String(body.diaVencimento), 10) || 15));

    const updated = await prisma.creditCard.update({
      where: { id },
      data: updateData,
    });

    // Recalcula automaticamente as faturas com o novo dia de fechamento/vencimento
    if (body.diaFechamento !== undefined || body.diaVencimento !== undefined) {
      await sincronizarBaixasCartaoNasFaturas(id);
    }

    return NextResponse.json({ success: true, item: updated });
  } catch (error: any) {
    console.error("Erro ao atualizar cartão:", error);
    return NextResponse.json({ error: error.message || "Erro ao atualizar cartão." }, { status: 500 });
  }
}
