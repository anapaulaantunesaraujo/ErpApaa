import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { generateReconciliationExcelBuffer, ReconciliationRow } from "@/lib/services/reconciliation-excel";
import { generateMonthlyClosingZip, coletarArquivosFechamentoMensal } from "@/lib/services/monthly-closing-zip";
import { addAuditLog } from "@/lib/services/audit-logger";
import nodemailer from "nodemailer";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  try {
    const body = await request.json();
    const { destinatario, assunto, mensagem, mes, ano } = body;

    if (!destinatario || !mes || !ano) {
      return NextResponse.json(
        { error: "Destinatário, mês e ano são obrigatórios." },
        { status: 400 }
      );
    }

    const mesNum = parseInt(String(mes), 10);
    const anoNum = parseInt(String(ano), 10);
    const competencia = `${anoNum}-${String(mesNum).padStart(2, "0")}`;

    // 1. Coleta extrato, transações e todos os anexos da competência (por dataVencimento e competencia)
    const {
      statement,
      extratoFiles,
      nfsEmitidasFiles,
      boletosNfsPagarFiles,
      comprovantesFiles,
    } = await coletarArquivosFechamentoMensal(anoNum, mesNum);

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
      tituloPeriodo: `${String(mesNum).padStart(2, "0")}/${anoNum}`,
      saldoAnterior,
      itens,
    });

    // 2. Empacota o arquivo ZIP
    const zipBuffer = await generateMonthlyClosingZip({
      ano: anoNum,
      mes: mesNum,
      excelBuffer,
      extratoFiles,
      nfsEmitidasFiles,
      boletosNfsPagarFiles,
      comprovantesFiles,
    });

    const mesStr = String(mesNum).padStart(2, "0");
    const zipFileName = `Fechamento_APAA_${anoNum}_${mesStr}.zip`;

    // 4. Configuração do transporte SMTP (converte automaticamente imap.gmail.com -> smtp.gmail.com:465)
    const settings = await prisma.companySettings.findFirst();
    let smtpHost = process.env.SMTP_HOST || settings?.emailHost || "smtp.gmail.com";
    let smtpPort = Number(process.env.SMTP_PORT || settings?.emailPort || 465);
    const smtpUser = process.env.SMTP_USER || process.env.GMAIL_USER || settings?.emailUser || "apaaerp@gmail.com";
    const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || settings?.emailPass;

    if (smtpHost.toLowerCase().includes("imap.gmail.com") || (smtpHost.toLowerCase().includes("gmail") && smtpPort === 993)) {
      smtpHost = "smtp.gmail.com";
      smtpPort = 465;
    }

    if (!smtpHost || !smtpUser) {
      return NextResponse.json({
        success: false,
        warning: true,
        message:
          "Arquivo ZIP gerado com sucesso! Para enviar diretamente pelo servidor SMTP, cadastre os dados de host/senha de e-mail nas configurações.",
        downloadUrl: `/api/financeiro/fechamento/zip?mes=${mesNum}&ano=${anoNum}`,
      });
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass || undefined,
      },
    });

    const remetenteNome = user.name || "APAA Treinamento";
    const remetenteEmail = user.email || smtpUser;

    await transporter.sendMail({
      from: `"${remetenteNome}" <${smtpUser}>`,
      replyTo: remetenteEmail,
      to: destinatario,
      subject: assunto || `Fechamento Contábil e Financeiro - APAA Treinamento (${mesStr}/${anoNum})`,
      text:
        mensagem ||
        `Olá,\n\nSegue em anexo o arquivo compactado (${zipFileName}) contendo a planilha de conciliação bancária do período ${mesStr}/${anoNum} e as respectivas pastas organizadas (Extrato, NFs emitidas, Boletos e NFs a pagar, e Comprovantes de pagamento).\n\nAtenciosamente,\n${remetenteNome}\nAPAA Treinamento`,
      attachments: [
        {
          filename: zipFileName,
          content: zipBuffer,
        },
      ],
    });

    await addAuditLog(
      "FECHAMENTO_EMAIL",
      "SUCCESS",
      `Envio de Fechamento por E-mail (${mesStr}/${anoNum})`,
      `E-mail de fechamento enviado com sucesso para ${destinatario} com o anexo ${zipFileName}. Pacote ZIP gerado com ${extratoFiles.length} arquivo(s) na pasta Extrato.`,
      {
        destinatario,
        remetente: remetenteEmail,
        zipFileName,
        extratoArquivos: extratoFiles.map((f) => f.name),
        nfsEmitidasCount: nfsEmitidasFiles.length,
        boletosCount: boletosNfsPagarFiles.length,
        comprovantesCount: comprovantesFiles.length,
      }
    );

    return NextResponse.json({
      success: true,
      message: `E-mail enviado com sucesso para ${destinatario} com o anexo ${zipFileName}.`,
    });
  } catch (error: any) {
    console.error("Erro ao enviar e-mail de fechamento:", error);
    await addAuditLog(
      "FECHAMENTO_EMAIL",
      "ERROR",
      `Falha no Envio de E-mail de Fechamento`,
      error?.message || "Erro SMTP ao enviar e-mail com o fechamento mensal.",
      error?.stack
    );
    return NextResponse.json(
      { error: `Erro ao enviar e-mail com o fechamento mensal: ${error?.message || "Falha SMTP"}` },
      { status: 500 }
    );
  }
}
