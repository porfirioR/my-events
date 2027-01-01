# My Events

Personal finance web app: shared expenses with other people, travels, savings, loans, bank accounts and a net worth dashboard that shows where your money is. It works with several currencies (guaraníes, US dollars, Argentine pesos, Brazilian reais…), each one kept separate and never mixed in totals. You can also connect your own Claude account and ask questions about your finances in plain language.

## Features

| Module | What it does |
| --- | --- |
| **Dashboard** | Net worth (assets − debts) by currency, liquidity and institution, its month-by-month history, and a summary of every module. Money held at an intervened institution is shown apart and does not count. |
| **Cash flow forecast** | Available money month by month for the next 12 months, from today's balances, income, spending, installments and maturities, colored by your cushion thresholds. |
| **Assets** | Vehicles and real estate in your net worth, valued by hand or with a yearly depreciation. |
| **Financial health** | Emergency fund in months, savings rate and share of income committed to debt payments, with your own thresholds. Uses your MyMoney data when it is imported. |
| **Accounts** | Checking, savings accounts and cash, with a monthly balance per account. Collecting or paying an installment can update the account balance. |
| **Savings Goals** | Installment goals (fixed, ascending, descending, random), free form, scheduled savings, fixed deposits, CDAs, mutual funds and rotating savings (rueda), with payouts, partial withdrawals and actual vs. estimated yield. |
| **Loans** | Money you borrowed and money you lent, with amortization schedule, payments and early payoff. A payoff planner compares paying an extra amount with the avalanche and snowball strategies. |
| **Maturities and debts** | A 12-month calendar of what matures or gets paid out, and an overview of what you owe and what you are owed. |
| **MyMoney import** | Monthly import of the MyMoney export (idempotent), category mapping (consumption, transfer, income, refund) and reconciliation of transfers with savings and loan installments. |
| **Budgets and recurring expenses** | A monthly limit per MyMoney category with what is left, and the expenses that repeat every month (subscriptions, services) detected from the import. |
| **Emails** | On the 1st of each month, last month's net worth, indicators and pending items; on Mondays, what is due that week and what is overdue; on January 2nd, the year in review. Each one can be turned off. |
| **Year in review** | How the year went: net worth, savings, debts, spending and indicators (`/year-in-review/:year`). |
| **Transactions** | Expenses shared with collaborators: who paid, how it is split, reimbursements and what is still pending. |
| **Collaborators** | People you share expenses with; they can be linked to a real user through invitations and match requests. |
| **Travels** | Trips with several members, operations in any currency, card charges in local currency, approvals, balances per currency, categories and attachments. |
| **Claude connector** | A read-only MCP server so you can ask Claude about your own data. See [Claude connector](#claude-connector). |

The app is available in Spanish and English, with light and dark themes, and can be installed as a PWA.

## Claude connector

My Events exposes a remote [MCP](https://modelcontextprotocol.io) server. Each user connects **their own** Claude account (claude.ai, the desktop and mobile apps, or Claude Code) and only ever sees their own data. The connector cannot create, change or delete anything.

Connector URL:

```text
https://my-events-mcp-f4hxc5emcpfbh4c0.centralus-01.azurewebsites.net/api/mcp
```

You need a My Events account. Without one the connector shows no data.

### claude.ai (web, desktop and mobile apps)

1. Go to [claude.ai](https://claude.ai) → **Settings → Connectors → Add custom connector**.
2. Name: `my-events`. URL: the connector URL above. Leave **OAuth Client ID** and **OAuth Client Secret** empty under *Advanced settings*: the client registers itself.
3. Press **Add**, then **Connect**. My Events opens in a new tab: log in (if needed) and press **Allow**. You go back to Claude and the connector shows as connected.
4. In a chat, open the tools menu (the **+** / sliders button under the message box) and make sure **my-events** is turned on. Then ask, for example: *"¿Cuál es mi patrimonio?"*.

You only connect it once: the Claude desktop and mobile apps use the same connectors as claude.ai. Depending on your plan there may be limits on custom connectors. On Team/Enterprise plans an owner has to add it.

### Claude Code

If you are logged in to Claude Code with the same claude.ai account and already connected the connector there, it is already available. It shows up as `claude.ai my-events` in `claude mcp list`. Otherwise add it yourself:

```bash
# --scope user: available in every project (default scope: only the current folder)
claude mcp add --transport http --scope user my-events https://my-events-mcp-f4hxc5emcpfbh4c0.centralus-01.azurewebsites.net/api/mcp
```

1. Start `claude` and type `/mcp`.
2. Pick **my-events** → **Authenticate**. The browser opens My Events: log in and press **Allow**.
3. Back in the terminal it shows as connected. Check it with `claude mcp list` or ask *"¿Qué vence este mes?"*.

To remove it: `claude mcp remove my-events --scope user`.

### Disconnect

In My Events: user menu (top right) → **Connected apps** → **Revoke**. Access is cut right away. Claude asks you to authenticate again the next time it uses the connector. You can also remove the connector in Claude, but that does not revoke the access on the My Events side.

Each new *Authenticate* creates a new connection. Connections not used for 30 days expire on their own and disappear from the list.

### Test it locally

Only Claude Code can reach your machine. claude.ai calls the connector from Anthropic's servers, so to try it from the web you have to deploy, or expose the API with a tunnel (for example `cloudflared` or `ngrok`) and use that URL.

1. In `api/.env` set `URL=http://localhost:4200` (the consent screen redirects to that SPA) and `LOCAL_DEV=true`.
2. Run `npm run start:both`. The local connector is `http://localhost:3000/api/mcp`.
3. Add it with a different name so it does not clash with production:

   ```bash
   claude mcp add --transport http my-events-local http://localhost:3000/api/mcp
   ```

4. In Claude Code: `/mcp` → **my-events-local** → **Authenticate**. Log in at `localhost:4200` and press **Allow**.
5. Ask something, or open `http://localhost:4200/connected-apps` to see and revoke the connection.

The local API uses the Supabase database in `api/.env`. If that is the production database, the local connection also shows up in production's *Connected apps*. To inspect the tools without Claude, use the [MCP Inspector](https://github.com/modelcontextprotocol/inspector): `npx @modelcontextprotocol/inspector`, transport *Streamable HTTP*, URL `http://localhost:3000/api/mcp`.

**What you can ask**

| Tool | Example questions |
| --- | --- |
| `get_net_worth` | "How much cash do I have available?", "How much do I have at bank X?" |
| `get_net_worth_history` | "How did my net worth grow this year?" |
| `get_upcoming_maturities` | "What matures in March?", "When do I collect my fixed deposit?" |
| `get_debts` | "How much do I owe?", "Who owes me money for the loan?", "Do I have overdue installments?" |
| `get_financial_health` | "How many months could I live without income?", "What is my savings rate?" |
| `get_savings_goals` | "How are my savings going?", "How much is left for the car goal?", "How much did I earn with the CDA I collected?" |
| `get_accounts` | "How much do I have in each account?", "Which accounts did I not update?" |
| `get_monthly_summary` | "How much did I spend in November and on what?", "Did I spend more than last month?" (needs the MyMoney import) |
| `get_shared_balances` | "Who owes me money?", "How much do I owe Juan?", "How do the trip accounts stand?" |
| `get_cash_flow_forecast` | "How much will I have in March?", "Will my money last this year?", "Which will be my worst month?" |
| `get_assets` | "How much is my car worth today?", "How much did it depreciate?" |
| `get_budgets` | "Did I go over budget on food?", "Which categories am I overspending on?" |
| `get_debt_payoff_plan` | "Which debt should I pay first?", "If I pay 500,000 more a month, when am I debt-free?" |
| `get_recurring_expenses` | "What fixed expenses do I have?", "Which subscription went up?" |
| `get_reminders` | "What do I have to pay this week?", "Is anything overdue?" |
| `get_year_in_review` | "How did 2026 go?", "How much did my net worth grow last year?" |
| `whoami` | "Which My Events account am I using?" |

There is also a **`revision_mensual`** prompt: in Claude, pick it from the connector's prompts (the **+** menu in claude.ai, or `/mcp__my-events__revision_mensual` in Claude Code) to get a full monthly review: spending, net worth, indicators, budget, savings, the forecast, what is due next month and three concrete actions. The **`resumen_anual`** prompt (optional year) tells you how the year went: net worth, savings, debts, spending and indicators, with three goals for the next year.

**How it works:** OAuth 2.1 with dynamic client registration and PKCE ([`oauth-manager.service.ts`](api/src/manager/services/oauth-manager.service.ts)), a consent screen in the SPA (`/oauth/consent`) and stateless Streamable HTTP with JSON responses ([`mcp-manager.service.ts`](api/src/manager/services/mcp-manager.service.ts)). Tools reuse the same managers as the dashboard, so the numbers match the app. In production the MCP runs in its own Azure Function App (not behind Static Web Apps, which rewrites the `Authorization` header); locally it is served by the Nest API at `http://localhost:3000/api/mcp` (see [Test it locally](#test-it-locally)).

**Limits:** 60 tool calls per minute per user, 30 token requests every 10 minutes per client and 60 client registrations per hour per IP. Over the limit the server answers `429` with a `Retry-After` header. Each call is logged with the user id, tool names, duration and result only, never arguments or amounts.

## Tech stack

- **Frontend (`spa/`)**: Angular 20 (standalone components, zoneless), NgRx Signals, Tailwind CSS 4 + DaisyUI 5, ngx-translate.
- **Backend (`api/`)**: NestJS 10 with layered services (controllers → managers → access), Passport JWT, deployed as Azure Static Web Apps managed functions.
- **Claude connector**: `@modelcontextprotocol/sdk` + our own OAuth 2.1 server, deployed as a separate Azure Function App (`api/mcp-function/`).
- **Database**: Supabase (PostgreSQL). The full schema and migrations live in [`resources/db.sql`](resources/db.sql).
- **Services**: Cloudinary (attachments), Nodemailer (emails), GitHub Actions (deploys and the monthly summary schedule).

## Getting started

### Requirements

- Node.js 20 or later
- A Supabase project
- Cloudinary account and SMTP credentials (only for attachments and emails)

### 1. Database

Run [`resources/db.sql`](resources/db.sql) in the Supabase SQL editor. The script is split into numbered parts (`PARTE N`); when updating an existing database, run only the parts added since your last update.

### 2. API environment

Create `api/.env`:

```env
SUPABASE_URL=
SUPABASE_KEY=
JWT_TOKEN=
URL=                     # SPA URL allowed by CORS
URL2=                    # optional second SPA URL
LOCAL_DEV=true           # allows any http://localhost:<port> origin
MAIL_HOST=
MAIL_USER=
MAIL_PASSWORD=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
JOBS_SECRET=             # shared secret for POST /jobs/* (monthly summary); without it the endpoint stays closed
```

### 3. Install and run

```bash
cd api && npm install
cd ../spa && npm install
cd .. && npm install

npm run start:both       # SPA on http://localhost:4200 + API in debug mode
```

## Useful commands

| Where | Command | Description |
| --- | --- | --- |
| root | `npm run start:both` | Run SPA and API together |
| `spa/` | `npm run start` | Dev server on port 4200 |
| `spa/` | `npm run build` | Production build |
| `spa/` | `npm run start-pwa` | Production build served as a PWA |
| `api/` | `npm run start:dev` | API with watch mode |
| `api/` | `npm test` | Unit tests (Jest) |
| `api/` | `npm run lint` | ESLint with auto-fix |
| `api/` | `npm run build` | Compile the API |
| `api/` | `npm run start:azure` | Build and run with the Azure Functions host |

## Deployment

| Workflow | What it does |
| --- | --- |
| `azure-static-web-apps-*.yml` | Builds and deploys the SPA and the API to Azure Static Web Apps. |
| `mcp-function.yml` | Builds the API and deploys the Claude connector to its Function App (`MCP_FUNCTION_APP_NAME` variable, `AZURE_MCP_FUNCTION_PUBLISH_PROFILE` secret). |
| `monthly-summary.yml` | Runs on the 1st at 09:00 (Paraguay) and calls `POST /jobs/monthly-summary` (`API_BASE_URL` and `JOBS_SECRET` secrets). It can be run by hand in dry-run mode. |
| `weekly-reminders.yml` | Runs on Mondays at 08:00 (Paraguay) and calls `POST /jobs/weekly-reminders`, with the same secrets. |
| `year-in-review.yml` | Runs on January 2nd at 09:00 (Paraguay) and calls `POST /jobs/year-in-review` for the previous year, with the same secrets. |

## Project structure

```text
api/src/
  host/          controllers, API request models, guards, MCP HTTP entry point (host/mcp)
  manager/       business logic and models (includes the MCP tools and the OAuth server)
  access/        Supabase data access (contracts + services)
  utility/       enums, injection tokens, helpers (loan, savings, net worth and OAuth helpers)
api/mcp-function/  Azure Functions v4 entry point for the Claude connector
spa/src/app/
  components/    standalone pages and shared inputs
  store/         NgRx Signals stores (useXStore hooks)
  services/      API services and helpers
  models/        API models and enums
spa/src/assets/i18n/   es.json / en.json
resources/db.sql       database schema and migrations
```

## Roadmap

Work is tracked in GitHub issues grouped by epics and phases:

- **Phases 1–4 (done):** net worth foundations, accounts and balances, dashboard MVP, maturities, debts, history chart and financial health indicators.
- **Phase 5 (done):** MyMoney integration: import, category mapping, reconciliation and imported consumption in indicators.
- **Phase 6 (done):** Claude connector: MCP endpoint, OAuth 2.1 server and consent screen, connected apps management (#291), savings, accounts, monthly summary and shared balances tools (#300), rate limits and call logs (#292), and plain-language texts with help tips and a glossary (#301).
- **Phase 7 (done):** planning and forecasting: cash flow forecast (#307), assets (#308), frozen funds (#316), budgets (#309), debt payoff planner (#310), recurring expenses (#312), weekly reminders (#311), year in review (#313) and their Claude tools (#314).
