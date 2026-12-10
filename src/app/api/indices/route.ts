import type { NextRequest } from "next/server";
import { buscarIndice, INDICES } from "@/lib/indices";
import { sessaoAtual } from "@/lib/sessao";

export async function GET(req: NextRequest) {
  if (!(await sessaoAtual())) return Response.json({ ok: false }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id");
  const def = INDICES.find((i) => i.id === id);
  if (!def) return Response.json({ ok: false, mensagem: "Índice desconhecido" }, { status: 400 });
  try {
    const serie = await buscarIndice(def.id, "2020-01");
    return Response.json({ ok: true, serie });
  } catch {
    return Response.json({ ok: false, mensagem: "Banco Central indisponível. Tente de novo." }, { status: 502 });
  }
}
