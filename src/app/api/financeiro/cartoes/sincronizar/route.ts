import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sincronizarBaixasCartaoNasFaturas } from "@/lib/services/card-invoice-service";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const body = await request.json().catch(() => ({}));
    const res = await sincronizarBaixasCartaoNasFaturas(body.cardId || undefined);
    return NextResponse.json({
      success: true,
      sincronizadas: res.sincronizadas,
      message: `${res.sincronizadas} baixa(s) no cartão sincronizada(s) e recalculada(s) nas faturas correspondentes.`,
    });
  } catch (error: any) {
    console.error("Erro ao sincronizar faturas de cartão:", error);
    return NextResponse.json({ error: error.message || "Erro ao recalcular faturas." }, { status: 500 });
  }
}
