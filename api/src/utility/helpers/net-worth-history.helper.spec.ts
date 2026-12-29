import { NetWorthHistoryHelper, NetWorthHistoryInput } from './net-worth-history.helper';

const PYG = 4;
const USD = 2;

const emptyInput = (overrides: Partial<NetWorthHistoryInput> = {}): NetWorthHistoryInput => ({
  months: ['2026-09', '2026-10', '2026-11'],
  today: '2026-11-15',
  accounts: [],
  snapshots: [],
  savings: [],
  deposits: [],
  loans: [],
  paidInstallments: [],
  ...overrides,
});

const pointsOf = (input: NetWorthHistoryInput, currencyId = PYG) =>
  NetWorthHistoryHelper.build(input).find(c => c.currencyId === currencyId)?.points ?? [];

describe('NetWorthHistoryHelper', () => {
  describe('lastMonths', () => {
    it('devuelve los últimos meses terminando en el de today, cruzando el año', () => {
      expect(NetWorthHistoryHelper.lastMonths('2027-02-10', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    });
  });

  describe('cuentas', () => {
    it('usa el último snapshot cargado hasta cada mes y no suma antes del primero', () => {
      const points = pointsOf(emptyInput({
        accounts: [{ id: 1, name: 'Itaú', institutionId: 2, currencyId: PYG }],
        snapshots: [{ accountId: 1, snapshotDate: '2026-10-01', balance: 1000 }],
      }));
      expect(points.map(p => [p.month, p.total, p.liquid])).toEqual([
        ['2026-09', 0, 0],
        ['2026-10', 1000, 1000],
        ['2026-11', 1000, 1000], // noviembre sin cargar: se repite el último saldo
      ]);
    });
  });

  describe('ahorros', () => {
    it('suma depósitos menos retiros hasta el fin de cada mes', () => {
      const points = pointsOf(emptyInput({
        savings: [{ id: 1, name: 'Meta', institutionId: null, currencyId: PYG, progressionTypeId: 5, statusId: 1, payoutDate: null }],
        deposits: [
          { savingsGoalId: 1, date: '2026-09-30', amount: 500, movementType: 1 },
          { savingsGoalId: 1, date: '2026-10-01', amount: 300, movementType: 1 },
          { savingsGoalId: 1, date: '2026-11-10', amount: 200, movementType: 2 },
        ],
      }));
      expect(points.map(p => p.total)).toEqual([500, 800, 600]);
      // FreeForm es liquidez inmediata
      expect(points.map(p => p.liquid)).toEqual([500, 800, 600]);
    });

    it('el mes actual se corta hoy: un depósito futuro del mes no suma', () => {
      const points = pointsOf(emptyInput({
        savings: [{ id: 1, name: 'Meta', institutionId: null, currencyId: PYG, progressionTypeId: 5, statusId: 1, payoutDate: null }],
        deposits: [
          { savingsGoalId: 1, date: '2026-11-01', amount: 100, movementType: 1 },
          { savingsGoalId: 1, date: '2026-11-20', amount: 100, movementType: 1 },
        ],
      }));
      expect(points.at(-1)!.total).toBe(100);
    });

    it('un ahorro bloqueado suma al patrimonio pero no al líquido', () => {
      const points = pointsOf(emptyInput({
        savings: [{ id: 1, name: 'CDA', institutionId: 2, currencyId: PYG, progressionTypeId: 8, statusId: 1, payoutDate: null }],
        deposits: [{ savingsGoalId: 1, date: '2026-09-01', amount: 1000, movementType: 1 }],
      }));
      expect(points[0].total).toBe(1000);
      expect(points[0].liquid).toBe(0);
    });

    it('un ahorro cobrado suma hasta el cobro y uno cancelado nunca suma', () => {
      const points = pointsOf(emptyInput({
        savings: [
          { id: 1, name: 'Cobrado', institutionId: null, currencyId: PYG, progressionTypeId: 1, statusId: 5, payoutDate: '2026-10-15' },
          { id: 2, name: 'Cancelado', institutionId: null, currencyId: PYG, progressionTypeId: 1, statusId: 4, payoutDate: null },
        ],
        deposits: [
          { savingsGoalId: 1, date: '2026-09-01', amount: 700, movementType: 1 },
          { savingsGoalId: 2, date: '2026-09-01', amount: 900, movementType: 1 },
        ],
      }));
      expect(points.map(p => p.total)).toEqual([700, 0, 0]);
    });
  });

  describe('préstamos', () => {
    it('la deuda aparece desde el inicio y baja con el capital de las cuotas pagadas', () => {
      const points = pointsOf(emptyInput({
        loans: [{ id: 1, name: 'Ueno', institutionId: 1, currencyId: PYG, direction: 1, statusId: 1, principalAmount: 1200, startDate: '2026-10-05' }],
        paidInstallments: [{ loanId: 1, paidDate: '2026-11-05', principalAmount: 100 }],
      }));
      expect(points.map(p => [p.liabilities, p.total])).toEqual([[0, 0], [1200, -1200], [1100, -1100]]);
    });

    it('un préstamo otorgado es activo (a cobrar), no deuda ni líquido', () => {
      const points = pointsOf(emptyInput({
        loans: [{ id: 1, name: 'Kati', institutionId: 1, currencyId: PYG, direction: 2, statusId: 2, principalAmount: 500, startDate: '2026-10-02' }],
        paidInstallments: [{ loanId: 1, paidDate: '2026-11-06', principalAmount: 250 }],
      }));
      expect(points.map(p => [p.assets, p.liabilities, p.liquid])).toEqual([[0, 0, 0], [500, 0, 0], [250, 0, 0]]);
    });
  });

  it('separa las monedas y completa con 0 los meses sin datos de esa moneda', () => {
    const result = NetWorthHistoryHelper.build(emptyInput({
      accounts: [
        { id: 1, name: 'Gs', institutionId: 2, currencyId: PYG },
        { id: 2, name: 'USD', institutionId: 2, currencyId: USD },
      ],
      snapshots: [
        { accountId: 1, snapshotDate: '2026-09-01', balance: 1000 },
        { accountId: 2, snapshotDate: '2026-11-01', balance: 50 },
      ],
    }));
    expect(result.map(c => c.currencyId)).toEqual([USD, PYG]);
    expect(result.find(c => c.currencyId === USD)!.points.map(p => p.total)).toEqual([0, 0, 50]);
    expect(result.find(c => c.currencyId === PYG)!.points.map(p => p.total)).toEqual([1000, 1000, 1000]);
  });
});

describe('NetWorthHistoryHelper with assets (#308)', () => {
  const car = {
    id: 9,
    name: 'Auto',
    currencyId: PYG,
    purchaseDate: '2026-10-10',
    purchasePrice: 1200,
    valuationMethod: 2,
    currentValue: null,
    annualDepreciationPercentage: 10,
    soldDate: null as string | null,
  };

  it('counts the asset from the purchase, with its value at each month, outside of the liquid money', () => {
    const points = pointsOf(emptyInput({ assets: [car] }));
    expect(points.map(p => [p.month, p.total, p.liquid])).toEqual([
      ['2026-09', 0, 0],
      // fin de octubre: menos de un mes desde la compra
      ['2026-10', 1200, 0],
      // hoy (15/11): un mes completo → 1200 × 0,9^(1/12)
      ['2026-11', Math.round(1200 * Math.pow(0.9, 1 / 12)), 0],
    ]);
  });

  it('stops counting it once sold', () => {
    const points = pointsOf(emptyInput({ assets: [{ ...car, soldDate: '2026-11-01' }] }));
    expect(points.map(p => p.total)).toEqual([0, 1200, 0]);
  });
});

describe('NetWorthHistoryHelper with frozen funds (#316)', () => {
  it('stops counting a frozen account from the month it was frozen', () => {
    const points = pointsOf(emptyInput({
      accounts: [{ id: 1, name: 'Caja', institutionId: 1, currencyId: PYG, frozenSince: '2026-10-20' }],
      snapshots: [{ accountId: 1, snapshotDate: '2026-09-01', balance: 1000 }],
    }));
    expect(points.map(p => [p.month, p.total, p.liquid])).toEqual([
      ['2026-09', 1000, 1000],
      ['2026-10', 0, 0], // al cierre de octubre ya estaba retenida
      ['2026-11', 0, 0],
    ]);
  });

  it('stops counting frozen savings from the month they were frozen', () => {
    const points = pointsOf(emptyInput({
      savings: [{ id: 1, name: 'Fondo', institutionId: 1, currencyId: PYG, progressionTypeId: 9, statusId: 1, payoutDate: null, frozenSince: '2026-11-01' }],
      deposits: [{ savingsGoalId: 1, date: '2026-09-05', amount: 500, movementType: 1 }],
    }));
    expect(points.map(p => p.total)).toEqual([500, 500, 0]);
  });
});
