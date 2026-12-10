import type { NextRequest } from "next/server";
import { BUCKET, supabaseAdmin } from "@/lib/supabase";
import { env } from "@/lib/env";

const IDADE_MAX_MS = 2 * 60 * 60 * 1000;

/**
 * Rede de segurança chamada pelo Cron do Vercel (vercel.json): apaga qualquer
 * documento temporário com mais de 2 horas e códigos de acesso antigos.
 */
export async function GET(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const sb = supabaseAdmin();
  const limite = Date.now() - IDADE_MAX_MS;
  let apagados = 0;

  const { data: pastas } = await sb.storage.from(BUCKET).list("", { limit: 1000 });
  for (const pasta of pastas ?? []) {
    const { data: arquivos } = await sb.storage.from(BUCKET).list(pasta.name, { limit: 1000 });
    const velhos = (arquivos ?? [])
      .filter((f) => !f.created_at || new Date(f.created_at).getTime() < limite)
      .map((f) => `${pasta.name}/${f.name}`);
    if (velhos.length) {
      await sb.storage.from(BUCKET).remove(velhos);
      apagados += velhos.length;
    }
  }

  const umDia = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  await sb.from("codigos_acesso").delete().lt("criado_em", umDia);

  return Response.json({ ok: true, apagados });
}
