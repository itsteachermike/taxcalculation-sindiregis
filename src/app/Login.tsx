"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function Login() {
  const router = useRouter();
  const [etapa, setEtapa] = useState<"email" | "codigo">("email");
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function pedirCodigo(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    setErro(null);
    const r = await fetch("/api/auth/solicitar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const j = await r.json().catch(() => ({}));
    setCarregando(false);
    if (!r.ok) return setErro(j.mensagem ?? "Erro ao pedir o código.");
    setMensagem(j.mensagem);
    setEtapa("codigo");
  }

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    setErro(null);
    const r = await fetch("/api/auth/verificar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, codigo }),
    });
    const j = await r.json().catch(() => ({}));
    setCarregando(false);
    if (!r.ok) return setErro(j.mensagem ?? "Código inválido.");
    router.replace("/calculadora");
  }

  const botao =
    "w-full rounded-lg bg-marca px-4 py-3 font-medium text-white transition hover:opacity-90 disabled:opacity-50";
  const campo =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 text-base outline-none focus:border-marca focus:ring-2 focus:ring-marca/20";

  if (etapa === "email") {
    return (
      <form onSubmit={pedirCodigo} className="space-y-4">
        <label className="block text-sm font-medium text-slate-700">
          Email do titular cadastrado
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={campo}
            placeholder="titular@cartorio.com.br"
          />
        </label>
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        <button className={botao} disabled={carregando}>
          {carregando ? "Enviando…" : "Receber código por email"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={entrar} className="space-y-4">
      <p className="text-sm text-slate-600">{mensagem}</p>
      <label className="block text-sm font-medium text-slate-700">
        Código de 6 dígitos
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
          className={`${campo} text-center text-2xl tracking-[0.5em]`}
        />
      </label>
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      <button className={botao} disabled={carregando || codigo.length !== 6}>
        {carregando ? "Verificando…" : "Entrar"}
      </button>
      <button
        type="button"
        onClick={() => {
          setEtapa("email");
          setCodigo("");
          setErro(null);
        }}
        className="w-full text-sm text-slate-500 underline"
      >
        Usar outro email
      </button>
    </form>
  );
}
