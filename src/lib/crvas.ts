import dados from "@/data/crvas.json";

export interface Crva {
  codigo: string;
  nome: string;
  municipio: string;
  rcpn: string;
  /** Alíquota em fração (0.05) ou null quando ainda não pesquisada. */
  aliquota: number | null;
  confiancaAliquota: "alta" | "media" | "baixa" | "nao_encontrado";
}

export const CRVAS = dados as Crva[];

export function buscarCrva(codigo: string | null | undefined): Crva | undefined {
  if (!codigo) return undefined;
  const c = codigo.trim().toUpperCase();
  return CRVAS.find((x) => x.codigo === c);
}
