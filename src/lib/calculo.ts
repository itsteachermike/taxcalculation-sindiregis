/**
 * Motor de cálculo da estimativa de restituição de ISSQN pago sobre a
 * remuneração recebida do DETRAN-RS pelos CRVAs.
 *
 * Regras (definidas com o cliente):
 *  - Base de cálculo: "Remuneração Líquida (Base de Cálculo Tributável)" do
 *    relatório "Totais de Remuneração" do DETRAN-RS.
 *  - ISS recuperável do mês = base líquida × alíquota municipal do CRVA.
 *  - Janela: últimos `meses` (padrão 60 = 5 anos) antes da data-base.
 *  - Se o CRVA enviar só alguns meses, os meses faltantes da janela recebem a
 *    média das bases informadas (marcados como `estimado`).
 *  - Cada mês é corrigido do mês de pagamento até a data-base pelo índice.
 *
 * Arquivo sem dependências e só com sintaxe TypeScript "apagável", para rodar
 * tanto no Next.js quanto direto no Node (`node --test`).
 */

/** Mês no formato "AAAA-MM". */
export type Mes = string;

export interface LancamentoDetran {
  competencia: Mes;
  /** Remuneração Líquida (base tributável) em reais. */
  baseLiquida: number;
}

/**
 * "simples": soma das taxas mensais (ex.: SELIC na repetição de indébito,
 *   Lei 9.250/95 art. 39 §4º: soma da SELIC do mês seguinte ao pagamento até o
 *   mês anterior ao da restituição, mais 1% no mês da restituição).
 * "composto": produto de (1 + taxa) (ex.: IPCA-E, IPCA).
 */
export type ModoAcumulo = "simples" | "composto";

export interface SerieIndice {
  id: string;
  nome: string;
  modo: ModoAcumulo;
  /** Taxa do mês em %, por "AAAA-MM". Ex.: { "2026-10": 1.12 } */
  taxas: Record<Mes, number>;
  /** Taxa somada no mês da data-base (1% na SELIC/indébito). Padrão 0. */
  taxaMesFinal?: number;
}

export interface ParametrosCalculo {
  /** Alíquota municipal em fração (5% = 0.05). */
  aliquota: number;
  /** Mês de referência do cálculo ("AAAA-MM"), normalmente o mês atual. */
  dataBase: Mes;
  /** Tamanho da janela em meses. Padrão 60. */
  meses?: number;
  /** Meses entre a competência do relatório e o pagamento do ISS. Padrão 1. */
  defasagemPagamentoMeses?: number;
  /** Índice de correção; null/undefined = sem correção. */
  indice?: SerieIndice | null;
}

export interface LinhaCalculo {
  competencia: Mes;
  mesPagamento: Mes;
  base: number;
  issOriginal: number;
  fatorCorrecao: number;
  issCorrigido: number;
  /** true quando a base foi estimada pela média (mês não enviado). */
  estimado: boolean;
}

export interface ResultadoCalculo {
  linhas: LinhaCalculo[];
  mesesInformados: number;
  mesesEstimados: number;
  mediaBaseMensal: number;
  mediaIssMensal: number;
  totalOriginal: number;
  totalCorrigido: number;
  /** Meses sem taxa publicada do índice (tratados como 0%). */
  mesesSemIndice: Mes[];
}

// ---------- utilitários de mês ----------

export function parseMes(m: Mes): { ano: number; mes: number } {
  const r = /^(\d{4})-(\d{2})$/.exec(m);
  if (!r) throw new Error(`Mês inválido: "${m}" (use AAAA-MM)`);
  const ano = Number(r[1]);
  const mes = Number(r[2]);
  if (mes < 1 || mes > 12) throw new Error(`Mês inválido: "${m}"`);
  return { ano, mes };
}

export function somarMeses(m: Mes, n: number): Mes {
  const { ano, mes } = parseMes(m);
  const total = ano * 12 + (mes - 1) + n;
  const a = Math.floor(total / 12);
  const mm = (total % 12) + 1;
  return `${a}-${String(mm).padStart(2, "0")}`;
}

