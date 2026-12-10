import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

/** Dados lidos de um relatório "Totais de Remuneração" do DETRAN-RS. */
export const ExtracaoSchema = z.object({
  eh_relatorio_detran: z
    .boolean()
    .describe("true se o documento é o relatório 'Totais de Remuneração' do DETRAN-RS"),
  legivel: z.boolean().describe("false se os valores não puderem ser lidos com segurança"),
  competencia: z
    .string()
    .nullable()
    .describe("Mês de competência no formato AAAA-MM (ex.: 10/2026 vira 2026-10)"),
  periodo_inicio: z.string().nullable().describe("Primeiro mês do campo 'Período', AAAA-MM"),
  periodo_fim: z.string().nullable().describe("Último mês do campo 'Período', AAAA-MM"),
  codigo_crva: z.string().nullable().describe("Código do credenciado, ex.: CRVA0005"),
  credenciado: z.string().nullable().describe("Nome do credenciado como aparece no relatório"),
  municipio: z.string().nullable().describe("Município que aparece no rodapé, em maiúsculas"),
  remuneracao_bruta: z.number().nullable().describe("(+) Remuneração Bruta, em reais"),
  deducoes_remuneracao_bruta: z
    .number()
    .nullable()
    .describe("(-) Deduções da Remuneração Bruta, em reais (valor positivo)"),
  remuneracao_liquida: z
    .number()
    .nullable()
    .describe("(=) Remuneração Líquida (Base de Cálculo Tributável da Nota Fiscal), em reais"),
  observacao: z.string().describe("Problemas encontrados, em português; vazio se nenhum"),
});
export type Extracao = z.infer<typeof ExtracaoSchema>;

const INSTRUCOES = `Você lê relatórios "TOTAIS DE REMUNERAÇÃO" do DETRAN-RS enviados por CRVAs (podem ser PDF ou foto de celular).
Extraia exatamente os valores impressos, sem calcular nem estimar.
- Valores em reais usam o formato brasileiro (153.779,85): devolva como número (153779.85).
- "remuneracao_liquida" é a linha "(=) Remuneração Líquida (Base de Cálculo Tributável da Nota Fiscal)".
- Não confunda com "(=) Valor Líquido a Receber", que é outra linha.
- Se algum número estiver cortado, borrado ou ambíguo, use null, marque legivel=false e explique em "observacao".
- Se o documento não for esse relatório (ex.: guia de ISS, nota fiscal), marque eh_relatorio_detran=false.`;

const MIDIA_PERMITIDA = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
type Midia = (typeof MIDIA_PERMITIDA)[number];

export function midiaValida(m: string): m is Midia {
  return (MIDIA_PERMITIDA as readonly string[]).includes(m);
}

let cliente: Anthropic | null = null;

export async function extrairRelatorio(base64: string, midia: Midia): Promise<Extracao> {
  // Lê ANTHROPIC_API_KEY do ambiente.
  cliente ??= new Anthropic();

  const blocoArquivo: Anthropic.Beta.BetaContentBlockParam =
    midia === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } }
      : { type: "image", source: { type: "base64", media_type: midia, data: base64 } };

  const resposta = await cliente.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    // Fallback no servidor caso o modelo recuse por engano (ativado por padrão).
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(ExtracaoSchema) },
    system: INSTRUCOES,
    messages: [
      {
        role: "user",
        content: [blocoArquivo, { type: "text", text: "Extraia os dados deste relatório." }],
      },
    ],
  });

  if (resposta.stop_reason === "refusal") {
    throw new Error("A leitura automática recusou este documento. Digite os valores manualmente.");
  }
  if (!resposta.parsed_output) {
    throw new Error("Não foi possível ler o documento. Digite os valores manualmente.");
  }
  return resposta.parsed_output;
}

/** Conferências simples para avisar o usuário. */
export function avisosExtracao(x: Extracao): string[] {
  const avisos: string[] = [];
  if (!x.eh_relatorio_detran) avisos.push("O arquivo não parece ser o relatório 'Totais de Remuneração' do DETRAN.");
  if (!x.legivel) avisos.push("Parte do documento não está legível. Confira os valores.");
  if (x.periodo_inicio && x.periodo_fim && x.periodo_inicio !== x.periodo_fim) {
    avisos.push("O relatório cobre mais de um mês. Envie um relatório por mês, se possível.");
  }
  if (x.remuneracao_bruta != null && x.remuneracao_liquida != null) {
    const esperado = x.remuneracao_bruta - (x.deducoes_remuneracao_bruta ?? 0);
    if (Math.abs(esperado - x.remuneracao_liquida) > 0.05) {
      avisos.push("A remuneração líquida não bate com bruta menos deduções. Confira o valor.");
    }
  }
  if (x.observacao) avisos.push(x.observacao);
  return avisos;
}
