import { z } from "zod";
import { BUCKET, apagarArquivosDaSessao, supabaseAdmin } from "@/lib/supabase";
import { sessaoAtual } from "@/lib/sessao";
import { buscarCrva } from "@/lib/crvas";
import { buscarIndice, INDICES } from "@/lib/indices";
import { calcularRestituicao, mesAtual, type ResultadoCalculo } from "@/lib/calculo";
import { enviarEmail, escaparHtml, type Anexo } from "@/lib/email";
import { env } from "@/lib/env";

export const maxDuration = 60;

const Entrada = z.object({
  titular: z.string().trim().min(3).max(200),
  emailContato: z.string().trim().email().max(254),
  telefone: z.string().trim().min(8).max(30),
  crvaCodigo: z.string().trim().regex(/^CRVA\d{4}$/),
  aliquota: z.number().min(0.02).max(0.05),
  indice: z.enum(["selic", "ipca-e", "ipca"]),
  lancamentos: z
    .array(
      z.object({
        arquivoId: z.string().nullable(),
        competencia: z.string().regex(/^\d{4}-\d{2}$/),
        baseLiquida: z.number().min(0).max(100_000_000),
      }),
    )
    .min(1)
    .max(80),
  consentimento: z.literal(true),
});

const LIMITE_EMAIL_BYTES = 30 * 1024 * 1024; // margem abaixo do limite de 40 MB do Resend

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export async function POST(req: Request) {
  const s = await sessaoAtual();
  if (!s) return Response.json({ ok: false, mensagem: "Sessão expirada. Entre novamente." }, { status: 401 });

  const parse = Entrada.safeParse(await req.json().catch(() => null));
  if (!parse.success) {
    return Response.json({ ok: false, mensagem: "Dados incompletos. Confira o formulário." }, { status: 400 });
  }
  const d = parse.data;
  const crva = buscarCrva(d.crvaCodigo);
  if (!crva) return Response.json({ ok: false, mensagem: "CRVA não encontrado." }, { status: 400 });

  // O cálculo é refeito no servidor: não confiamos nos totais vindos do navegador.
  const dataBase = mesAtual();
  let resultado: ResultadoCalculo;
  try {
    const indice = await buscarIndice(d.indice, "2020-01");
    resultado = calcularRestituicao(d.lancamentos, { aliquota: d.aliquota, dataBase, indice });
  } catch {
    return Response.json({ ok: false, mensagem: "Não foi possível calcular agora. Tente de novo." }, { status: 502 });
  }

  const sb = supabaseAdmin();
  try {
    // 1) Baixa os documentos temporários da sessão
    const { data: lista } = await sb.storage.from(BUCKET).list(s.sid, { limit: 1000 });
    const anexos: Anexo[] = [];
    for (const f of lista ?? []) {
      const { data } = await sb.storage.from(BUCKET).download(`${s.sid}/${f.name}`);
      if (!data) continue;
      const lanc = d.lancamentos.find((l) => l.arquivoId === f.name);
      const nome = `${crva.codigo}_${lanc?.competencia ?? "sem-competencia"}_${f.name.slice(0, 8)}.${f.name.split(".").pop()}`;
      anexos.push({ filename: nome, content: Buffer.from(await data.arrayBuffer()).toString("base64") });
    }

    // 2) Envia para a advogada, em partes se os anexos forem grandes
    const lotes: Anexo[][] = [[]];
    let tamanho = 0;
    for (const a of anexos) {
      const bytes = (a.content.length * 3) / 4;
      if (tamanho + bytes > LIMITE_EMAIL_BYTES && lotes[lotes.length - 1].length) {
        lotes.push([]);
        tamanho = 0;
      }
      lotes[lotes.length - 1].push(a);
      tamanho += bytes;
    }
    const nomeIndice = INDICES.find((i) => i.id === d.indice)!.nome;
    const html = resumoHtml(d, crva.nome, crva.municipio, nomeIndice, dataBase, resultado, anexos.length);
    for (let i = 0; i < lotes.length; i++) {
      const parte = lotes.length > 1 ? ` (parte ${i + 1} de ${lotes.length})` : "";
      await enviarEmail({
        para: env.emailDestino,
        responderPara: d.emailContato,
        assunto: `Restituição ISSQN – ${crva.codigo} ${crva.municipio} – ${d.titular}${parte}`,
        html: i === 0 ? html : `<p>Continuação dos documentos de ${escaparHtml(d.titular)} (${crva.codigo}).</p>`,
        anexos: lotes[i],
      });
    }

    // 3) Guarda só o cadastro e a estimativa
    const { error } = await sb.from("envios").insert({
      email_login: s.email,
      titular: d.titular,
      email_contato: d.emailContato,
      telefone: d.telefone,
      crva_codigo: crva.codigo,
      crva_nome: crva.nome,
      municipio: crva.municipio,
      aliquota: d.aliquota,
      indice: d.indice,
      data_base: dataBase,
      meses_informados: resultado.mesesInformados,
      meses_estimados: resultado.mesesEstimados,
      total_original: resultado.totalOriginal,
      total_corrigido: resultado.totalCorrigido,
      qtd_documentos: anexos.length,
      consentimento_em: new Date().toISOString(),
    });
    if (error) throw error;
  } catch {
    return Response.json(
      { ok: false, mensagem: "Não foi possível enviar agora. Seus dados não foram perdidos; tente de novo." },
      { status: 500 },
    );
  }

  // 4) Apaga os documentos imediatamente após o envio
  try {
    await apagarArquivosDaSessao(s.sid);
  } catch {
    // a limpeza automática remove em até 2 horas
  }

  return Response.json({ ok: true, dataBase, resultado });
}

