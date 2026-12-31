import { MaturityEventType } from '../enums';
import { ReminderLoan, WeeklyRemindersHelper, WeeklyRemindersInput } from './weekly-reminders.helper';

const loan = (overrides: Partial<ReminderLoan> = {}): ReminderLoan => ({
  key: 'loan:1:2027-01-06',
  name: 'Préstamo banco',
  counterpartName: 'Banco',
  dueDate: '2027-01-06',
  amount: 500_000,
  overdueCount: 0,
  overdueAmount: 0,
  ...overrides,
});

const input = (overrides: Partial<WeeklyRemindersInput> = {}): WeeklyRemindersInput => ({
  from: '2027-01-04',
  to: '2027-01-10',
  language: 'es',
  userName: 'Ana',
  appUrl: 'https://app.example',
  installments: [],
  collections: [],
  maturities: [],
  overdueMaturities: [],
  overBudget: [],
  forecast: null,
  staleBalances: null,
  ...overrides,
});

describe('WeeklyRemindersHelper', () => {
  it('without anything to tell there is no email', () => {
    const selection = WeeklyRemindersHelper.select(input(), new Set());
    expect(WeeklyRemindersHelper.isEmpty(selection.input)).toBe(true);
    expect(selection.keysToRecord).toEqual([]);
  });

  it('tells the installment of the week and records it', () => {
    const selection = WeeklyRemindersHelper.select(input({ installments: [loan()] }), new Set());
    expect(selection.input.installments).toHaveLength(1);
    expect(selection.keysToRecord).toEqual(['loan:1:2027-01-06']);
    expect(WeeklyRemindersHelper.isEmpty(selection.input)).toBe(false);
  });

  it('does not repeat a reminder already sent', () => {
    const selection = WeeklyRemindersHelper.select(input({
      installments: [loan()],
      maturities: [{ key: 'maturity:1:9:2027-01-08', date: '2027-01-08', type: MaturityEventType.SavingsMaturity, name: 'CDA', amount: 1_000_000 }],
      overBudget: [{ key: 'budget:fuel:2027-01', name: 'Combustible', spent: 900_000, budget: 800_000 }],
    }), new Set(['loan:1:2027-01-06', 'maturity:1:9:2027-01-08', 'budget:fuel:2027-01']));
    expect(WeeklyRemindersHelper.isEmpty(selection.input)).toBe(true);
    expect(selection.keysToRecord).toEqual([]);
  });

  it('keeps reminding what is overdue, without recording it', () => {
    const selection = WeeklyRemindersHelper.select(input({
      installments: [loan({ overdueCount: 2, overdueAmount: 1_000_000 })],
      overdueMaturities: [{ key: 'maturity:1:9:2026-12-20', date: '2026-12-20', type: MaturityEventType.SavingsMaturity, name: 'CDA', amount: 1_000_000 }],
    }), new Set(['loan:1:2027-01-06']));
    expect(selection.input.installments).toEqual([expect.objectContaining({ dueDate: null, overdueCount: 2 })]);
    expect(selection.input.overdueMaturities).toHaveLength(1);
    expect(selection.keysToRecord).toEqual([]);
  });

  it('renders every section in the user language', () => {
    const email = WeeklyRemindersHelper.render(input({
      language: 'en',
      installments: [loan()],
      overBudget: [{ key: 'b', name: 'Fuel', spent: 900_000, budget: 800_000 }],
      forecast: { key: 'f', month: '2027-03', closing: -250_000 },
      staleBalances: { key: 's', lastUpdate: null },
    }));
    expect(email.subject).toContain('Your week');
    expect(email.html).toContain('Installments to pay');
    expect(email.html).toContain('Fuel');
    expect(email.html).toContain('Forecast');
    expect(email.html).toContain('You have not entered your account balances yet.');
  });

  it('escapes names written by the user', () => {
    const email = WeeklyRemindersHelper.render(input({ installments: [loan({ name: '<b>Banco</b>' })] }));
    expect(email.html).not.toContain('<b>Banco</b>');
    expect(email.html).toContain('&lt;b&gt;Banco&lt;/b&gt;');
  });
});
