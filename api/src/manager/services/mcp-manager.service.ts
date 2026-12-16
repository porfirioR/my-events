import { Inject, Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { UserManagerService } from './user-manager.service';
import { DashboardManagerService } from './dashboard-manager.service';
import { CurrencyCodes, McpDashboardFormatter } from './mcp-dashboard.formatter';
import { IConfigurationAccessService } from '../../access/contract/configurations';
import { DASHBOARD_TOKENS, SAVINGS_TOKENS } from '../../utility/constants/injection-tokens.const';

export interface McpUser {
  id: number;
  email: string;
}

// Todas las tools son de solo lectura y solo ven los datos del usuario del token
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

// Los montos van en la moneda indicada (código ISO), sin separadores; PYG no tiene decimales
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
    const server = new McpServer({ name: 'my-events', version: '1.1.0' });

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
          'Patrimonio actual del usuario: activos (cuentas, ahorros, préstamos otorgados) menos deudas (préstamos recibidos).',
          'Incluye el total por liquidez (immediate = disponible hoy, days = se rescata en días, locked = bloqueado hasta su vencimiento, receivable = lo que le deben),',
          'por tipo y el detalle por entidad financiera. Los saldos de cuentas son los últimos cargados (lastBalanceDate).',
          AMOUNTS_NOTE,
          'Ejemplos: "¿cuánto tengo líquido?", "¿cuál es mi patrimonio?", "¿cuánta plata tengo en el banco X?".',
        ].join(' '),
        annotations: READ_ONLY,
      },
      async () => {
        const [model, codes] = await Promise.all([this.dashboardManagerService.getNetWorth(user.id), this.getCurrencyCodes()]);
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

    return server;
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
