# VaultFin — App de Finanças Pessoais & Shows (Custo Zero)

PWA offline-first para controle financeiro individual com integração nativa ao **Google Calendar** (incluindo agendas compartilhadas de shows), sincronização em tempo real via **Supabase** e deploy gratuito na **Vercel**.

## Recursos Principais
- **Dinheiro em centavos (inteiros):** Zero erro de arredondamento (`src/domain/money.js`).
- **Google Calendar (`calendar.readonly`):** Lista todas as agendas (incluindo compartilhadas), extrai cachês via regex tolerante, sincroniza a cada 1h sem sobrescrever edições manuais, pergunta sobre shows passados e destaca shows "A Receber".
- **Simulador "E se":** Simule quantos shows quiser informando o valor específico de cada show para ver se fecha o mês no azul.
- **PWA Offline + Mobile-First:** Instalável no celular, barra inferior com 5 itens (`Início`, `Lançamentos`, `+`, `Shows`, `Mais`), modo escuro/claro, modo ocultar valores (olhinho) e bloqueio por PIN.
- **Testes automatizados das regras de negócio:** Execute `npm test`.

## Como colocar no ar (100% Gratuito)

### 1. Google Cloud Console (Ativar Google Calendar API)
1. Acesse o [Google Cloud Console](https://console.cloud.google.com/) no mesmo projeto onde você criou o OAuth do Supabase.
2. Vá em **APIs e serviços → Biblioteca**, pesquise por **Google Calendar API** e clique em **Ativar**.
3. Em **Tela de permissão OAuth → Escopos**, adicione (se necessário) o escopo somente leitura:
   `https://www.googleapis.com/auth/calendar.readonly`
4. Certifique-se de que seu e-mail do Google está em **Usuários de teste** (caso o app esteja em modo Teste).

### 2. Variáveis de Ambiente na Vercel (Type: `Config`)
- `VITE_SUPABASE_URL` = `https://seu-projeto.supabase.co` (sem `/rest/v1/`)
- `VITE_SUPABASE_ANON_KEY` = sua Publishable Key (`sb_publishable_...`) ou Legacy Anon Key (`eyJ...`)

### 3. Conectar a Agenda Compartilhada de Shows no App
1. Abra o app, clique em **Entrar com Google** (aceite a permissão de leitura do Google Calendar).
2. Vá em **Configurações → Integração Google Calendar → Listar Agendas**.
3. Selecione a sua agenda compartilhada de shows e clique em **Sincronizar Agora**.
