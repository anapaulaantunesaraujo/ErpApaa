import { prisma } from "@/lib/prisma";

/**
 * Calcula o mês e ano da fatura (mês de pagamento) para uma compra no cartão de crédito,
 * considerando o dia de fechamento e o dia de vencimento do cartão.
 *
 * Exemplo 1 (Fecha dia 5, Vence dia 15):
 * - Compra dia 03/11 (<= 5): cai na fatura 11/2026 (vence 15/11)
 * - Compra dia 08/11 (> 5): cai na fatura 12/2026 (vence 15/12)
 *
 * Exemplo 2 (Fecha dia 25, Vence dia 5):
 * - Compra dia 10/11 (<= 25): fecha em 25/11 -> vence em 05/12 (fatura 12/2026)
 * - Compra dia 27/11 (> 25): fecha em 25/12 -> vence em 05/01 (fatura 01/2027)
 */
export function calcularMesAnoFatura(
  dataCompra: Date,
  diaFechamento: number,
  diaVencimento: number,
  parcelaIndexZeroBased: number = 0
): { mes: number; ano: number } {
  const dia = dataCompra.getUTCDate();
  let mes = dataCompra.getUTCMonth() + 1; // 1..12
  let ano = dataCompra.getUTCFullYear();

  const fechamento = Math.max(1, Math.min(31, diaFechamento || 5));
  const vencimento = Math.max(1, Math.min(31, diaVencimento || 15));

  // Se comprou no dia do fechamento ou depois, entra no ciclo do próximo fechamento (+1 mês)
  if (dia >= fechamento) {
    mes += 1;
  }

  // Se o vencimento é menor que o fechamento (ex.: fecha dia 25, vence dia 5),
  // o pagamento ocorre no mês seguinte ao fechamento (+1 mês)
  if (vencimento < fechamento) {
    mes += 1;
  }

  // Soma os meses das parcelas subsequentes
  mes += parcelaIndexZeroBased;

  while (mes > 12) {
    mes -= 12;
    ano += 1;
  }

  return { mes, ano };
}

export async function recalcularTotalFatura(invoiceId: string): Promise<number> {
  const agg = await prisma.cardExpense.aggregate({
    where: { invoiceId },
    _sum: { valor: true },
  });
  const total = Number((agg._sum.valor || 0).toFixed(2));
  const invoice = await prisma.cardInvoice.update({
    where: { id: invoiceId },
    data: { valorTotal: total },
    include: { card: true },
  });

  // Mantém uma linha correspondente de Conta a Pagar para a fatura no mês de vencimento
  if (total > 0) {
    const compLabel = `${String(invoice.mes).padStart(2, "0")}/${invoice.ano}`;
    const descFatura = `Fatura ${invoice.card.nome} (${compLabel})`;

    if (invoice.payableId) {
      await prisma.payable
        .update({
          where: { id: invoice.payableId },
          data: {
            descricao: descFatura,
            valorOriginal: total,
            dataVencimento: invoice.dataVencimento,
          },
        })
        .catch(() => {});
    } else {
      const existingPayable = await prisma.payable.findFirst({
        where: {
          categoria: "FATURA_CARTAO",
          dataVencimento: {
            gte: new Date(Date.UTC(invoice.ano, invoice.mes - 1, 1)),
            lte: new Date(Date.UTC(invoice.ano, invoice.mes, 0, 23, 59, 59)),
          },
        },
      });

      if (existingPayable) {
        await prisma.cardInvoice.update({
          where: { id: invoice.id },
          data: { payableId: existingPayable.id },
        });
      } else {
        const createdPayable = await prisma.payable.create({
          data: {
            descricao: descFatura,
            fornecedorNome: invoice.card.nome,
            categoria: "FATURA_CARTAO",
            valorOriginal: total,
            dataCompetencia: new Date(Date.UTC(invoice.ano, invoice.mes - 1, 1)),
            dataVencimento: invoice.dataVencimento,
            status: "PENDENTE",
            origem: "CARTAO_CREDITO",
          },
        });
        await prisma.cardInvoice.update({
          where: { id: invoice.id },
          data: { payableId: createdPayable.id },
        });
      }
    }
  }

  return total;
}

export async function encontrarOuCriarFatura(
  cardId: string,
  mes: number,
  ano: number,
  diaFechamento: number,
  diaVencimento: number
) {
  let invoice = await prisma.cardInvoice.findUnique({
    where: { cardId_mes_ano: { cardId, mes, ano } },
  });

  if (!invoice) {
    const dataVencimento = new Date(Date.UTC(ano, mes - 1, Math.min(28, diaVencimento || 15), 12, 0, 0));
    const dataFechamento = new Date(
      Date.UTC(
        vencimentoMenorQueFechamento(diaVencimento, diaFechamento) ? (mes === 1 ? ano - 1 : ano) : ano,
        vencimentoMenorQueFechamento(diaVencimento, diaFechamento) ? (mes === 1 ? 11 : mes - 2) : mes - 1,
        Math.min(28, diaFechamento || 5),
        12,
        0,
        0
      )
    );

    invoice = await prisma.cardInvoice.create({
      data: {
        cardId,
        mes,
        ano,
        dataFechamento,
        dataVencimento,
        valorTotal: 0,
        status: "ABERTA",
      },
    });
  }

  return invoice;
}

