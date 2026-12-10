-- Calculadora de restituição de ISSQN – Sindiregis
-- Todas as tabelas têm RLS ligado e NENHUMA política: só o servidor (service role)
-- lê ou grava. A chave anônima do Supabase não acessa nada.

-- 1) Emails autorizados a pedir código de acesso (lista pré-definida dos CRVAs)
create table public.emails_autorizados (
  email        text primary key check (email = lower(email)),
  crva_codigo  text,
  nome         text,
  ativo        boolean not null default true,
  criado_em    timestamptz not null default now()
);
alter table public.emails_autorizados enable row level security;

-- 2) Códigos de acesso de uso único (guardamos só o hash)
create table public.codigos_acesso (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  codigo_hash  text not null,
  expira_em    timestamptz not null,
  tentativas   int not null default 0,
  usado_em     timestamptz,
  ip           text,
  criado_em    timestamptz not null default now()
);
create index codigos_acesso_email_idx on public.codigos_acesso (email, criado_em desc);
alter table public.codigos_acesso enable row level security;

-- 3) Cadastros enviados (o que fica guardado: contato + estimativa, nunca os documentos)
create table public.envios (
  id                uuid primary key default gen_random_uuid(),
  criado_em         timestamptz not null default now(),
  email_login       text not null,
  titular           text not null,
  email_contato     text not null,
  telefone          text not null,
  crva_codigo       text not null,
  crva_nome         text,
  municipio         text not null,
  aliquota          numeric(6,4) not null,
  indice            text not null,
  data_base         text not null,
  meses_informados  int not null,
  meses_estimados   int not null,
  total_original    numeric(14,2) not null,
  total_corrigido   numeric(14,2) not null,
  qtd_documentos    int not null,
  consentimento_em  timestamptz not null
);
alter table public.envios enable row level security;

-- 4) Armazenamento TEMPORÁRIO dos documentos, privado.
--    Os arquivos são apagados logo após o envio por email à advogada, ao encerrar
--    a sessão, e por uma limpeza automática (cron) para qualquer sobra com mais de 2h.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'temporarios', 'temporarios', false, 5242880,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Exemplo de carga da lista de emails (rode no SQL Editor com os dados reais):
-- insert into public.emails_autorizados (email, crva_codigo, nome) values
--   ('titular@cartorio.com.br', 'CRVA0005', 'Nome do Titular');
