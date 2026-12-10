import { redirect } from "next/navigation";
import { sessaoAtual } from "@/lib/sessao";
import { Calculadora } from "./Calculadora";

// Lê o cookie de sessão a cada acesso: página sempre dinâmica.
export const instant = false;

export default async function PaginaCalculadora() {
  const s = await sessaoAtual();
  if (!s) redirect("/");
  return <Calculadora emailLogin={s.email} />;
}
