import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isMonthClosed, setMonthClosedState } from "@/lib/services/closed-months";
import { addAuditLog } from "@/lib/services/audit-logger";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const ano = parseInt(searchParams.get("ano") || String(new Date().getFullYear()), 10);
    const mes = parseInt(searchParams.get("mes") || String(new Date().getMonth() + 1), 10);

    const fechado = await isMonthClosed(ano, mes);
    return NextResponse.json({ ano, mes, fechado });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Erro ao buscar status do mês." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const body = await request.json();
    const { ano, mes, fechado } = body;

    if (!ano || !mes || typeof fechado !== "boolean") {
      return NextResponse.json({ error: "Parâmetros ano, mes e fechado são obrigatórios." }, { status: 400 });
    }

    await setMonthClosedState(ano, mes, fechado, user.email);

    const compStr = `${ano}-${String(mes).padStart(2, "0")}`;
    await addAuditLog(
      "SISTEMA",
      "INFO",
      fechado ? `Mês Encerrado (${compStr})` : `Mês Reaberto (${compStr})`,
      `O usuário ${user.email} ${fechado ? "encerrou" : "reabriu"} a competência ${compStr}.`,
      { ano, mes, fechado, usuario: user.email }
    );

    return NextResponse.json({ success: true, ano, mes, fechado });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Erro ao atualizar encerramento do mês." }, { status: 500 });
  }
}