export function compararMeses(a: Mes, b: Mes): number {
  const x = parseMes(a);
  const y = parseMes(b);
  return x.ano * 12 + x.mes - (y.ano * 12 + y.mes);
}

/** Mês atual em Brasília, no formato "AAAA-MM". */
export function mesAtual(agora: Date = new Date()): Mes {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(agora);
  const ano = partes.find((p) => p.type === "year")!.value;
  const mes = partes.find((p) => p.type === "month")!.value;
  return `${ano}-${mes}`;
}

export function arred(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

// ---------- correção ----------

/**
 * Fator de correção de um valor pago em `mesPagamento` até `dataBase`.
 * Considera as taxas dos meses estritamente entre os dois (do mês seguinte ao
 * pagamento até o mês anterior à data-base) e soma `taxaMesFinal` no fim.
 */
export function fatorCorrecao(
  indice: SerieIndice | null | undefined,
  mesPagamento: Mes,
  dataBase: Mes,
  faltantes?: Set<Mes>,
): number {
  if (!indice) return 1;
  if (compararMeses(mesPagamento, dataBase) >= 0) return 1;

  let soma = 0;
  let produto = 1;
  for (let m = somarMeses(mesPagamento, 1); compararMeses(m, dataBase) < 0; m = somarMeses(m, 1)) {
    const t = indice.taxas[m];
    if (t === undefined) {
      faltantes?.add(m);
      continue;
    }
    soma += t;
    produto *= 1 + t / 100;
  }
  const final = indice.taxaMesFinal ?? 0;
  if (indice.modo === "simples") return 1 + (soma + final) / 100;
  return produto * (1 + final / 100);
}

// ---------- cálculo principal ----------

export function calcularRestituicao(
  lancamentos: LancamentoDetran[],
  p: ParametrosCalculo,
): ResultadoCalculo {
  if (!(p.aliquota > 0 && p.aliquota < 1)) {
    throw new Error("Alíquota deve ser uma fração entre 0 e 1 (ex.: 0.05).");
  }
  const meses = p.meses ?? 60;
  const defasagem = p.defasagemPagamentoMeses ?? 1;
  const inicio = somarMeses(p.dataBase, -meses);

  // Último valor informado prevalece se a mesma competência vier duas vezes.
  const porMes = new Map<Mes, number>();
  for (const l of lancamentos) {
    parseMes(l.competencia);
    if (!(l.baseLiquida >= 0)) throw new Error(`Base inválida em ${l.competencia}`);
    porMes.set(l.competencia, l.baseLiquida);
  }
  if (porMes.size === 0) throw new Error("Nenhum relatório informado.");

  const bases = [...porMes.values()];
  const mediaBase = bases.reduce((a, b) => a + b, 0) / bases.length;

  const faltantes = new Set<Mes>();
  const linhas: LinhaCalculo[] = [];
  let informados = 0;

  for (let m = inicio; compararMeses(m, p.dataBase) < 0; m = somarMeses(m, 1)) {
    const real = porMes.get(m);
    const estimado = real === undefined;
    if (!estimado) informados++;
    const base = arred(estimado ? mediaBase : real);
    const issOriginal = arred(base * p.aliquota);
    const mesPagamento = somarMeses(m, defasagem);
    const fator = fatorCorrecao(p.indice, mesPagamento, p.dataBase, faltantes);
    linhas.push({
      competencia: m,
      mesPagamento,
      base,
      issOriginal,
      fatorCorrecao: fator,
      issCorrigido: arred(issOriginal * fator),
      estimado,
    });
  }

  return {
    linhas,
    mesesInformados: informados,
    mesesEstimados: linhas.length - informados,
    mediaBaseMensal: arred(mediaBase),
    mediaIssMensal: arred(mediaBase * p.aliquota),
    totalOriginal: arred(linhas.reduce((a, l) => a + l.issOriginal, 0)),
    totalCorrigido: arred(linhas.reduce((a, l) => a + l.issCorrigido, 0)),
    mesesSemIndice: [...faltantes].sort(),
  };
}
