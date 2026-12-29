import { Inject, Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { UserManagerService } from './user-manager.service';
import { DashboardManagerService } from './dashboard-manager.service';
import { CurrencyCodes, McpDashboardFormatter, SharedBalancesData } from './mcp-dashboard.formatter';
import { TransactionManagerService } from './transaction.manager.service';
import { TravelManagerService } from './travel-manager.service';
import { IConfigurationAccessService } from '../../access/contract/configurations';
import { DASHBOARD_TOKENS, SAVINGS_TOKENS, TRANSACTION_TOKENS, TRAVEL_TOKENS } from '../../utility/constants/injection-tokens.const';

export interface McpUser {
  id: number;
  email: string;
}

// Todas las tools son de solo lectura y solo ven los datos del usuario del token
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

// Los montos van en la moneda indicada (código ISO), sin separadores; PYG no tiene decimales
// Los gastos compartidos (transactions) no guardan moneda: la app los muestra en guaraníes
const SHARED_EXPENSES_CURRENCY_ID = 4;

const AMOUNTS_NOTE = 'Montos agrupados por moneda (código ISO, ej. PYG, USD); nunca se suman monedas distintas.';

// Servidor MCP del conector de Claude (#214). Sin estado: cada pedido arma su servidor con el usuario del token,
// porque Azure Functions no garantiza que el siguiente pedido caiga en la misma instancia.
// Respuestas en JSON (sin SSE): el adaptador de Azure Functions junta la respuesta entera antes de enviarla.
@Injectable()
export class McpManagerService {
  constructor(
    private readonly userManagerService: UserManagerService,
    @Inject(DASHBOARD_TOKENS.MANAGER_SERVICE)
    private readonly dashboardManagerService: DashboardManagerService,
    @Inject(SAVINGS_TOKENS.CONFIGURATION_ACCESS_SERVICE)
    private readonly configurationAccessService: IConfigurationAccessService,
    @Inject(TRANSACTION_TOKENS.MANAGER_SERVICE)
    private readonly transactionManagerService: TransactionManagerService,
    @Inject(TRAVEL_TOKENS.MANAGER_SERVICE)
    private readonly travelManagerService: TravelManagerService,
  ) {}

  public handle = async (user: McpUser, request: Request, parsedBody: unknown): Promise<Response> => {
    // Sin sesión no hay stream de notificaciones (GET) ni sesión que cerrar (DELETE). El SDK igual abriría un SSE
    // que nunca termina y la Function quedaría colgada hasta el timeout: la especificación permite responder 405.
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }

    const server = this.createServer(user);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request, { parsedBody });
    } finally {
      await server.close();
    }
  };

  private createServer = (user: McpUser): McpServer => {
    const server = new McpServer({ name: 'my-events', version: '1.2.0' });

    server.registerTool(
      'whoami',
      {
        title: 'Usuario conectado',
        description: 'Devuelve el nombre y el email del usuario de my-events conectado. Útil para confirmar con qué cuenta se está consultando.',
        annotations: READ_ONLY,
      },
      async () => {
        const model = await this.userManagerService.getUserByEmail(user.email);
        return this.result({ name: [model.name, model.surname].filter(Boolean).join(' '), email: model.email });
      },
    );

    // ==================== PATRIMONIO (#235) ====================

    server.registerTool(
      'get_net_worth',
      {
        title: 'Patrimonio actual',
        description: [
          'Patrimonio actual del usuario: activos (cuentas, ahorros, préstamos otorgados y bienes como auto o casa) menos deudas (préstamos recibidos).',
          'Incluye el total por liquidez (immediate = disponible hoy, days = se rescata en días, locked = bloqueado hasta su vencimiento, receivable = lo que le deben, property = bienes como auto o casa: valen pero no son plata disponible),',
          'por tipo y el detalle por entidad financiera. Los saldos de cuentas son los últimos cargados (lastBalanceDate).',
          'frozen / frozenItems = plata retenida en un banco o cooperativa intervenida: no suma al total ni cuenta como disponible porque no se puede usar, y no se sabe cuándo se libera.',
          AMOUNTS_NOTE,
          'Ejemplos: "¿cuánto tengo líquido?", "¿cuál es mi patrimonio?", "¿cuánta plata tengo en el banco X?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [model, codes] = await Promise.all([this.dashboardManagerService.getNetWorth(user.id, McpDashboardFormatter.today()), this.getCurrencyCodes()]);
        return this.result(McpDashboardFormatter.netWorth(model, codes));
      },
    );

    server.registerTool(
      'get_net_worth_history',
      {
        title: 'Evolución del patrimonio',
        description: [
          'Evolución del patrimonio mes a mes (total, activos, deudas y líquido), hasta el mes actual.',
          'Antes de firstBalanceMonth no hay saldos de cuentas cargados, así que esos meses no son comparables.',
          AMOUNTS_NOTE,
          'Ejemplos: "¿cómo creció mi patrimonio este año?", "¿cuánto más tengo que hace 6 meses?".',
        ].join(' '),
        inputSchema: {
          months: z.number().int().min(1).max(36).optional().describe('Cantidad de meses hasta el actual (1 a 36; por defecto 12).'),
        },
        annotations: READ_ONLY,
      },
      async ({ months }) => {
        const [model, codes] = await Promise.all([
          this.dashboardManagerService.getNetWorthHistory(user.id, McpDashboardFormatter.today(), months),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpDashboardFormatter.netWorthHistory(model, codes));
      },
    );

    server.registerTool(
      'get_upcoming_maturities',
      {
        title: 'Próximos vencimientos',
        description: [
          'Lo que vence o se cobra en los próximos 12 meses: ahorros que vencen (savings_maturity), cobros de ruedas (rotating_payout),',
          'cuotas a cobrar de préstamos otorgados (lent_collection) y préstamos propios que terminan (loan_end, libera la cuota; no es plata que entra).',
          'Sin month devuelve solo los meses con eventos; overdue son cobros atrasados.',
          AMOUNTS_NOTE,
          'Ejemplos: "¿qué vence este mes?", "¿cuándo cobro mi plazo fijo?", "¿qué plata me entra en marzo?".',
        ].join(' '),
        inputSchema: {
          month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().describe('Mes puntual en formato YYYY-MM, dentro de los próximos 12 meses.'),
        },
        annotations: READ_ONLY,
      },
      async ({ month }) => {
        const [model, codes] = await Promise.all([
          this.dashboardManagerService.getMaturityCalendar(user.id, McpDashboardFormatter.today()),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpDashboardFormatter.maturities(model, codes, month));
      },
    );

    server.registerTool(
      'get_debts',
      {
        title: 'Deudas y préstamos',
        description: [
          'Préstamos recibidos (borrowed: lo que el usuario debe) y otorgados (lent: lo que le deben), con saldo, cuotas restantes,',
          'próximo vencimiento y atrasos. totals.monthlyCommitted es la suma de las próximas cuotas de lo que debe.',
          AMOUNTS_NOTE,
          'Ejemplos: "¿cuánto debo?", "¿quién me debe plata?", "¿tengo cuotas atrasadas?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [model, codes] = await Promise.all([
          this.dashboardManagerService.getDebtsOverview(user.id, McpDashboardFormatter.today()),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpDashboardFormatter.debts(model, codes));
      },
    );

    server.registerTool(
      'get_financial_health',
      {
        title: 'Salud financiera',
        description: [
          'Indicadores de salud financiera del mes actual (solo guaraníes): meses de colchón (líquido inmediato / gasto esencial mensual),',
          '% de ahorro sobre el ingreso neto y % del ingreso comprometido en cuotas de deudas.',
          'Cada indicador trae status good / warning / bad según los umbrales del usuario (null si falta un dato para calcularlo).',
          'source = imported: ingreso y gasto promediados de los últimos 6 meses importados de MyMoney; manual: cargados en el perfil.',
          'Ejemplos: "¿cómo está mi salud financiera?", "¿cuántos meses aguanto sin ingresos?", "¿cuánto ahorro por mes?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [model, codes] = await Promise.all([
          this.dashboardManagerService.getFinancialHealth(user.id, McpDashboardFormatter.today()),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpDashboardFormatter.financialHealth(model, codes));
      },
    );

    // ==================== AHORROS, CUENTAS, GASTOS Y COMPARTIDOS (#300) ====================

    server.registerTool(
      'get_savings_goals',
      {
        title: 'Metas de ahorro',
        description: [
          'Metas de ahorro del usuario con lo ahorrado, la meta, el % de avance, la próxima cuota, cuotas atrasadas, el vencimiento (maturityDate),',
          'la tasa anual, los intereses estimados (estimatedYield) y, si ya se cobró, el cobro con el rendimiento real (payout.actualYield) y la cuenta donde se acreditó.',
          'type: fixed/ascending/descending/random_installments = cuotas (fijas, crecientes, decrecientes, al azar); free_form = aportes libres;',
          'scheduled = ahorro programado; fixed_deposit = plazo fijo; cda = certificado de depósito de ahorro; mutual_fund = fondo mutuo; rotating = rueda.',
          'status: active, paused, completed (pagado, todavía no cobrado), withdrawn (ya cobrado), cancelled. totals suma solo lo que todavía tiene plata.',
          AMOUNTS_NOTE,
          'Ejemplos: "¿cómo van mis ahorros?", "¿cuánto me falta para la meta del auto?", "¿qué ahorros tengo atrasados?", "¿cuánto gané con el CDA que cobré?".',
        ].join(' '),
        inputSchema: {
          status: z.enum(['active', 'completed', 'all']).optional()
            .describe('active (por defecto): en curso y pausadas; completed: terminadas o cobradas; all: todas, también las canceladas.'),
        },
        annotations: READ_ONLY,
      },
      async ({ status }) => {
        const [model, codes] = await Promise.all([
          this.dashboardManagerService.getSavingsOverview(user.id, McpDashboardFormatter.today()),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpDashboardFormatter.savingsGoals(model, codes, status ?? 'active'));
      },
    );

    server.registerTool(
      'get_accounts',
      {
        title: 'Cuentas y saldos',
        description: [
          'Cuentas activas del usuario (checking = cuenta corriente, savings_account = caja de ahorro, cash = efectivo) con su entidad, moneda y último saldo cargado.',
          'Los saldos se cargan a mano una vez por mes: balanceMonth es el mes del último saldo y monthsSinceUpdate cuántos meses pasaron (0 = al día; null = nunca se cargó).',
          'Si outdatedCount > 0, sugerí actualizar esas cuentas desde la app (Cuentas → Actualizar saldos).',
          AMOUNTS_NOTE,
          'Ejemplos: "¿cuánto tengo en cada cuenta?", "¿qué cuentas no actualicé?", "¿cuánta plata tengo en efectivo?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [model, codes] = await Promise.all([
          this.dashboardManagerService.getAccountsOverview(user.id, McpDashboardFormatter.today()),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpDashboardFormatter.accounts(model, codes));
      },
    );

    server.registerTool(
      'get_monthly_summary',
      {
        title: 'Resumen de gastos del mes',
        description: [
          'Ingresos y gastos de un mes según lo importado de MyMoney (solo guaraníes), con la misma clasificación que los indicadores de salud:',
          'income = ingreso habitual (extraordinaryIncome aparte, ej. aguinaldo); consumption = gasto bruto; netConsumption = gasto menos reintegros;',
          'essentialExpense / nonEssentialExpense; savingsContributions = aportes a ahorros (ahorro nuevo); movedSavings = aportes con plata que solo cambió de lugar;',
          'otherTransfersOut = otras transferencias (cuotas de préstamos, pases entre cuentas): no son gasto.',
          'topCategories: las 10 categorías de MyMoney con más gasto y su % del consumo. Compara con el mes anterior y con el promedio de hasta 6 meses previos.',
          'isComplete = false si el mes no terminó o el último import no llega a fin de mes: avisá que los números pueden estar incompletos. movementCount 0 = no hay datos importados de ese mes.',
          'Ejemplos: "¿cuánto gasté en noviembre y en qué?", "¿gasté más que el mes pasado?", "¿cuánto ahorré este mes?", "¿en qué se me va la plata?".',
        ].join(' '),
        inputSchema: {
          month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional()
            .describe('Mes en formato YYYY-MM. Por defecto, el último mes terminado con movimientos importados.'),
        },
        annotations: READ_ONLY,
      },
      async ({ month }) => {
        const [model, codes] = await Promise.all([
          this.dashboardManagerService.getMonthlyCashflow(user.id, McpDashboardFormatter.today(), month),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpDashboardFormatter.monthlySummary(model, codes));
      },
    );

    server.registerTool(
      'get_shared_balances',
      {
        title: 'Gastos compartidos',
        description: [
          'Lo que el usuario y sus colaboradores se deben por gastos compartidos (direction: owes_you = te debe, you_owe = le debés),',
          'y en cada viaje activo el saldo del usuario por moneda (yourBalance positivo = le deben) con los pagos que faltan para quedar a mano (settlements).',
          'Solo aparecen colaboradores con saldo distinto de cero. Los gastos compartidos fuera de viajes no guardan moneda: la app los muestra en guaraníes.',
          'No son préstamos: para préstamos usá get_debts.',
          'Ejemplos: "¿quién me debe plata?", "¿cuánto le debo a Juan?", "¿cómo quedan las cuentas del viaje?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [data, codes] = await Promise.all([this.getSharedBalances(user.id), this.getCurrencyCodes()]);
        return this.result(McpDashboardFormatter.sharedBalances(data, codes));
      },
    );

    // ==================== PROMPTS ====================

    server.registerPrompt(
      'revision_mensual',
      {
        title: 'Revisión mensual de mis finanzas',
        description: 'Arma una revisión del mes con patrimonio, salud financiera, gastos, ahorros y lo que vence el mes que viene.',
        argsSchema: {
          month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().describe('Mes a revisar en formato YYYY-MM (por defecto, el último mes importado).'),
        },
      },
      ({ month }) => ({
        messages: [{
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: [
              `Hacé una revisión de mis finanzas ${month ? `de ${month}` : 'del último mes'} con my-events, en español y en lenguaje simple (sin jerga contable).`,
              `1. Gastos del mes con get_monthly_summary${month ? ` (month: ${month})` : ''}: ingreso, gasto, en qué se fue la plata y comparación con el mes anterior y el promedio. Si isComplete es false, avisá.`,
              '2. Patrimonio con get_net_worth y get_net_worth_history (3 meses): cuánto tengo, cuánto está disponible hoy y cómo viene.',
              '3. Indicadores con get_financial_health: explicá cada uno en una frase y qué mejorar si alguno está en warning o bad.',
              '4. Ahorros con get_savings_goals: avance y cuotas atrasadas.',
              '5. Lo que vence o hay que pagar el mes que viene con get_upcoming_maturities y get_debts.',
              '6. Pendientes: cuentas desactualizadas (get_accounts) y quién me debe (get_shared_balances).',
              'Cerrá con 3 acciones concretas para el próximo mes. Mostrá los montos con separador de miles y su moneda; nunca sumes monedas distintas.',
            ].join('\n'),
          },
        }],
      }),
    );

    return server;
  };

  // Saldos con colaboradores (gastos compartidos) y, en cada viaje activo, lo del usuario por moneda
  private getSharedBalances = async (userId: number): Promise<SharedBalancesData> => {
    const [balances, travels] = await Promise.all([
      this.transactionManagerService.getAllBalances(userId),
      this.travelManagerService.getActiveTravels(userId),
    ]);

    const travelBalances = await Promise.all(travels.map(async travel => {
      const [members, byCurrency] = await Promise.all([
        this.travelManagerService.getTravelMembers(travel.id, userId),
        this.travelManagerService.getTravelBalancesByCurrency(travel.id, userId),
      ]);
      const me = members.find(m => m.memberUserId === userId);
      return {
        name: travel.name,
        balances: me ? byCurrency
          .map(currency => ({
            currencyId: currency.currencyId,
            yourBalance: Number(currency.detailedBalances.find(d => d.memberId === me.id)?.balance ?? 0),
            settlements: (currency.simplifiedBalances.find(s => s.memberId === me.id)?.settlements ?? [])
              .map(s => ({ otherMemberName: s.otherMemberName, amount: Number(s.amount), direction: s.direction })),
          }))
          .filter(b => b.yourBalance !== 0 || b.settlements.length > 0) : [],
      };
    }));

    return {
      collaboratorsCurrencyId: SHARED_EXPENSES_CURRENCY_ID,
      collaborators: balances.map(b => ({
        name: [b.collaboratorInfo?.name, b.collaboratorInfo?.surname].filter(Boolean).join(' '),
        userOwes: Number(b.userOwes),
        collaboratorOwes: Number(b.collaboratorOwes),
        netBalance: Number(b.netBalance),
      })),
      travels: travelBalances.filter(t => t.balances.length > 0),
    };
  };

  private getCurrencyCodes = async (): Promise<CurrencyCodes> => {
    const currencies = await this.configurationAccessService.getCurrencies();
    return new Map(currencies.map(c => [c.id, c.currencyCode]));
  };

  // JSON compacto en el texto (lo que lee el modelo) y el mismo objeto como structuredContent
  private result = (data: object) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(data) }],
    structuredContent: data as Record<string, unknown>,
  });
}
