import { prisma } from "@/lib/prisma";

let tableEnsured = false;

export async function ensureClosedMonthsTable(): Promise<void> {
  if (tableEnsured) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS closed_months (
        competencia TEXT PRIMARY KEY,
        fechado BOOLEAN NOT NULL DEFAULT TRUE,
        fechadoPor TEXT,
        "fechadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "reabertoEm" TIMESTAMP(3)
      );
    `);
    tableEnsured = true;
  } catch (err: any) {
    console.warn("Aviso ao criar tabela closed_months:", err.message);
  }
}

export async function isMonthClosed(ano: number, mes: number): Promise<boolean> {
  try {
    await ensureClosedMonthsTable();
    const competencia = `${ano}-${String(mes).padStart(2, "0")}`;
    const result: any[] = await prisma.$queryRawUnsafe(
      `SELECT fechado FROM closed_months WHERE competencia = $1 LIMIT 1;`,
      competencia
    );
    return result.length > 0 ? Boolean(result[0].fechado) : false;
  } catch (err) {
    console.error("Erro ao verificar mês encerrado:", err);
    return false;
  }
}

export async function isDateInClosedMonth(date: Date | string): Promise<boolean> {
  try {
    const d = new Date(date);
    if (isNaN(d.getTime())) return false;
    return await isMonthClosed(d.getFullYear(), d.getMonth() + 1);
  } catch {
    return false;
  }
}

export async function setMonthClosedState(
  ano: number,
  mes: number,
  fechado: boolean,
  userEmail?: string
): Promise<boolean> {
  try {
    await ensureClosedMonthsTable();
    const competencia = `${ano}-${String(mes).padStart(2, "0")}`;
    const now = new Date().toISOString();

    if (fechado) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO closed_months (competencia, fechado, "fechadoPor", "fechadoEm")
         VALUES ($1, true, $2, $3::timestamp)
         ON CONFLICT (competencia) 
         DO UPDATE SET fechado = true, "fechadoPor" = EXCLUDED."fechadoPor", "fechadoEm" = EXCLUDED."fechadoEm";`,
        competencia,
        userEmail || "SISTEMA",
        now
      );
    } else {
      await prisma.$executeRawUnsafe(
        `INSERT INTO closed_months (competencia, fechado, "reabertoEm")
         VALUES ($1, false, $2::timestamp)
         ON CONFLICT (competencia) 
         DO UPDATE SET fechado = false, "reabertoEm" = EXCLUDED."reabertoEm";`,
        competencia,
        now
      );
    }
    return true;
  } catch (err) {
    console.error("Erro ao alterar estado de encerramento do mês:", err);
    throw err;
  }
}
