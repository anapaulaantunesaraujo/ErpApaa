import { prisma } from "@/lib/prisma";
import crypto from "crypto";

export async function ensureRecurringTables() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "recurring_rules" (
      "id" TEXT PRIMARY KEY,
      "tipo" TEXT NOT NULL DEFAULT 'PAGAR',
      "descricao" TEXT NOT NULL,
      "entidadeNome" TEXT NOT NULL,
      "entidadeCpfCnpj" TEXT,
      "categoria" TEXT NOT NULL DEFAULT 'Despesas Gerais & Operacionais',
      "valorAtual" DOUBLE PRECISION NOT NULL,
      "diaVencimento" INTEGER NOT NULL DEFAULT 10,
      "mesInicio" INTEGER NOT NULL,
      "anoInicio" INTEGER NOT NULL,
      "ativo" BOOLEAN NOT NULL DEFAULT TRUE,
      "encerradoEmMes" INTEGER,
      "encerradoEmAno" INTEGER,
      "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "recurring_occurrences" (
      "id" TEXT PRIMARY KEY,
      "ruleId" TEXT NOT NULL,
      "tipo" TEXT NOT NULL,
      "mesReferencia" INTEGER NOT NULL,
      "anoReferencia" INTEGER NOT NULL,
      "valorAnterior" DOUBLE PRECISION,
      "valorNovo" DOUBLE PRECISION,
      "motivo" TEXT,
      "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);
}

function compValue(ano: number, mes: number) {
  return ano * 100 + mes;
}

/**
 * Garante que todos os lançamentos fixos mensais (recorrentes) ativos
 * estejam gerados para a competência (ano, mes) solicitada.
 */
export async function garantirRecorrentesNoMes(
  tipo: "PAGAR" | "RECEBER",
  ano: number,
  mes: number
) {
  try {
    await ensureRecurringTables();
    const rules = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM "recurring_rules" WHERE "tipo" = $1`,
      tipo
    );
    if (!rules || rules.length === 0) return;

    const targetComp = compValue(ano, mes);
    const dataInicioMes = new Date(ano, mes - 1, 1);
    const dataFimMes = new Date(ano, mes, 0, 23, 59, 59, 999);

    for (const rule of rules) {
      const startComp = compValue(rule.anoInicio, rule.mesInicio);
      if (targetComp < startComp) continue;

      // Se a regra foi encerrada em algum mês/ano, não gera a partir daquela competência
      if (rule.encerradoEmAno && rule.encerradoEmMes) {
        const endComp = compValue(rule.encerradoEmAno, rule.encerradoEmMes);
        if (targetComp >= endComp) continue;
      } else if (!rule.ativo) {
        continue;
      }

      const origemTag = `RECORRENTE:${rule.id}`;
      const dia = Math.max(1, Math.min(28, Number(rule.diaVencimento) || 10));
      const dataVenc = new Date(Date.UTC(ano, mes - 1, dia, 12, 0, 0));

      if (tipo === "PAGAR") {
        const exists = await prisma.payable.findFirst({
          where: {
            origem: origemTag,
            dataVencimento: { gte: dataInicioMes, lte: dataFimMes },
          },
          select: { id: true },
        });
        if (!exists) {
          await prisma.payable.create({
            data: {
              descricao: rule.descricao,
              fornecedorNome: rule.entidadeNome,
              fornecedorCpfCnpj: rule.entidadeCpfCnpj || null,
              categoria: rule.categoria || "Despesas Gerais & Operacionais",
              valorOriginal: Number(rule.valorAtual),
              dataCompetencia: dataInicioMes,
              dataVencimento: dataVenc,
              status: "PENDENTE",
              origem: origemTag,
            },
          });
        }
      } else {
        const exists = await prisma.receivable.findFirst({
          where: {
            origem: origemTag,
            dataVencimento: { gte: dataInicioMes, lte: dataFimMes },
          },
          select: { id: true },
        });
        if (!exists) {
          await prisma.receivable.create({
            data: {
              descricao: rule.descricao,
              clienteNome: rule.entidadeNome,
              clienteCpfCnpj: rule.entidadeCpfCnpj || null,
              categoria: rule.categoria || "SERVICOS",
              valorOriginal: Number(rule.valorAtual),
              dataCompetencia: dataInicioMes,
              dataVencimento: dataVenc,
              status: "PENDENTE",
              origem: origemTag,
            },
          });
        }
      }
    }
  } catch (err) {
    console.warn("Aviso ao gerar lançamentos recorrentes:", err);
  }
}

export async function criarRegraRecorrente(params: {
  tipo: "PAGAR" | "RECEBER";
  descricao: string;
  entidadeNome: string;
  entidadeCpfCnpj?: string | null;
  categoria?: string;
  valorAtual: number;
  dataVencimento: Date;
}) {
  await ensureRecurringTables();
  const id = `rec_${crypto.randomBytes(8).toString("hex")}`;
  const mesInicio = params.dataVencimento.getUTCMonth() + 1;
  const anoInicio = params.dataVencimento.getUTCFullYear();
  const diaVencimento = params.dataVencimento.getUTCDate();

  await prisma.$executeRawUnsafe(
    `INSERT INTO "recurring_rules"
      ("id", "tipo", "descricao", "entidadeNome", "entidadeCpfCnpj", "categoria", "valorAtual", "diaVencimento", "mesInicio", "anoInicio", "ativo", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, NOW(), NOW())`,
    id,
    params.tipo,
    params.descricao,
    params.entidadeNome,
    params.entidadeCpfCnpj || null,
    params.categoria || "Despesas Gerais & Operacionais",
    params.valorAtual,
    diaVencimento,
    mesInicio,
    anoInicio
  );

  await garantirRecorrentesNoMes(params.tipo, anoInicio, mesInicio);
  return { id, mesInicio, anoInicio, diaVencimento };
}
