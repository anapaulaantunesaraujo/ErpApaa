import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const contas = await prisma.bankAccount.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        creditCards: true,
      },
    });

    // Busca o último extrato bancário importado para obter o saldo real atualizado e a data de corte
    const ultimoExtrato = await prisma.bankStatement.findFirst({
      orderBy: [{ ano: "desc" }, { mes: "desc" }, { createdAt: "desc" }],
      include: {
        transacoes: {
          orderBy: [{ data: "desc" }, { createdAt: "desc" }],
          take: 1,
        },
      },
    });

    const ultimaTrn = ultimoExtrato?.transacoes?.[0] || null;
    const dataUltimoExtrato: Date | null = ultimaTrn?.data || ultimoExtrato?.dataFim || null;
    const saldoUltimoExtrato: number | null =
      ultimaTrn?.saldo !== undefined && ultimaTrn?.saldo !== null
        ? ultimaTrn.saldo
        : ultimoExtrato?.saldoFinal ?? null;

    // Lançamentos feitos com data APÓS a última movimentação do último extrato lançado
    let entradasPosExtrato = 0;
    let saidasPosExtrato = 0;
    let qtdEntradasPos = 0;
    let qtdSaidasPos = 0;

    if (dataUltimoExtrato) {
      const [recebimentosPos, pagamentosPos] = await Promise.all([
        prisma.receivable.findMany({
          where: {
            OR: [
              { dataRecebimento: { gt: dataUltimoExtrato } },
              { dataRecebimento: null, dataVencimento: { gt: dataUltimoExtrato } },
            ],
          },
          select: { valorOriginal: true, valorRecebido: true, status: true },
        }),
        prisma.payable.findMany({
          where: {
            OR: [
              { dataPagamento: { gt: dataUltimoExtrato } },
              { dataPagamento: null, dataVencimento: { gt: dataUltimoExtrato } },
            ],
          },
          include: {
            baixas: { select: { formaPagamento: true } },
          },
        }),
      ]);

      for (const r of recebimentosPos) {
        entradasPosExtrato += r.status === "RECEBIDO" ? r.valorRecebido || r.valorOriginal : r.valorOriginal;
        qtdEntradasPos++;
      }

      for (const p of pagamentosPos) {
        // Compras baixadas no cartão de crédito não saem diretamente da conta corrente no ato (saem na fatura)
        const pagoNoCartao = p.baixas?.some((b) => b.formaPagamento === "CARTAO_CREDITO");
        if (pagoNoCartao) continue;
        saidasPosExtrato += p.status === "PAGO" ? p.valorPago || p.valorOriginal : p.valorOriginal;
        qtdSaidasPos++;
      }
    }

    // Calcula saldo real conforme extrato + saldo previsto para o próximo extrato
    const contasComSaldo = await Promise.all(
      contas.map(async (c, idx) => {
        const recebimentos = await prisma.receivable.aggregate({
          where: {
            bankAccountId: c.id,
            status: "RECEBIDO",
          },
          _sum: {
            valorRecebido: true,
          },
        });

        const pagamentos = await prisma.payable.aggregate({
          where: {
            bankAccountId: c.id,
            status: "PAGO",
          },
          _sum: {
            valorPago: true,
          },
        });

        const totalEntradas = recebimentos._sum.valorRecebido || 0;
        const totalSaidas = pagamentos._sum.valorPago || 0;

        // Vincula o extrato Sicredi à conta Sicredi (ou à primeira conta cadastrada)
        const isContaDoExtrato =
          ultimoExtrato &&
          (c.banco.toLowerCase().includes((ultimoExtrato.banco || "sicredi").toLowerCase()) || idx === 0);

        const saldoExtrato =
          isContaDoExtrato && saldoUltimoExtrato !== null
            ? saldoUltimoExtrato
            : c.saldoInicial + totalEntradas - totalSaidas;

        const entradasPrevistas = isContaDoExtrato ? Number(entradasPosExtrato.toFixed(2)) : totalEntradas;
        const saidasPrevistas = isContaDoExtrato ? Number(saidasPosExtrato.toFixed(2)) : totalSaidas;
        const saldoPrevisto = Number((saldoExtrato + entradasPrevistas - saidasPrevistas).toFixed(2));

        return {
          ...c,
          totalEntradas: entradasPrevistas,
          totalSaidas: saidasPrevistas,
          saldoCalculado: saldoExtrato,
          saldoExtrato,
          saldoPrevisto,
          dataUltimoExtrato: isContaDoExtrato ? dataUltimoExtrato : null,
          competenciaUltimoExtrato:
            isContaDoExtrato && ultimoExtrato
              ? `${String(ultimoExtrato.mes).padStart(2, "0")}/${ultimoExtrato.ano}`
              : null,
          qtdEntradasPos: isContaDoExtrato ? qtdEntradasPos : 0,
          qtdSaidasPos: isContaDoExtrato ? qtdSaidasPos : 0,
        };
      })
    );

    return NextResponse.json({ items: contasComSaldo });
  } catch (error: any) {
    console.error("Erro ao listar contas bancárias:", error);
    return NextResponse.json({ error: "Erro ao buscar contas bancárias." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const body = await request.json();
    const { banco, agencia, conta, descricao, tipo = "CORRENTE", saldoInicial = 0, cor = "#0B3D91" } = body;

    if (!banco || !agencia || !conta || !descricao) {
      return NextResponse.json(
        { error: "Banco, agência, conta e descrição são obrigatórios." },
        { status: 400 }
      );
    }

    const sInicial = parseFloat(String(saldoInicial)) || 0;

    const novaConta = await prisma.bankAccount.create({
      data: {
        banco,
        agencia,
        conta,
        descricao,
        tipo,
        saldoInicial: sInicial,
        saldoAtual: sInicial,
        cor,
        ativo: true,
      },
    });

    return NextResponse.json({ success: true, item: novaConta });
  } catch (error: any) {
    console.error("Erro ao cadastrar conta bancária:", error);
    return NextResponse.json({ error: "Erro ao cadastrar conta bancária." }, { status: 500 });
  }
}
