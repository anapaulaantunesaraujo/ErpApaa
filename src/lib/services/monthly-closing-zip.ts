import fs from "fs";
import path from "path";
import AdmZip from "adm-zip";
import { prisma } from "@/lib/prisma";

export interface ClosingFileEntry {
  name: string;
  buffer?: Buffer;
  path?: string;
}

export interface GenerateMonthlyClosingZipParams {
  ano: number;
  mes: number;
  excelBuffer: Buffer;
  extratoFiles: ClosingFileEntry[];
  nfsEmitidasFiles: ClosingFileEntry[];
  boletosNfsPagarFiles: ClosingFileEntry[];
  comprovantesFiles: ClosingFileEntry[];
}

/**
 * Empacota o fechamento mensal da APAA Treinamento com a hierarquia de pastas exigida:
 * - Raiz: Conciliacao_Bancaria_YYYY_MM.xlsx
 * - Extrato/ (.ofx, .txt, .pdf)
 * - NFs emitidas/
 * - Boletos e NFs a pagar/
 * - Comprovantes/
 */
export async function generateMonthlyClosingZip(
  params: GenerateMonthlyClosingZipParams
): Promise<Buffer> {
  const zip = new AdmZip();

  const mesStr = String(params.mes).padStart(2, "0");
  const excelName = `Conciliacao_Bancaria_${params.ano}_${mesStr}.xlsx`;

  // 1. Planilha de conciliação bancária na raiz
  zip.addFile(excelName, params.excelBuffer);

  // Função auxiliar para adicionar arquivo a partir de buffer ou caminho em disco
  const addFilesToFolder = (files: ClosingFileEntry[], folderName: string) => {
    // Garante que a pasta sempre exista dentro do ZIP mesmo se estiver vazia
    zip.addFile(`${folderName}/`, Buffer.alloc(0));

    const usedNames = new Set<string>();
    for (const file of files) {
      let cleanName = file.name.replace(/^.*[\\/]/, "");
      if (usedNames.has(cleanName)) {
        cleanName = `${Date.now()}_${cleanName}`;
      }
      usedNames.add(cleanName);

      const fullZipPath = `${folderName}/${cleanName}`;
      if (file.buffer) {
        zip.addFile(fullZipPath, file.buffer);
      } else if (file.path && fs.existsSync(file.path)) {
        try {
          const buf = fs.readFileSync(file.path);
          zip.addFile(fullZipPath, buf);
        } catch {}
      }
    }
  };

  addFilesToFolder(params.extratoFiles, "Extrato");
  addFilesToFolder(params.nfsEmitidasFiles, "NFs emitidas");
  addFilesToFolder(params.boletosNfsPagarFiles, "Boletos e NFs a pagar");
  addFilesToFolder(params.comprovantesFiles, "Comprovantes");

  return zip.toBuffer();
}

async function resolveAttachmentEntry(a: any): Promise<ClosingFileEntry> {
  let buffer: Buffer | undefined = a.conteudoBase64
    ? Buffer.from(a.conteudoBase64, "base64")
    : undefined;

  if (!buffer && a.nomeOriginal) {
    const baseName = path.basename(a.nomeOriginal);
    const sibling = await prisma.attachment.findFirst({
      where: {
        nomeOriginal: { endsWith: baseName },
        conteudoBase64: { not: null },
      },
      select: { conteudoBase64: true },
    });
    if (sibling?.conteudoBase64) {
      buffer = Buffer.from(sibling.conteudoBase64, "base64");
    }
  }

  return {
    name: a.nomeOriginal,
    path: a.caminho,
    buffer,
  };
}

/**
 * Coleta todos os arquivos do fechamento mensal buscando pelos títulos da competência
 * (dataVencimento no mês/ano) além da string `competencia`, garantindo que nenhum
 * comprovante, nota ou arquivo de extrato fique de fora.
 */
