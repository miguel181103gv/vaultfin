# GEMINI.md — Regras do Projeto VaultFin

Guia para agentes de IA e colaboradores. **Leia antes de alterar qualquer código.**

VaultFin é um PWA offline-first de finanças pessoais com foco em músicos (cachês de shows), com importação de agenda por texto e sincronização via Supabase. Interface e textos em **pt-BR**.

## Stack

| Camada | Tecnologia |
|---|---|
| UI | React 18 (JSX, sem TypeScript) + `lucide-react` para ícones |
| Build | Vite 5 (`@vitejs/plugin-react`), ES Modules (`"type": "module"`) |
| Estilo | Tailwind CSS 3 (`darkMode: 'class'`) + PostCSS/Autoprefixer |
| Backend | Supabase (Auth Google OAuth + Postgres + Realtime) |
| Importação de Shows | Parser de agenda em texto livre (`src/domain/scheduleTextParser.js`) |
| Deploy | Vercel |
| Testes | `node --test` (runner nativo do Node) |

## Estrutura

```
index.html                 # Entrada do Vite
public/                    # sw.js (service worker), manifest.json, icon.svg (PWA)
src/
  main.jsx                 # Bootstrap React + registro do service worker
  App.jsx                  # Shell, estado global, auth, sync Supabase, login Google
  supabase.js              # Client Supabase (null se env vars ausentes)
  defaultData.js           # Estado inicial (categorias, contas, regras)
  index.css                # Diretivas Tailwind
  components/              # Telas e UI: BrandMark, ErrorBoundary, CommandPalette,
                           #   TransactionModal, ShowsView, PlanningAndReports, AccountsAndSettings
  domain/                  # Regras de negócio puras (sem React, exceto banks.jsx)
    money.js               # >>> FONTE ÚNICA de aritmética monetária <<<
    financeEngine.js       # Status, projeção mensal, parcelas/recorrência, pró-labore, simulador
    financeEngine.test.mjs # Testes (npm test)
    scheduleTextParser.js  # Parser de agenda por texto livre (mês/ano + datas DD/MM)
    quickEntry.js          # Parser de entrada rápida por texto + validações de entrada
    dates.js               # Datas no fuso America/Sao_Paulo, uid()
    banks.jsx              # Presets de bancos + componente BankLogoBadge
  utils/storage.js         # IndexedDB (anexos locais), backup AES-GCM, parser OFX/CSV
```

## Regra 1 — Dinheiro SEMPRE em centavos inteiros

Toda aritmética monetária usa **centavos inteiros** (`number` inteiro) via [`src/domain/money.js`](src/domain/money.js).

- Campos monetários usam o sufixo **`Cents`**: `amountCents`, `feeCents`, `costsCents`, `budgetCents`, `limitCents`, `initialBalanceCents`, etc.
- **Entrada do usuário / fontes externas → centavos:** `toCents(value)` (aceita `"R$ 1.250,50"`, `"800,00"`, `12.5`).
- **Exibição:** `formatBRL(cents, hideValues)` — recebe **centavos**, respeita o modo "ocultar valores".
- **Preencher inputs editáveis:** `fromCents(cents)` (apenas para UI, nunca para cálculo).
- **Divisão/parcelamento:** `splitCentsEqually(totalCents, parts)` — o resto vai para a 1ª parcela; a soma é sempre exata.
- ❌ Proibido: somar/multiplicar floats em reais, `parseFloat` para cálculos, `toFixed` para arredondar valores, armazenar reais no estado/banco.
- ❌ Não criar helpers monetários paralelos fora de `money.js` (o antigo `src/utils.js`, que formatava em reais, foi removido).
- Novas funções monetárias devem ser adicionadas em `money.js` e cobertas por teste.

## Regra 2 — Banco de dados: Supabase, tabela `user_finance`

- Client único em [`src/supabase.js`](src/supabase.js), configurado por `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Se ausentes, `supabase === null` e o app roda **apenas local** (localStorage) — sempre proteger chamadas com `if (user && supabase)`.
- Persistência é **um documento JSON por usuário** na tabela `public.user_finance`:
  - `user_id` (uuid, PK, = `auth.users.id`)
  - `payload` (jsonb — estado completo do app, com `version` e `updatedAt`)
  - `updated_at` (timestamptz)
- Escrita: `upsert({ user_id, payload, updated_at })`. Leitura: `select("payload").eq("user_id", user.id).maybeSingle()`.
- Realtime: canal `postgres_changes` filtrado por `user_id=eq.<id>`. Resolução de conflito por **last-write-wins** usando `payload.updatedAt`.
- Ao mudar o formato do estado, atualizar `migrateState()` em `App.jsx` e incrementar `version` — nunca quebrar payloads antigos.
- RLS deve estar ativa: cada usuário só lê/escreve a linha onde `user_id = auth.uid()`.
- Não criar novas tabelas sem necessidade; anexos/comprovantes ficam **somente no IndexedDB local** (nunca na nuvem).

## Regra 3 — Login Google simples e Agenda por Texto

- Login via `supabase.auth.signInWithOAuth({ provider: "google" })` **sem escopos extras** (sem Google Calendar), garantindo login rápido, permanente e sem tela de "app não verificado".
- A importação de shows é feita colando texto em [`src/domain/scheduleTextParser.js`](src/domain/scheduleTextParser.js) (suporta cabeçalhos como `Dezembro de 2026`, `Janeiro de 2027` e linhas `- DD/MM (Dia): Nome do show`).

## Regra 4 — Deploy na Vercel

- Framework preset: **Vite**. Build: `npm run build`. Output: `dist/`.
- Variáveis de ambiente (Project Settings → Environment Variables):
  - `VITE_SUPABASE_URL` = `https://<projeto>.supabase.co` (sem `/rest/v1/`)
  - `VITE_SUPABASE_ANON_KEY` = Publishable/anon key (nunca a `service_role`)
- Apenas variáveis com prefixo `VITE_` chegam ao bundle — **nunca** colocar segredos nelas.
- No Supabase (Auth → URL Configuration), incluir a URL da Vercel em *Site URL* / *Redirect URLs* (o login redireciona para `/?tab=settings`).
- Ao alterar assets do PWA, incrementar `CACHE_NAME` em `public/sw.js`.

## Comandos

```bash
npm install       # dependências
npm run dev       # servidor de desenvolvimento
npm run build     # build de produção (dist/)
npm run preview   # serve o build localmente
npm test          # testes das regras de negócio
```

## Convenções

- Lógica de negócio pura em `src/domain/`; componentes não devem duplicar cálculos.
- Datas em ISO `YYYY-MM-DD` no estado; exibir com `formatDateBR` e calcular "hoje" com `getTodayISO()` (fuso `America/Sao_Paulo`).
- IDs gerados com `uid()` de `src/domain/dates.js`.
- Antes de concluir uma mudança: `npm test` e `npm run build` devem passar.
