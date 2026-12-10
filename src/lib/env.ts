import "server-only";

function obrigatoria(nome: string): string {
  const v = process.env[nome];
  if (!v) throw new Error(`Variável de ambiente ausente: ${nome}`);
  return v;
}

/** Lido sob demanda para não quebrar o build quando a variável não existe. */
export const env = {
  get supabaseUrl() {
    return obrigatoria("SUPABASE_URL");
  },
  get supabaseServiceRoleKey() {
    return obrigatoria("SUPABASE_SERVICE_ROLE_KEY");
  },
  get resendApiKey() {
    return obrigatoria("RESEND_API_KEY");
  },
  /** Ex.: "Calculadora Sindiregis <calculadora@seudominio.com.br>" */
  get emailRemetente() {
    return obrigatoria("EMAIL_REMETENTE");
  },
  /** Quem recebe os documentos e cadastros (advogada). */
  get emailDestino() {
    return obrigatoria("EMAIL_DESTINO");
  },
  /** Segredo de no mínimo 32 caracteres para assinar o cookie de sessão. */
  get sessionSecret() {
    const s = obrigatoria("SESSION_SECRET");
    if (s.length < 32) throw new Error("SESSION_SECRET precisa ter pelo menos 32 caracteres");
    return s;
  },
  get cronSecret() {
    return obrigatoria("CRON_SECRET");
  },
};
