/**
 * Índices de correção a partir das séries oficiais do Banco Central (SGS).
 * API pública, sem chave: https://api.bcb.gov.br/dados/serie/bcdata.sgs.{n}/dados
 *
 * Padrão: SELIC (ver docs/indice-correcao.md para a fundamentação).
 */
import type { Mes, SerieIndice } from "./calculo.ts";

export interface DefinicaoIndice {
  id: "selic" | "ipca-e" | "ipca";
  nome: string;
  descricao: string;
  serieBcb: number;
  modo: SerieIndice["modo"];
  taxaMesFinal: number;
}

export const INDICES: DefinicaoIndice[] = [
  {
    id: "selic",
    nome: "SELIC (padrão)",
    descricao:
      "Taxa SELIC acumulada no mês, somada mês a mês, mais 1% no mês do cálculo (EC 113/2021, art. 3º; repetição de indébito tributário).",
    serieBcb: 4390,
    modo: "simples",
    taxaMesFinal: 1,
  },
  {
    id: "ipca-e",
    nome: "IPCA-E (sem juros)",
    descricao: "Variação mensal do IPCA-E, capitalizada. Só correção monetária, sem juros.",
    serieBcb: 10764,
    modo: "composto",
    taxaMesFinal: 0,
  },
  {
    id: "ipca",
    nome: "IPCA (sem juros)",
    descricao: "Variação mensal do IPCA, capitalizada. Só correção monetária, sem juros.",
    serieBcb: 433,
    modo: "composto",
    taxaMesFinal: 0,
  },
];

export const INDICE_PADRAO: DefinicaoIndice["id"] = "selic";

/** Converte "01/10/2026" em "2026-10". */
function dataBcbParaMes(d: string): Mes {
  const [, mm, aaaa] = d.split("/");
  return `${aaaa}-${mm}`;
}

/** dataInicial no formato dd/mm/aaaa exigido pela API. */
function mesParaDataBcb(m: Mes): string {
  const [a, mm] = m.split("-");
  return `01/${mm}/${a}`;
}

export function montarSerie(def: DefinicaoIndice, dados: { data: string; valor: string }[]): SerieIndice {
  const taxas: Record<Mes, number> = {};
  for (const d of dados) {
    const v = Number(d.valor);
    if (Number.isFinite(v)) taxas[dataBcbParaMes(d.data)] = v;
  }
  return { id: def.id, nome: def.nome, modo: def.modo, taxas, taxaMesFinal: def.taxaMesFinal };
}

/** Busca a série do BCB a partir de `desde` (AAAA-MM). Usar no servidor, com cache. */
export async function buscarIndice(id: DefinicaoIndice["id"], desde: Mes): Promise<SerieIndice> {
  const def = INDICES.find((i) => i.id === id);
  if (!def) throw new Error(`Índice desconhecido: ${id}`);
  const url =
    `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${def.serieBcb}/dados` +
    `?formato=json&dataInicial=${mesParaDataBcb(desde)}`;
  // Revalida 1x por dia no Next.js (fetch com cache do servidor).
  const res = await fetch(url, { next: { revalidate: 86_400 } } as RequestInit);
  if (!res.ok) throw new Error(`Banco Central respondeu ${res.status} para a série ${def.serieBcb}`);
  return montarSerie(def, await res.json());
}
