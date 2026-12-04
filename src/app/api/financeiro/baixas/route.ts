import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const competencia = searchParams.get("competencia"); // YYYY-MM (opcional)

  try {
    const where: any = {};
    if (competencia) {
      const [ano, mes] = competencia.split("-").map(Number);
      if (ano && mes) {
        const dataInicio = new Date(ano, mes - 1, 1);
        const dataFim = new Date(ano, mes, 0, 23, 59, 59, 999);
        where.data = { gte: dataInicio, lte: dataFim };
      }
    }

    const baixas = await prisma.paymentRecord.findMany({
      where,
      include: {
        payable: {
          select: {
            id: true,
            descricao: true,
            fornecedorNome: true,
            categoria: true,
            numeroDocumento: true,
            valorOriginal: true,
            status: true,
          },
        },
        receivable: {
          select: {
            id: true,
            descricao: true,
            clienteNome: true,
            numeroNf: true,
            valorOriginal: true,
            status: true,
          },
        },
      },
      orderBy: { data: "desc" },
    });

    return NextResponse.json({ items: baixas });
  } catch (error: any) {
    console.error("Erro ao listar baixas:", error);
    return NextResponse.json({ error: "Erro ao buscar baixas." }, { status: 500 });
  }
}