export async function coletarArquivosFechamentoMensal(ano: number, mes: number) {
  const competencia = `${ano}-${String(mes).padStart(2, "0")}`;
  const dataInicioMes = new Date(ano, mes - 1, 1);
  const dataFimMes = new Date(ano, mes, 0, 23, 59, 59, 999);

  const statement = await prisma.bankStatement.findFirst({
    where: { mes, ano },
    include: {
      anexos: true,
      transacoes: {
        include: { payable: true, receivable: true },
        orderBy: { data: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // 1. Extrato Bancário (todos os anexos vinculados ao extrato do mês)
  const extratoFiles: ClosingFileEntry[] = [];
  
  // A) Anexos diretamente ligados ao BankStatement
  if (statement?.anexos && statement.anexos.length > 0) {
    for (const a of statement.anexos) {
      extratoFiles.push(await resolveAttachmentEntry(a));
    }
  }

  // B) Anexos que possuem bankStatementId ou que são de extratos da competência
  const additionalExtratos = await prisma.attachment.findMany({
    where: {
      OR: [
        { bankStatementId: statement?.id || "N/A" },
        { competencia },
        { nomeOriginal: { contains: "OFX", mode: "insensitive" } },
        { nomeOriginal: { contains: "txt", mode: "insensitive" } },
        { nomeOriginal: { contains: "pdf", mode: "insensitive" } },
        { nomeOriginal: { contains: "extrato", mode: "insensitive" } },
        { nomeOriginal: { contains: "sicredi", mode: "insensitive" } },
      ],
      AND: [
        {
          OR: [
            { bankStatementId: { not: null } },
            { competencia },
            { nomeOriginal: { contains: "OFX", mode: "insensitive" } },
            { nomeOriginal: { contains: "extrato", mode: "insensitive" } },
            { nomeOriginal: { contains: "sicredi", mode: "insensitive" } },
          ],
        },
        {
          payableId: null,
          receivableId: null,
        },
      ],
    },
  });

  const seenExtratoIds = new Set(statement?.anexos?.map((a) => a.id) || []);
  for (const a of additionalExtratos) {
    if (!seenExtratoIds.has(a.id)) {
      seenExtratoIds.add(a.id);
      extratoFiles.push(await resolveAttachmentEntry(a));
    }
  }

  // 2. NFs Emitidas (Contas a Receber do mês)
  const receivablesAtts = await prisma.attachment.findMany({
    where: {
      receivableId: { not: null },
      OR: [
        { competencia },
        { receivable: { dataVencimento: { gte: dataInicioMes, lte: dataFimMes } } },
      ],
    },
  });
  const nfsEmitidasFiles: ClosingFileEntry[] = [];
  for (const a of receivablesAtts) {
    nfsEmitidasFiles.push(await resolveAttachmentEntry(a));
  }

  // 3. Boletos/NFs a Pagar e Comprovantes (Contas a Pagar do mês)
  const payablesAtts = await prisma.attachment.findMany({
    where: {
      OR: [
        { payable: { dataVencimento: { gte: dataInicioMes, lte: dataFimMes } } },
        { payableId: { not: null }, competencia },
        { categoria: "COMPROVANTE", competencia },
      ],
    },
  });

  const boletosNfsPagarFiles: ClosingFileEntry[] = [];
  const comprovantesFiles: ClosingFileEntry[] = [];
  const seenPayAtts = new Set<string>();

  for (const a of payablesAtts) {
    if (seenPayAtts.has(a.id)) continue;
    seenPayAtts.add(a.id);

    const entry = await resolveAttachmentEntry(a);
    if (a.categoria === "COMPROVANTE") {
      comprovantesFiles.push(entry);
    } else {
      boletosNfsPagarFiles.push(entry);
    }
  }

  return {
    statement,
    extratoFiles,
    nfsEmitidasFiles,
    boletosNfsPagarFiles,
    comprovantesFiles,
  };
}
