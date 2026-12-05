import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { generateReconciliationExcelBuffer, ReconciliationRow } from "@/lib/services/reconciliation-excel";
import { generateMonthlyClosingZip, coletarArquivosFechamentoMensal } from "@/lib/services/monthly-closing-zip";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const mesParam = searchParams.get("mes");
  const anoParam = searchParams.get("ano");

  const now = new Date();
  const mes = mesParam ? parseInt(mesParam, 10) : now.getMonth() + 1;
  const ano = anoParam ? parseInt(anoParam, 10) : now.getFullYear();
  const competencia = `${ano}-${String(mes).padStart(2, "0")}`;

  try {
    // 1. Coleta extrato, transações e todos os anexos da competência
    const {
      statement,
      extratoFiles,
      nfsEmitidasFiles,
      boletosNfsPagarFiles,
      comprovantesFiles,
    } = await coletarArquivosFechamentoMensal(ano, mes);

    const saldoAnterior = statement ? statement.saldoInicial : 0;
    const itens: ReconciliationRow[] = [];

    if (statement && statement.transacoes.length > 0) {
      for (const t of statement.transacoes) {
        const nf = t.receivable?.numeroNf || t.payable?.numeroDocumento || t.numeroDocumento || "";
        itens.push({
          data: t.data,
          nf: nf || undefined,
          descricao: t.descricao,
          valor: t.valor,
          saldo: t.saldo || 0,
        });
      }
    }

    const excelBuffer = await generateReconciliationExcelBuffer({
      tituloPeriodo: `${String(mes).padStart(2, "0")}/${ano}`,
      saldoAnterior,
      itens,
    });

    // 2. Monta o pacote ZIP
    const zipBuffer = await generateMonthlyClosingZip({
      ano,
      mes,
      excelBuffer,
      extratoFiles,
      nfsEmitidasFiles,
      boletosNfsPagarFiles,
      comprovantesFiles,
    });

    const mesStr = String(mes).padStart(2, "0");
    const zipFileName = `Fechamento_APAA_${ano}_${mesStr}.zip`;

    return new Response(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipFileName}"`,
      },
    });
  } catch (error) {
    console.error("Erro ao gerar ZIP de fechamento:", error);
    return NextResponse.json(
      { error: "Erro ao gerar arquivo compactado de fechamento." },
      { status: 500 }
    );
  }
}
