import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { gerarCodigo, hashCodigo, normalizarEmail } from "@/lib/sessao";
import { enviarEmail } from "@/lib/email";

const VALIDADE_MIN = 10;
const MAX_POR_EMAIL_15MIN = 3;
const MAX_POR_IP_HORA = 10;

// Resposta sempre igual, para não revelar quais emails estão na lista.
const RESPOSTA = {
  ok: true,
  mensagem: "Se este email estiver cadastrado, você receberá um código de acesso em instantes.",
};

export async function POST(req: NextRequest) {
  const corpo = await req.json().catch(() => ({}));
  const email = normalizarEmail(corpo.email);
  if (!email) return Response.json({ ok: false, mensagem: "Informe um email válido." }, { status: 400 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconhecido";
  const sb = supabaseAdmin();

  const umaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: porIp } = await sb
    .from("codigos_acesso")
    .select("id", { count: "exact", head: true })
    .eq("ip", ip)
    .gte("criado_em", umaHora);
  if ((porIp ?? 0) >= MAX_POR_IP_HORA) {
    return Response.json({ ok: false, mensagem: "Muitas tentativas. Tente novamente mais tarde." }, { status: 429 });
  }

  const { data: autorizado } = await sb
    .from("emails_autorizados")
    .select("email, nome")
    .eq("email", email)
    .eq("ativo", true)
    .maybeSingle();
  if (!autorizado) return Response.json(RESPOSTA);

  const quinzeMin = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count: porEmail } = await sb
    .from("codigos_acesso")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .gte("criado_em", quinzeMin);
  if ((porEmail ?? 0) >= MAX_POR_EMAIL_15MIN) return Response.json(RESPOSTA);

  const codigo = gerarCodigo();
  const { error } = await sb.from("codigos_acesso").insert({
    email,
    codigo_hash: hashCodigo(email, codigo),
    expira_em: new Date(Date.now() + VALIDADE_MIN * 60 * 1000).toISOString(),
    ip,
  });
  if (error) throw error;

  await enviarEmail({
    para: email,
    assunto: `Seu código de acesso: ${codigo}`,
    texto: `Seu código de acesso à calculadora de restituição de ISSQN é ${codigo}. Ele vale por ${VALIDADE_MIN} minutos e só pode ser usado uma vez. Se você não pediu este código, ignore este email.`,
    html: `<p>Seu código de acesso à calculadora de restituição de ISSQN:</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px">${codigo}</p>
<p>Ele vale por ${VALIDADE_MIN} minutos e só pode ser usado uma vez.</p>
<p style="color:#666">Se você não pediu este código, ignore este email.</p>`,
  });

  return Response.json(RESPOSTA);
}
