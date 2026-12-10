import { apagarArquivosDaSessao } from "@/lib/supabase";
import { apagarSessao, sessaoAtual } from "@/lib/sessao";

/** Encerra a sessão e apaga os documentos temporários dela. Também chamado via sendBeacon ao fechar a aba. */
export async function POST() {
  const s = await sessaoAtual();
  if (s) {
    try {
      await apagarArquivosDaSessao(s.sid);
    } catch {
      // A limpeza automática (cron) remove qualquer sobra em até 2 horas.
    }
  }
  await apagarSessao();
  return Response.json({ ok: true });
}