function vencimentoMenorQueFechamento(diaVencimento: number, diaFechamento: number) {
  return (diaVencimento || 15) < (diaFechamento || 5);
}

export async function gerarParcelasNaFaturaCartao(params: {
  card: { id: string; diaFechamento: number; diaVencimento: number };
  descricao: string;
  estabelecimento?: string | null;
  numeroNf?: string | null;
  valorTotal: number;
  totalParcelas: number;
  dataCompra: Date;
  observacoes?: string;
  payableId?: string;
  anexos?: Array<{ id: string }>;
}) {
  const {
    card,
    descricao,
    estabelecimento,
    numeroNf,
    valorTotal,
    totalParcelas,
    dataCompra,
    observacoes,
    anexos,
  } = params;

  const parcelas = Math.max(1, Math.min(24, totalParcelas || 1));
  const valorBaseParcela = Number((valorTotal / parcelas).toFixed(2));
  const touchedInvoices = new Set<string>();

  for (let p = 1; p <= parcelas; p++) {
    const { mes, ano } = calcularMesAnoFatura(dataCompra, card.diaFechamento, card.diaVencimento, p - 1);
    const invoice = await encontrarOuCriarFatura(card.id, mes, ano, card.diaFechamento, card.diaVencimento);

    const valorRealParcela =
      p === parcelas
        ? Number((valorTotal - valorBaseParcela * (parcelas - 1)).toFixed(2))
        : valorBaseParcela;

    const expense = await prisma.cardExpense.create({
      data: {
        cardId: card.id,
        invoiceId: invoice.id,
        descricao: parcelas > 1 ? `${descricao} (${p}/${parcelas})` : descricao,
        estabelecimento: estabelecimento || null,
        numeroNf: numeroNf || null,
        valor: valorRealParcela,
        parcelaAtual: p,
        totalParcelas: parcelas,
        dataCompra,
        observacoes: observacoes || null,
      },
    });

    touchedInvoices.add(invoice.id);

    if (p === 1 && anexos && anexos.length > 0) {
      for (const att of anexos) {
        await prisma.attachment.update({
          where: { id: att.id },
          data: { cardExpenseId: expense.id },
        });
      }
    }
  }

  for (const invId of touchedInvoices) {
    await recalcularTotalFatura(invId);
  }
}

/**
 * Sincroniza TODAS as baixas feitas com formaPagamento = CARTAO_CREDITO
 * para que cada parcela caia na fatura correta conforme o diaFechamento do cartão.
 */
export async function sincronizarBaixasCartaoNasFaturas(targetCardId?: string) {
  const cards = await prisma.creditCard.findMany({
    where: targetCardId ? { id: targetCardId } : undefined,
    orderBy: { createdAt: "asc" },
  });
  if (cards.length === 0) return { sincronizadas: 0 };

  const defaultCard = cards[0];

  const cardPayments = await prisma.paymentRecord.findMany({
    where: {
      formaPagamento: "CARTAO_CREDITO",
      payableId: { not: null },
    },
    include: {
      payable: {
        include: { anexos: { select: { id: true } } },
      },
    },
  });

  let sincronizadas = 0;
  const affectedInvoiceIds = new Set<string>();

  for (const pr of cardPayments) {
    if (!pr.payable) continue;

    // Tenta identificar o cartão pelo nome na observação ou usa o cartão padrão
    let card = defaultCard;
    if (pr.observacoes) {
      const matched = cards.find((c) => pr.observacoes!.toLowerCase().includes(c.nome.toLowerCase()));
      if (matched) card = matched;
    }
    if (targetCardId && card.id !== targetCardId) continue;

    // Extrai total de parcelas da observação (ex.: "em 4x")
    const parcMatch = pr.observacoes?.match(/em\s+(\d+)x/i);
    const totalParcelas = parcMatch ? Math.max(1, parseInt(parcMatch[1], 10)) : 1;

    // Remove despesas anteriores vinculadas a este payableId para recriar nas faturas certas
    const existingExps = await prisma.cardExpense.findMany({
      where: {
        observacoes: { contains: `Conta a Pagar #${pr.payable.id}` },
      },
      select: { id: true, invoiceId: true },
    });

    for (const ex of existingExps) {
      if (ex.invoiceId) affectedInvoiceIds.add(ex.invoiceId);
      await prisma.attachment.updateMany({
        where: { cardExpenseId: ex.id },
        data: { cardExpenseId: null },
      });
      await prisma.cardExpense.delete({ where: { id: ex.id } });
    }

    await gerarParcelasNaFaturaCartao({
      card,
      descricao: pr.payable.descricao,
      estabelecimento: pr.payable.fornecedorNome,
      numeroNf: pr.payable.numeroDocumento,
      valorTotal: pr.valor,
      totalParcelas,
      dataCompra: new Date(pr.data),
      observacoes: `Origem: Conta a Pagar #${pr.payable.id} (${pr.payable.descricao})`,
      payableId: pr.payable.id,
      anexos: pr.payable.anexos,
    });

    // Compras pagas no cartão de crédito ficam conciliadas com a fatura
    await prisma.payable.update({
      where: { id: pr.payable.id },
      data: {
        conciliado: true,
        dataConciliacao: new Date(pr.data),
      },
    });

    sincronizadas++;
  }

  for (const invId of affectedInvoiceIds) {
    await recalcularTotalFatura(invId);
  }

  return { sincronizadas };
}
