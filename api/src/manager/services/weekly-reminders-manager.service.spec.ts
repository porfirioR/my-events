import { WeeklyRemindersManagerService } from './weekly-reminders-manager.service';
import { DebtsLoanModel, DebtsOverviewModel } from '../models/dashboard/debts-overview.model';
import { MaturityCalendarModel, MaturityEventModel, MaturityMonthModel } from '../models/dashboard/maturity-calendar.model';
import { MaturityEventType } from '../../utility/enums';

// Avisos de la semana para el conector de Claude (#314): lo mismo que el email, sin filtrar lo ya avisado

const TODAY = '2027-01-04';

describe('WeeklyRemindersManagerService.getReminders', () => {
  const dashboard = {
    getDebtsOverview: jest.fn().mockResolvedValue(new DebtsOverviewModel(
      [
        // Cuota de la semana y una atrasada
        new DebtsLoanModel(32, 'Préstamo auto', 7, 'Banco Uno', 'Banco Uno', 4, 4000000, 6, '2027-01-05', 500000, '2027-06-05', 1, 500000),
        // Próxima cuota fuera de la semana y sin atrasos: no se avisa
        new DebtsLoanModel(33, 'Tarjeta', 7, 'Banco Uno', 'Banco Uno', 4, 1000000, 5, '2027-01-20', 200000, '2027-05-20', 0, 0),
      ],
      [],
      [],
    )),
    getMaturityCalendar: jest.fn().mockResolvedValue(new MaturityCalendarModel(
      [new MaturityMonthModel('2027-01', [], [
        new MaturityEventModel(MaturityEventType.SavingsMaturity, '2027-01-08', 4, 3000000, 50, 'CDA', 7, 'Banco Uno', null, null),
        new MaturityEventModel(MaturityEventType.SavingsMaturity, '2027-01-20', 4, 1000000, 51, 'Plazo fijo', 7, 'Banco Uno', null, null),
      ])],
      [new MaturityEventModel(MaturityEventType.SavingsMaturity, '2026-12-20', 4, 2000000, 52, 'Ahorro vencido', 7, 'Banco Uno', null, null)],
    )),
    getCashFlowForecast: jest.fn().mockResolvedValue({ currencyId: 4, months: [], balanceDate: '2026-11-20' }),
  };
  const budget = { getSummary: jest.fn().mockResolvedValue({ categories: [] }) };
  const accounts = { getAll: jest.fn().mockResolvedValue([{ id: 31, isActive: true }]) };
  const sentReminders = { getKeys: jest.fn().mockResolvedValue(['loan:32:2027-01-05']), record: jest.fn() };
  const mail = { sendHtmlEmail: jest.fn() };

  const service = new WeeklyRemindersManagerService(
    {} as never,
    mail as never,
    { get: jest.fn() } as never,
    dashboard as never,
    budget as never,
    accounts as never,
    sentReminders as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('devuelve la semana y lo atrasado aunque ya se haya avisado por email, sin leer ni escribir sentreminders', async () => {
    const data = await service.getReminders(10, TODAY);

    expect(data).toMatchObject({ from: '2027-01-04', to: '2027-01-10' });
    expect(data.installments.map(i => i.name)).toEqual(['Préstamo auto']);
    expect(data.installments[0]).toMatchObject({ dueDate: '2027-01-05', overdueCount: 1 });
    expect(data.maturities.map(m => m.name)).toEqual(['CDA']);
    expect(data.overdueMaturities.map(m => m.name)).toEqual(['Ahorro vencido']);
    expect(data.staleBalances).toEqual({ key: 'balances:2027-01', lastUpdate: '2026-11-20' });

    expect(sentReminders.getKeys).not.toHaveBeenCalled();
    expect(sentReminders.record).not.toHaveBeenCalled();
    expect(mail.sendHtmlEmail).not.toHaveBeenCalled();
  });

  it('usa los datos del usuario pedido', async () => {
    await service.getReminders(10, TODAY);

    expect(dashboard.getDebtsOverview).toHaveBeenCalledWith(10, TODAY);
    expect(budget.getSummary).toHaveBeenCalledWith(10, TODAY);
    expect(accounts.getAll).toHaveBeenCalledWith(10);
  });
});
