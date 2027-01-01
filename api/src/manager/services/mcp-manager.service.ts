import { Inject, Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { UserManagerService } from './user-manager.service';
import { DashboardManagerService } from './dashboard-manager.service';
import { CurrencyCodes, McpDashboardFormatter, SharedBalancesData } from './mcp-dashboard.formatter';
import { TransactionManagerService } from './transaction.manager.service';
import { TravelManagerService } from './travel-manager.service';
import { AssetManagerService } from './asset-manager.service';
import { BudgetManagerService } from './budget-manager.service';
import { LoanManagerService } from './loan-manager.service';
import { RecurringExpenseManagerService } from './recurring-expense-manager.service';
import { WeeklyRemindersManagerService } from './weekly-reminders-manager.service';
import { YearInReviewManagerService } from './year-in-review-manager.service';
import { McpPlanningFormatter } from './mcp-planning.formatter';
import { IConfigurationAccessService } from '../../access/contract/configurations';
import {
  ASSET_TOKENS,
  BUDGET_TOKENS,
  DASHBOARD_TOKENS,
  JOBS_TOKENS,
  LOAN_TOKENS,
  RECURRING_EXPENSE_TOKENS,
  SAVINGS_TOKENS,
  TRANSACTION_TOKENS,
  TRAVEL_TOKENS,
} from '../../utility/constants/injection-tokens.const';

export interface McpUser {
  id: number;
  email: string;
}

// Todas las tools son de solo lectura y solo ven los datos del usuario del token
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

// Los montos van en la moneda indicada (código ISO), sin separadores; PYG no tiene decimales
// Los gastos compartidos (transactions) no guardan moneda: la app los muestra en guaraníes
const SHARED_EXPENSES_CURRENCY_ID = 4;

// Avisos y resumen del año son solo en guaraníes, como el email semanal y la pantalla Tu año
const GUARANI_CURRENCY_ID = 4;

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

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
    @Inject(ASSET_TOKENS.MANAGER_SERVICE)
    private readonly assetManagerService: AssetManagerService,
    @Inject(BUDGET_TOKENS.MANAGER_SERVICE)
    private readonly budgetManagerService: BudgetManagerService,
    @Inject(LOAN_TOKENS.MANAGER_SERVICE)
    private readonly loanManagerService: LoanManagerService,
    @Inject(RECURRING_EXPENSE_TOKENS.MANAGER_SERVICE)
    private readonly recurringExpenseManagerService: RecurringExpenseManagerService,
    @Inject(JOBS_TOKENS.WEEKLY_REMINDERS_MANAGER_SERVICE)
    private readonly weeklyRemindersManagerService: WeeklyRemindersManagerService,
    @Inject(JOBS_TOKENS.YEAR_IN_REVIEW_MANAGER_SERVICE)
    private readonly yearInReviewManagerService: YearInReviewManagerService,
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
    const server = new McpServer({ name: 'my-events', version: '1.3.0' });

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
          month: z.string().regex(MONTH_REGEX).optional().describe('Mes puntual en formato YYYY-MM, dentro de los próximos 12 meses.'),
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
          month: z.string().regex(MONTH_REGEX).optional()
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

    // ==================== PLANIFICACIÓN Y PROYECCIÓN (#314) ====================

    server.registerTool(
      'get_cash_flow_forecast',
      {
        title: 'Proyección de lo disponible',
        description: [
          'Proyección mes a mes de la plata disponible (solo guaraníes), desde el saldo de las cuentas de hoy:',
          'cada mes suma ingresos (income) y entradas (inflows: vencimientos de ahorros, cobros de ruedas y de préstamos otorgados) y resta gastos (spending),',
          'cuotas de préstamos (debtPayments) y aportes a ahorros bloqueados (savingsContributions). closing es lo disponible al cierre del mes.',
          'status por mes según los meses de colchón del usuario (good / warning / bad); firstNegativeMonth = primer mes en que no alcanza.',
          'events explica cada movimiento puntual. source: imported = ingreso y gasto promedio de MyMoney; manual = del perfil; none = solo cuotas y vencimientos.',
          'Si staleBalances es true, el saldo de partida es de un mes anterior: sugerí actualizar los saldos. overdueDebt son cuotas vencidas sin pagar que no se proyectan.',
          'Ejemplos: "¿cuánto voy a tener en marzo?", "¿me alcanza la plata este año?", "¿cuál va a ser mi peor mes?".',
        ].join(' '),
        inputSchema: {
          months: z.number().int().min(1).max(24).optional().describe('Cantidad de meses a proyectar (1 a 24; por defecto 12).'),
        },
        annotations: READ_ONLY,
      },
      async ({ months }) => {
        const [model, codes] = await Promise.all([
          this.dashboardManagerService.getCashFlowForecast(user.id, McpDashboardFormatter.today(), months),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpPlanningFormatter.cashFlowForecast(model, codes));
      },
    );

    server.registerTool(
      'get_assets',
      {
        title: 'Bienes (auto, casa)',
        description: [
          'Bienes no financieros del usuario (vehicle = auto o moto, real_estate = casa, departamento o terreno, other) con su valor de hoy, que suma al patrimonio.',
          'valuation: manual = valor estimado que carga el usuario; depreciation = se deprecia un % anual desde la compra.',
          'valueChange = valor de hoy menos el precio de compra (negativo si perdió valor). sold son los vendidos, que ya no suman.',
          'Valen, pero no son plata disponible: no cuentan para la liquidez ni para la proyección.',
          AMOUNTS_NOTE,
          'Ejemplos: "¿cuánto vale mi auto hoy?", "¿cuánto se depreció?", "¿qué bienes tengo?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [assets, codes] = await Promise.all([this.assetManagerService.getAll(user.id, McpDashboardFormatter.today()), this.getCurrencyCodes()]);
        return this.result(McpPlanningFormatter.assets(assets, codes));
      },
    );

    server.registerTool(
      'get_budgets',
      {
        title: 'Presupuesto del mes',
        description: [
          'Presupuesto por categoría de MyMoney (solo guaraníes): tope del mes (budget), cuánto se gastó (spent), cuánto queda (remaining) y % usado.',
          'status: good = dentro del tope, warning = cerca, bad = se pasó. budgetSource: myEvents = tope cargado en la app; myMoney = el de MyMoney.',
          'suggestedBudget = promedio de los meses anteriores, útil para proponer un tope a las categorías sin presupuesto.',
          'state: inProgress = mes actual (monthProgressPercentage dice cuánto del mes pasó: compará el % gastado con eso);',
          'partial = faltan movimientos de los últimos días; empty = no hay datos importados.',
          'Ejemplos: "¿me pasé del presupuesto en comida?", "¿en qué categorías me estoy pasando?", "¿cuánto me queda para salidas este mes?".',
        ].join(' '),
        inputSchema: {
          month: z.string().regex(MONTH_REGEX).optional().describe('Mes en formato YYYY-MM (por defecto, el actual).'),
        },
        annotations: READ_ONLY,
      },
      async ({ month }) => {
        const [model, codes] = await Promise.all([
          this.budgetManagerService.getSummary(user.id, McpDashboardFormatter.today(), month),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpPlanningFormatter.budgets(model, codes));
      },
    );

    server.registerTool(
      'get_debt_payoff_plan',
      {
        title: 'Plan para salir de deudas',
        description: [
          'Simula cómo terminar de pagar los préstamos que debe el usuario poniendo un monto extra por mes, y compara tres estrategias:',
          'current = como viene pagando (sin extra); avalanche = el extra va primero a la deuda con más interés (paga menos interés);',
          'snowball = el extra va primero a la deuda más chica (cierra deudas antes). Cuando una deuda termina, su cuota se suma al extra.',
          'Por estrategia: debtFreeMonth (mes libre de deudas), totalInterest, interestSaved y monthsSaved contra current, payoffOrder y los primeros meses de pagos.',
          'Es solo una simulación: no cambia nada. excluded son préstamos con cuotas atrasadas o sin cronograma, que no se simulan.',
          'Una moneda por vez (por defecto la de más deuda; currenciesWithDebt dice cuáles hay).',
          'Ejemplos: "¿qué deuda conviene pagar primero?", "si pongo 500.000 más por mes, ¿cuándo termino de pagar?", "¿cuánto ahorro en intereses?".',
        ].join(' '),
        inputSchema: {
          extra: z.number().min(0).optional().describe('Monto extra por mes además de las cuotas (por defecto 0), en la moneda de la simulación.'),
          currency: z.string().regex(/^[A-Z]{3}$/).optional().describe('Código ISO de la moneda a simular, ej. PYG o USD (por defecto, la de más deuda).'),
        },
        annotations: READ_ONLY,
      },
      async ({ extra, currency }) => {
        const codes = await this.getCurrencyCodes();
        const currencyId = currency ? [...codes.entries()].find(([, code]) => code === currency)?.[0] : undefined;
        if (currency && currencyId === undefined) return this.error(`La moneda ${currency} no existe en my-events.`);
        const model = await this.loanManagerService.getPayoffPlan(user.id, McpDashboardFormatter.today(), extra ?? 0, currencyId);
        return this.result(McpPlanningFormatter.debtPayoffPlan(model, codes));
      },
    );

    server.registerTool(
      'get_recurring_expenses',
      {
        title: 'Gastos fijos que se repiten',
        description: [
          'Gastos que se repiten todos los meses (suscripciones, servicios, cuotas de gimnasio, etc.), detectados en lo importado de MyMoney (solo guaraníes):',
          'aparecen en al menos 3 de los últimos 4 meses con montos parecidos. status: confirmed = el usuario lo confirmó; pending = falta que lo revise.',
          'monthlyTotal = lo que suman por mes; incomePercentage = qué parte del ingreso habitual se llevan. increase = el último pago subió respecto del anterior.',
          'Ejemplos: "¿qué gastos fijos tengo?", "¿cuánto se me va en suscripciones?", "¿qué servicio subió de precio?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [model, codes] = await Promise.all([
          this.recurringExpenseManagerService.getSummary(user.id, McpDashboardFormatter.today()),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpPlanningFormatter.recurringExpenses(model, codes));
      },
    );

    server.registerTool(
      'get_reminders',
      {
        title: 'Avisos de la semana',
        description: [
          'Lo mismo que el aviso semanal por email (solo guaraníes), para los próximos 7 días (from / to) más lo atrasado:',
          'installmentsToPay = cuotas de préstamos a pagar; collections = cuotas a cobrar de préstamos otorgados; maturities = ahorros que vencen o ruedas que se cobran;',
          'overdueMaturities = ahorros vencidos sin cobrar; overBudget = categorías que pasaron el tope del mes; forecastAlert = primer mes proyectado en rojo;',
          'staleBalances = saldos de cuentas sin actualizar hace más de un mes. Muestra todo lo pendiente, aunque ya se haya avisado por email.',
          'Si isEmpty es true, no hay nada para avisar.',
          'Ejemplos: "¿qué tengo que pagar esta semana?", "¿tengo algo atrasado?", "¿hay algo que tenga que hacer?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [data, codes] = await Promise.all([
          this.weeklyRemindersManagerService.getReminders(user.id, McpDashboardFormatter.today()),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpPlanningFormatter.reminders(data, GUARANI_CURRENCY_ID, codes));
      },
    );

    server.registerTool(
      'get_year_in_review',
      {
        title: 'Resumen del año',
        description: [
          'Resumen de un año (solo guaraníes), como la pantalla Tu año: patrimonio de diciembre a diciembre con el mejor y el peor mes (netWorth),',
          'aportes, retiros y cobros de ahorros con lo ganado (savings), cuotas pagadas y cuánto bajó la deuda (debts),',
          'gasto total, categorías principales y comparación con el año anterior (spending), y cómo terminaron los indicadores (health).',
          'inProgress = el año todavía no terminó (los números van hasta hoy). netWorth.partial = empezó a cargar saldos durante el año.',
          'Una sección en null significa que no hay datos para ese año.',
          'Ejemplos: "¿cómo me fue en 2026?", "¿cuánto creció mi patrimonio el año pasado?", "¿cuánto gasté en todo el año?".',
        ].join(' '),
        inputSchema: {
          year: z.number().int().min(2000).optional().describe('Año a resumir, ej. 2026 (por defecto, el último año terminado). No acepta años futuros.'),
        },
        annotations: READ_ONLY,
      },
      async ({ year }) => {
        const today = McpDashboardFormatter.today();
        const currentYear = Number(today.substring(0, 4));
        if (year !== undefined && year > currentYear) return this.error(`El año ${year} todavía no empezó: elegí ${currentYear} o uno anterior.`);
        const [result, codes] = await Promise.all([
          this.yearInReviewManagerService.getYearInReview(user.id, year ?? currentYear - 1, today),
          this.getCurrencyCodes(),
        ]);
        return this.result(McpPlanningFormatter.yearInReview(result, GUARANI_CURRENCY_ID, codes));
      },
    );

    // ==================== PROMPTS ====================

    server.registerPrompt(
      'revision_mensual',
      {
        title: 'Revisión mensual de mis finanzas',
        description: 'Arma una revisión del mes con patrimonio, salud financiera, gastos, presupuesto, ahorros, proyección y lo que vence el mes que viene.',
        argsSchema: {
          month: z.string().regex(MONTH_REGEX).optional().describe('Mes a revisar en formato YYYY-MM (por defecto, el último mes importado).'),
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
              `5. Presupuesto con get_budgets${month ? ` (month: ${month})` : ''}: categorías que se pasaron del tope y cuánto.`,
              '6. Lo que viene: get_reminders (esta semana y lo atrasado), get_upcoming_maturities y get_debts para el mes que viene,',
              '   y get_cash_flow_forecast (3 meses) para saber si alcanza la plata; si algún mes queda en rojo, decilo primero.',
              '7. Pendientes: cuentas desactualizadas (get_accounts) y quién me debe (get_shared_balances).',
              'Cerrá con 3 acciones concretas para el próximo mes. Mostrá los montos con separador de miles y su moneda; nunca sumes monedas distintas.',
            ].join('\n'),
          },
        }],
      }),
    );

    server.registerPrompt(
      'resumen_anual',
      {
        title: 'Resumen de mi año',
        description: 'Cuenta cómo te fue en el año: patrimonio, ahorro, deudas, gastos e indicadores, con lo mejor del año y qué mejorar.',
        argsSchema: {
          year: z.string().regex(/^\d{4}$/).optional().describe('Año a resumir, ej. 2026 (por defecto, el último año terminado).'),
        },
      },
      ({ year }) => ({
        messages: [{
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: [
              `Contame cómo me fue en ${year ? `el año ${year}` : 'el último año'} con my-events, en español y en lenguaje simple (sin jerga contable).`,
              `1. Usá get_year_in_review${year ? ` (year: ${year})` : ''}. Si inProgress es true, aclarale que el año todavía no terminó.`,
              '2. Patrimonio: de cuánto a cuánto pasó, el mejor mes y el más flojo. Si partial es true, explicá que empezó a cargar saldos en el año.',
              '3. Ahorro (aportes, cobros y lo ganado), deudas (cuánto pagó y cuánto bajó) y gastos (total, en qué se fue y contra el año anterior).',
              '4. Cómo terminaron los indicadores de salud financiera.',
              'Cerrá con lo mejor del año y 3 metas concretas para el año que viene. Mostrá los montos con separador de miles y su moneda.',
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

  // Error que Claude puede leer y explicar (ej. un año futuro), sin cortar la conversación
  private error = (message: string) => ({
    content: [{ type: 'text' as const, text: message }],
    isError: true,
  });

  // JSON compacto en el texto (lo que lee el modelo) y el mismo objeto como structuredContent
  private result = (data: object) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(data) }],
    structuredContent: data as Record<string, unknown>,
  });
}
