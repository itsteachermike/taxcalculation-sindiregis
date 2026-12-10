# Calculadora de restituição de ISSQN – Sindiregis

Sistema para os CRVAs do RS estimarem quanto podem recuperar do ISSQN pago sobre a
remuneração do DETRAN-RS (REsp 2.125.340/RS).

## Como funciona

1. O titular digita o email. Se o email estiver na **lista pré-definida**, recebe um código de 6 dígitos
   (vale 10 minutos, uso único, no máximo 5 tentativas).
2. Envia os relatórios **"Totais de Remuneração"** do DETRAN, em PDF ou foto. A IA (Claude) lê a
   competência e a **remuneração líquida**, e o titular confere os valores.
3. A alíquota municipal vem preenchida quando conhecida e pode ser corrigida. O índice padrão é a
   **SELIC** (ver `docs/indice-correcao.md`).
4. Cálculo: base líquida × alíquota, para os 60 meses anteriores ao mês atual. Os meses não enviados
   recebem a média dos enviados. Cada mês é corrigido até hoje.
5. Ao enviar:
   - os documentos e o resumo vão por email para a advogada;
   - os documentos são **apagados**;
   - no banco fica só o cadastro (titular, contato, CRVA, estimativa);
   - o titular vê o relatório e baixa o PDF com o contato da Ad Veritas.

## Segurança

| Ponto | Como foi feito |
|---|---|
| Acesso | Código por email só para emails da tabela `emails_autorizados`. A resposta é igual para emails fora da lista, para não revelar quem está cadastrado. Há limite de pedidos por email e por IP |
| Sessão | Cookie `httpOnly`, `secure`, `SameSite=Strict`, assinado (HMAC), com validade de 2 h |
| Documentos | Bucket privado no Supabase. São apagados (1) logo após o email para a advogada, (2) ao clicar em "Encerrar sessão" ou fechar a aba, e (3) pela limpeza automática a cada hora, para qualquer arquivo com mais de 2 h |
| Banco | RLS ligado em todas as tabelas e nenhuma política pública. Só o servidor, com a service role, acessa |
| Cálculo | Refeito no servidor no envio; o servidor não confia nos totais do navegador |
| Cabeçalhos | CSP, HSTS, `X-Frame-Options: DENY`, `no-referrer` |
| IA | O documento vai para a API da Anthropic só para leitura. A API não usa os dados para treinar modelos |
| Região | Funções no Vercel em São Paulo (`gru1`) |

---

## Passo a passo para publicar

### 1. Supabase (banco + armazenamento temporário)
1. Crie um projeto em https://supabase.com. Região: **South America (São Paulo)**.
2. Abra **SQL Editor**, cole o conteúdo de `supabase/migrations/0001_inicial.sql` e clique em **Run**.
3. Cadastre os emails dos titulares, no mesmo SQL Editor:
   ```sql
   insert into public.emails_autorizados (email, crva_codigo, nome) values
     ('titular@cartorio.com.br', 'CRVA0005', 'Nome do Titular');
   ```
4. Em **Project Settings → API**, copie:
   - a **Project URL**, que vira `SUPABASE_URL`;
   - a chave **service_role**, que vira `SUPABASE_SERVICE_ROLE_KEY`. Ela é secreta: nunca vai para o navegador nem para o GitHub.

### 2. Resend (envio de emails)
1. Crie uma conta em https://resend.com.
2. Em **Domains**, adicione o domínio do remetente (ex.: `sindiregis.com.br`) e crie os registros DNS indicados.
3. Em **API Keys**, crie uma chave, que vira `RESEND_API_KEY`.

### 3. Anthropic (leitura dos relatórios)
1. Em https://console.anthropic.com, crie uma chave em **API Keys**, que vira `ANTHROPIC_API_KEY`.
2. Defina um limite de gasto mensal em **Billing → Limits**.

### 4. Vercel
1. Em https://vercel.com, clique em **Add New → Project** e importe este repositório do GitHub.
2. Em **Settings → Environment Variables**, cadastre todas as variáveis de `.env.example`:
   - `EMAIL_DESTINO=vera@adveritas.adv.br`
   - `SESSION_SECRET` e `CRON_SECRET`: gere cada um com `openssl rand -base64 48`
3. Clique em **Deploy**. A limpeza automática (`vercel.json`) passa a rodar a cada hora.

### 5. Logo
Substitua `public/logo-sindiregis.svg` pelo arquivo oficial. Se o logo for PNG, salve como
`public/logo-sindiregis.png` e troque a extensão em `src/components/Cabecalho.tsx`.

---

## Desenvolvimento

```bash
npm install
cp .env.example .env.local   # preencha os valores
npm run dev                  # http://localhost:3000
npm test                     # testes do motor de cálculo
```

## Estrutura

| Caminho | O que é |
|---|---|
| `src/lib/calculo.ts` | Motor de cálculo (sem dependências, testado) |
| `src/lib/indices.ts` | SELIC, IPCA-E e IPCA pela API do Banco Central |
| `src/lib/extrair.ts` | Leitura do relatório do DETRAN com Claude (saída estruturada) |
| `src/app/api/*` | Login por código, upload/leitura, envio, limpeza |
| `data/` | Lista oficial de CRVAs (DETRAN-RS, 11/08/2026) e pesquisa de alíquotas |
| `scripts/gerar-crvas.py` | Gera `src/data/crvas.json` a partir de `data/` (rode após corrigir alíquotas) |
| `docs/indice-correcao.md` | Fundamentação do índice de correção |
