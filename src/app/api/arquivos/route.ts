import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { BUCKET, supabaseAdmin } from "@/lib/supabase";
import { sessaoAtual } from "@/lib/sessao";
import { avisosExtracao, extrairRelatorio, midiaValida } from "@/lib/extrair";

export const maxDuration = 60;

const TAMANHO_MAX = 4 * 1024 * 1024; // limite do corpo de requisição no Vercel é 4,5 MB
const MAX_ARQUIVOS = 80;
const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Recebe um relatório, guarda temporariamente e devolve os valores lidos pela IA. */
export async function POST(req: NextRequest) {
  const s = await sessaoAtual();
  if (!s) return Response.json({ ok: false, mensagem: "Sessão expirada. Entre novamente." }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File)) {
    return Response.json({ ok: false, mensagem: "Nenhum arquivo enviado." }, { status: 400 });
  }
  if (!midiaValida(arquivo.type)) {
    return Response.json({ ok: false, mensagem: "Envie PDF ou foto (JPG, PNG)." }, { status: 415 });
  }
  if (arquivo.size > TAMANHO_MAX) {
    return Response.json({ ok: false, mensagem: "Arquivo grande demais (máx. 4 MB)." }, { status: 413 });
  }

  const sb = supabaseAdmin();
  const { data: existentes } = await sb.storage.from(BUCKET).list(s.sid, { limit: 1000 });
  if ((existentes?.length ?? 0) >= MAX_ARQUIVOS) {
    return Response.json({ ok: false, mensagem: `Limite de ${MAX_ARQUIVOS} arquivos.` }, { status: 400 });
  }

  const bytes = Buffer.from(await arquivo.arrayBuffer());
  const id = `${randomUUID()}.${EXT[arquivo.type]}`;
  const { error } = await sb.storage
    .from(BUCKET)
    .upload(`${s.sid}/${id}`, bytes, { contentType: arquivo.type, upsert: false });
  if (error) return Response.json({ ok: false, mensagem: "Falha ao receber o arquivo." }, { status: 500 });

  try {
    const extracao = await extrairRelatorio(bytes.toString("base64"), arquivo.type);
    return Response.json({ ok: true, id, extracao, avisos: avisosExtracao(extracao) });
  } catch (e) {
    // O arquivo fica guardado: o usuário pode digitar os valores manualmente.
    const mensagem = e instanceof Error ? e.message : "Não foi possível ler o documento.";
    return Response.json({ ok: true, id, extracao: null, avisos: [mensagem] });
  }
}

/** Remove um arquivo enviado por engano. */
export async function DELETE(req: NextRequest) {
  const s = await sessaoAtual();
  if (!s) return Response.json({ ok: false }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/.test(id)) return Response.json({ ok: false }, { status: 400 });
  await supabaseAdmin().storage.from(BUCKET).remove([`${s.sid}/${id}`]);
  return Response.json({ ok: true });
}