function resumoHtml(
  d: z.infer<typeof Entrada>,
  crvaNome: string,
  municipio: string,
  indice: string,
  dataBase: string,
  r: ResultadoCalculo,
  qtdDocs: number,
): string {
  const e = escaparHtml;
  const linhas = d.lancamentos
    .slice()
    .sort((a, b) => a.competencia.localeCompare(b.competencia))
    .map((l) => `<tr><td>${e(l.competencia)}</td><td style="text-align:right">${brl(l.baseLiquida)}</td></tr>`)
    .join("");
  return `<h2>Nova estimativa de restituição de ISSQN</h2>
<table cellpadding="4">
<tr><td><b>Titular</b></td><td>${e(d.titular)}</td></tr>
<tr><td><b>Email</b></td><td>${e(d.emailContato)}</td></tr>
<tr><td><b>Telefone</b></td><td>${e(d.telefone)}</td></tr>
<tr><td><b>CRVA</b></td><td>${e(d.crvaCodigo)} – ${e(crvaNome)} – ${e(municipio)}</td></tr>
<tr><td><b>Alíquota</b></td><td>${(d.aliquota * 100).toFixed(2).replace(".", ",")}%</td></tr>
<tr><td><b>Índice</b></td><td>${e(indice)} (data-base ${e(dataBase)})</td></tr>
<tr><td><b>Meses informados / estimados</b></td><td>${r.mesesInformados} / ${r.mesesEstimados}</td></tr>
<tr><td><b>ISS sem correção</b></td><td>${brl(r.totalOriginal)}</td></tr>
<tr><td><b>Valor estimado corrigido</b></td><td><b>${brl(r.totalCorrigido)}</b></td></tr>
</table>
<h3>Bases líquidas informadas (conferidas pelo CRVA)</h3>
<table cellpadding="4" border="1" style="border-collapse:collapse"><tr><th>Competência</th><th>Remuneração líquida</th></tr>${linhas}</table>
<p>${qtdDocs} documento(s) em anexo. Os arquivos foram apagados do sistema após este envio.</p>`;
}
