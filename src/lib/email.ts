import "server-only";
import { env } from "./env";

export interface Anexo {
  filename: string;
  /** conteúdo em base64 */
  content: string;
}

/** Envia um email pela API do Resend (https://resend.com/docs/api-reference/emails/send-email). */
export async function enviarEmail(opts: {
  para: string | string[];
  assunto: string;
  html: string;
  texto?: string;
  anexos?: Anexo[];
  responderPara?: string;
}): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.emailRemetente,
      to: Array.isArray(opts.para) ? opts.para : [opts.para],
      subject: opts.assunto,
      html: opts.html,
      text: opts.texto,
      reply_to: opts.responderPara,
      attachments: opts.anexos,
    }),
  });
  if (!res.ok) {
    // Não registra o corpo do email nem anexos; só o status.
    throw new Error(`Falha ao enviar email (Resend ${res.status})`);
  }
}

export function escaparHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
