/* Troque public/logo-sindiregis.svg pelo arquivo oficial do logo. */
export function Cabecalho({ direita }: { direita?: React.ReactNode }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-sindiregis.svg" alt="Sindiregis" className="h-10 w-auto" />
          <div className="leading-tight">
            <p className="text-sm font-semibold text-slate-900">Calculadora de restituição de ISSQN</p>
            <p className="text-xs text-slate-500">CRVAs do Rio Grande do Sul · REsp 2.125.340/RS</p>
          </div>
        </div>
        {direita}
      </div>
    </header>
  );
}
