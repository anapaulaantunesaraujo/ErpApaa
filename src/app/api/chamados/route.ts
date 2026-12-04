import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import crypto from "crypto";

async function ensureSupportTicketsTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "support_tickets" (
      "id" TEXT PRIMARY KEY,
      "codigo" SERIAL,
      "titulo" TEXT NOT NULL,
      "descricao" TEXT NOT NULL,
      "origem" TEXT NOT NULL DEFAULT 'MANUAL',
      "status" TEXT NOT NULL DEFAULT 'ABERTO',
      "severidade" TEXT NOT NULL DEFAULT 'MEDIA',
      "url" TEXT,
      "stackTrace" TEXT,
      "logs" TEXT,
      "usuarioNome" TEXT,
      "resposta" TEXT,
      "respondidoEm" TIMESTAMP,
      "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    await ensureSupportTicketsTable();
    const items = await prisma.$queryRawUnsafe<any[]>(`
      SELECT * FROM "support_tickets"
      ORDER BY "createdAt" DESC
      LIMIT 200
    `);
    return NextResponse.json({ items });
  } catch (error: any) {
    console.error("Erro ao listar chamados:", error);
    return NextResponse.json({ error: "Erro ao listar chamados." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  try {
    await ensureSupportTicketsTable();
    const body = await request.json();
    const titulo = String(body.titulo || "Erro capturado automaticamente").slice(0, 200);
    const descricao = String(body.descricao || "Sem descrição detalhada");
    const origem = body.origem === "AUTOMATICO" ? "AUTOMATICO" : "MANUAL";
    const severidade = ["BAIXA", "MEDIA", "ALTA", "CRITICA"].includes(body.severidade)
      ? body.severidade
      : origem === "AUTOMATICO"
      ? "ALTA"
      : "MEDIA";
    const url = body.url ? String(body.url).slice(0, 500) : null;
    const stackTrace = body.stackTrace ? String(body.stackTrace).slice(0, 8000) : null;
    const logs = body.logs ? String(body.logs).slice(0, 8000) : null;
    const usuarioNome = user?.name || body.usuarioNome || "Sistema";
    const id = `tkt_${crypto.randomBytes(8).toString("hex")}`;

    await prisma.$executeRawUnsafe(
      `INSERT INTO "support_tickets"
        ("id", "titulo", "descricao", "origem", "status", "severidade", "url", "stackTrace", "logs", "usuarioNome", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'ABERTO', $5, $6, $7, $8, $9, NOW(), NOW())`,
      id,
      titulo,
      descricao,
      origem,
      severidade,
      url,
      stackTrace,
      logs,
      usuarioNome
    );

    const created = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM "support_tickets" WHERE "id" = $1 LIMIT 1`,
      id
    );

    return NextResponse.json({ success: true, item: created[0] });
  } catch (error: any) {
    console.error("Erro ao criar chamado:", error);
    return NextResponse.json({ error: error.message || "Erro ao criar chamado." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    await ensureSupportTicketsTable();
    const body = await request.json();
    const ids: string[] = Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [];
    const resposta = body.resposta !== undefined ? String(body.resposta) : null;
    const status = body.status || "RESPONDIDO";

    if (ids.length === 0) {
      return NextResponse.json({ error: "Selecione pelo menos um chamado." }, { status: 400 });
    }

    for (const id of ids) {
      await prisma.$executeRawUnsafe(
        `UPDATE "support_tickets"
         SET "resposta" = COALESCE($1, "resposta"),
             "status" = $2,
             "respondidoEm" = NOW(),
             "updatedAt" = NOW()
         WHERE "id" = $3`,
        resposta,
        status,
        id
      );
    }

    return NextResponse.json({
      success: true,
      atualizados: ids.length,
      message: `${ids.length} chamado(s) atualizado(s) com sucesso.`,
    });
  } catch (error: any) {
    console.error("Erro ao responder chamados:", error);
    return NextResponse.json({ error: error.message || "Erro ao atualizar chamados." }, { status: 500 });
  }
}
