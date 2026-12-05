import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { criarRegraRecorrente, ensureRecurringTables } from "@/lib/services/recurring-service";
import crypto from "crypto";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    await ensureRecurringTables();
    const rules = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM "recurring_rules" ORDER BY "createdAt" DESC`
    );
    return NextResponse.json({ items: rules });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Erro ao listar recorrentes." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const body = await request.json();
    const { tipo = "PAGAR", descricao, entidadeNome, entidadeCpfCnpj, categoria, valorAtual, dataVencimento } = body;

    if (!descricao || !entidadeNome || !valorAtual || !dataVencimento) {
      return NextResponse.json(
        { error: "Descrição, fornecedor/cliente, valor e data de vencimento são obrigatórios." },
        { status: 400 }
      );
    }

    const created = await criarRegraRecorrente({
      tipo: tipo === "RECEBER" ? "RECEBER" : "PAGAR",
      descricao,
      entidadeNome,
      entidadeCpfCnpj,
      categoria,
      valorAtual: Number(valorAtual),
      dataVencimento: new Date(dataVencimento),
    });

    return NextResponse.json({ success: true, item: created });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Erro ao criar recorrência." }, { status: 500 });
  }
}

/**
 * PATCH /api/financeiro/recorrentes
 * Lança uma ocorrência na recorrência a partir de um mês/ano:
 * - tipoOcorrencia: "ENCERRAR" -> encerra a cobrança a partir do mês informado (remove pendentes desse mês em diante, mantém pagos anteriores)
 * - tipoOcorrencia: "ALTERAR_VALOR" -> altera o valor para este mês e os seguintes (atualiza apenas pendentes desse mês em diante, mantém pagos anteriores)
 */
export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    await ensureRecurringTables();
    const body = await request.json();
    const { ruleId, tipoOcorrencia, mesReferencia, anoReferencia, valorNovo, motivo } = body;

    if (!ruleId || !tipoOcorrencia || !mesReferencia || !anoReferencia) {
      return NextResponse.json(
        { error: "Regra, tipo de ocorrência, mês e ano de referência são obrigatórios." },
        { status: 400 }
      );
    }

    const rules = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM "recurring_rules" WHERE "id" = $1 LIMIT 1`,
      ruleId
    );
    const rule = rules[0];
    if (!rule) {
      return NextResponse.json({ error: "Regra recorrente não encontrada." }, { status: 404 });
    }

    const mes = parseInt(String(mesReferencia), 10);
    const ano = parseInt(String(anoReferencia), 10);
    const dataCorte = new Date(Date.UTC(ano, mes - 1, 1, 0, 0, 0));
    const origemTag = `RECORRENTE:${rule.id}`;
    const occId = `occ_${crypto.randomBytes(8).toString("hex")}`;

    if (tipoOcorrencia === "ENCERRAR") {
      await prisma.$executeRawUnsafe(
        `UPDATE "recurring_rules"
         SET "ativo" = FALSE, "encerradoEmMes" = $1, "encerradoEmAno" = $2, "updatedAt" = NOW()
         WHERE "id" = $3`,
        mes,
        ano,
        rule.id
      );

      await prisma.$executeRawUnsafe(
        `INSERT INTO "recurring_occurrences" ("id", "ruleId", "tipo", "mesReferencia", "anoReferencia", "valorAnterior", "motivo", "createdAt")
         VALUES ($1, $2, 'ENCERRAR', $3, $4, $5, $6, NOW())`,
        occId,
        rule.id,
        mes,
        ano,
        Number(rule.valorAtual),
        motivo || "Cobrança encerrada pelo usuário"
      );

      // Remove apenas títulos PENDENTES gerados a partir do mês de encerramento (preserva todos os baixados anteriores)
      if (rule.tipo === "PAGAR") {
        await prisma.payable.deleteMany({
          where: {
            origem: origemTag,
            status: "PENDENTE",
            dataVencimento: { gte: dataCorte },
          },
        });
      } else {
        await prisma.receivable.deleteMany({
          where: {
            origem: origemTag,
            status: "PENDENTE",
            dataVencimento: { gte: dataCorte },
          },
        });
      }

      return NextResponse.json({
        success: true,
        message: `Cobrança fixa encerrada a partir de ${String(mes).padStart(2, "0")}/${ano}. Os meses anteriores baixados foram preservados.`,
      });
    }

    if (tipoOcorrencia === "ALTERAR_VALOR") {
      const novoVal = Number(valorNovo);
      if (!novoVal || novoVal <= 0) {
        return NextResponse.json({ error: "Informe um novo valor válido." }, { status: 400 });
      }

      await prisma.$executeRawUnsafe(
        `UPDATE "recurring_rules"
         SET "valorAtual" = $1, "updatedAt" = NOW()
         WHERE "id" = $2`,
        novoVal,
        rule.id
      );

      await prisma.$executeRawUnsafe(
        `INSERT INTO "recurring_occurrences" ("id", "ruleId", "tipo", "mesReferencia", "anoReferencia", "valorAnterior", "valorNovo", "motivo", "createdAt")
         VALUES ($1, $2, 'ALTERAR_VALOR', $3, $4, $5, $6, $7, NOW())`,
        occId,
        rule.id,
        mes,
        ano,
        Number(rule.valorAtual),
        novoVal,
        motivo || "Reajuste / alteração de valor"
      );

      // Atualiza apenas títulos PENDENTES a partir do mês de referência (preserva todos os meses anteriores já baixados)
      if (rule.tipo === "PAGAR") {
        await prisma.payable.updateMany({
          where: {
            origem: origemTag,
            status: "PENDENTE",
            dataVencimento: { gte: dataCorte },
          },
          data: { valorOriginal: novoVal },
        });
      } else {
        await prisma.receivable.updateMany({
          where: {
            origem: origemTag,
            status: "PENDENTE",
            dataVencimento: { gte: dataCorte },
          },
          data: { valorOriginal: novoVal },
        });
      }

      return NextResponse.json({
        success: true,
        message: `Valor atualizado para R$ ${novoVal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} a partir de ${String(mes).padStart(2, "0")}/${ano}. Meses anteriores baixados mantidos intactos.`,
      });
    }

    return NextResponse.json({ error: "Tipo de ocorrência inválido." }, { status: 400 });
  } catch (error: any) {
    console.error("Erro ao registrar ocorrência recorrente:", error);
    return NextResponse.json({ error: error.message || "Erro ao processar ocorrência." }, { status: 500 });
  }
}
