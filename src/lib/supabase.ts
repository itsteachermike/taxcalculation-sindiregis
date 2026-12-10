import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";

export const BUCKET = "temporarios";

let cliente: SupabaseClient | null = null;

/** Cliente com service role: SÓ no servidor. As tabelas não têm política pública. */
export function supabaseAdmin(): SupabaseClient {
  cliente ??= createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cliente;
}

/** Apaga todos os arquivos temporários de uma sessão. */
export async function apagarArquivosDaSessao(sid: string): Promise<number> {
  const sb = supabaseAdmin();
  const { data, error } = await sb.storage.from(BUCKET).list(sid, { limit: 1000 });
  if (error) throw error;
  if (!data?.length) return 0;
  const caminhos = data.map((f) => `${sid}/${f.name}`);
  const { error: e2 } = await sb.storage.from(BUCKET).remove(caminhos);
  if (e2) throw e2;
  return caminhos.length;
}
