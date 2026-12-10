import { redirect } from "next/navigation";
import { sessaoAtual } from "@/lib/sessao";
import { Cabecalho } from "@/components/Cabecalho";
import { Login } from "./Login";

// Lê o cookie de sessão a cada acesso: página sempre dinâmica.
export const instant = false;

export default async function Inicio() {
  if (await sessaoAtual()) redirect("/calculadora");
  return (
    <>
      <Cabecalho />
      <main className="mx-auto w-full max-w-md flex-1 px-5 py-12">
        <h1 className="text-2xl font-semibold text-slate-900">Quanto o seu CRVA pode recuperar?</h1>
        <p className="mt-2 text-slate-600">
          O STJ decidiu que não incide ISS sobre o repasse do DETRAN ao CRVA. Envie os relatórios mensais do
          DETRAN e veja uma estimativa do ISS dos últimos 5 anos que pode ser restituído.
        </p>
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <Login />
        </div>
        <p className="mt-6 text-xs text-slate-500">
          Acesso restrito aos CRVAs cadastrados pelo Sindiregis. Os documentos enviados são apagados do sistema
          logo depois do envio para a advogada.
        </p>
      </main>
    </>
  );
}
