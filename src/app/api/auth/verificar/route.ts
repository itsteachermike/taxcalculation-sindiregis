import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { criarToken, gravarSessao, hashCodigo, normalizarEmail } from "@/lib/sessao";

const MAX_TENTATIVAS = 5;
const ERRO = { ok: false, mensagem: "Código inválido ou expirado. Peça um novo código." };

export async function POST(req: Request) {
  const corpo = await req.json().catch(() => ({}));
  const email = normalizarEmail(corpo.email);
  const codigo = typeof corpo.codigo === "string" ? corpo.codigo.replace(/\D/g, "") : "";
  if (!email || codigo.length !== 6) return Response.json(ERRO, { status: 400 });

  const sb = supabaseAdmin();
  const { data: registro } = await sb
    .from("codigos_acesso")
    .select("id, codigo_hash, tentativas")
    .eq("email", email)
    .is("usado_em", null)
    .gt("expira_em", new Date().toISOString())
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!registro || registro.tentativas >= MAX_TENTATIVAS) return Response.json(ERRO, { status: 401 });

  const esperado = Buffer.from(registro.codigo_hash);
  const recebido = Buffer.from(hashCodigo(email, codigo));
  const confere = esperado.length === recebido.length && timingSafeEqual(esperado, recebido);

  if (!confere) {
    await sb.from("codigos_acesso").update({ tentativas: registro.tentativas + 1 }).eq("id", registro.id);
    return Response.json(ERRO, { status: 401 });
  }

  // Uso único: marca como usado antes de abrir a sessão.
  const { data: marcado } = await sb
    .from("codigos_acesso")
    .update({ usado_em: new Date().toISOString() })
    .eq("id", registro.id)
    .is("usado_em", null)
    .select("id");
  if (!marcado?.length) return Response.json(ERRO, { status: 401 });

  const { token } = criarToken(email);
  await gravarSessao(token);
  return Response.json({ ok: true });
}
