import "server-only";
import { createHmac, randomUUID, timingSafeEqual, createHash, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { env } from "./env";

export const COOKIE = "sindiregis_sessao";
const DURACAO_S = 2 * 60 * 60; // 2 horas

export interface Sessao {
  /** id da sessão: também é a pasta dos arquivos temporários */
  sid: string;
  email: string;
  exp: number;
}

function assinar(payload: string): string {
  return createHmac("sha256", env.sessionSecret).update(payload).digest("base64url");
}

export function criarToken(email: string): { token: string; sessao: Sessao } {
  const sessao: Sessao = { sid: randomUUID(), email, exp: Math.floor(Date.now() / 1000) + DURACAO_S };
  const payload = Buffer.from(JSON.stringify(sessao)).toString("base64url");
  return { token: `${payload}.${assinar(payload)}`, sessao };
}

export function lerToken(token: string | undefined): Sessao | null {
  if (!token) return null;
  const [payload, assinatura] = token.split(".");
  if (!payload || !assinatura) return null;
  const esperado = Buffer.from(assinar(payload));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString()) as Sessao;
    if (typeof s.exp !== "number" || s.exp < Date.now() / 1000) return null;
    if (!/^[0-9a-f-]{36}$/.test(s.sid)) return null;
    return s;
  } catch {
    return null;
  }
}

export async function sessaoAtual(): Promise<Sessao | null> {
  const c = await cookies();
  await io(); // lerToken usa Date.now(): valor por requisição
  return lerToken(c.get(COOKIE)?.value);
}

export async function gravarSessao(token: string) {
  const c = await cookies();
  c.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: DURACAO_S,
  });
}

export async function apagarSessao() {
  (await cookies()).delete(COOKIE);
}

// ---------- código de acesso ----------

export function gerarCodigo(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashCodigo(email: string, codigo: string): string {
  return createHash("sha256").update(`${env.sessionSecret}:${email}:${codigo}`).digest("hex");
}

export function normalizarEmail(e: unknown): string | null {
  if (typeof e !== "string") return null;
  const v = e.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254 ? v : null;
}
