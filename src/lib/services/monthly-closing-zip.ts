import fs from "fs";
import AdmZip from "adm-zip";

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
