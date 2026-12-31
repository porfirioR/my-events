// Gastos recurrentes detectados en los movimientos importados de MyMoney (#312): suscripciones, servicios,
// cuotas de gimnasio… lo que se paga todos los meses sin que el usuario tenga que cargarlo.
//
// Regla: los movimientos de consumo se agrupan por categoría + descripción normalizada (sin números,
// tildes ni signos). Un grupo es recurrente si en al menos 3 de los últimos 4 meses aparece un pago con
// monto parecido (hasta 15 % del monto habitual) y en esos meses hay a lo sumo 2 movimientos del grupo
// (así quedan afuera los gastos sueltos y frecuentes como comida o combustible). El día del mes no es
// una condición: en la práctica los servicios se pagan cuando se puede; se muestra el día habitual.

export interface RecurringMovement {
  // 'YYYY-MM-DD'
  date: string;
  amount: number;
  categoryExternalId: string;
  note: string;
}

export interface RecurringIncrease {
  percentage: number;
  previousAmount: number;
  // 'YYYY-MM' del pago anterior
  previousMonth: string;
}

export interface RecurringCandidate {
  key: string;
  categoryExternalId: string;
  // Nombre sugerido: la descripción del último pago sin números de cuota ni comprobante ('' si no tiene)
  note: string;
  averageAmount: number;
  lastAmount: number;
  // 'YYYY-MM-DD'
  lastDate: string;
  usualDay: number;
  // Meses 'YYYY-MM' (de los últimos 6) en que se pagó
  monthsSeen: string[];
  increase: RecurringIncrease | null;
}

// Meses que se miran para decidir y cuántos tienen que tener el pago
export const RECURRING_WINDOW_MONTHS = 4;
export const RECURRING_MIN_MONTHS = 3;
// Meses que se muestran como historial
export const RECURRING_HISTORY_MONTHS = 6;
const AMOUNT_TOLERANCE = 0.15;
const MAX_PER_MONTH = 2;
// Desde cuánto se avisa que el monto subió
const INCREASE_THRESHOLD = 0.05;

export class RecurringExpenseHelper {
  // Descripción sin números (comprobantes, fechas), tildes ni signos, en minúsculas
  static normalize(note: string): string {
    return (note ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[0-9]+/g, ' ')
      .replace(/[^a-zñ ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // "seguro 10/10" → "Seguro": sin números (cuotas, comprobantes) y con mayúscula inicial
  static suggestedName(note: string): string {
    const clean = (note ?? '').replace(/[#nº°]*\s*\d+([/.\-]\d+)*/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s\-/.,]+|[\s\-/.,]+$/g, '').trim();
    return clean ? clean.charAt(0).toLocaleUpperCase('es') + clean.slice(1) : '';
  }

  static key(categoryExternalId: string, note: string): string {
    return `${categoryExternalId}|${RecurringExpenseHelper.normalize(note)}`;
  }

  // Los últimos count meses 'YYYY-MM' que terminan en lastMonth (incluido)
  static monthsUntil(lastMonth: string, count: number): string[] {
    const [year, month] = lastMonth.split('-').map(Number);
    return Array.from({ length: count }, (_, index) => {
      const date = new Date(Date.UTC(year, month - count + index, 1));
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    });
  }

  // movements: solo consumo. lastMonth: mes del último movimiento importado
  static detect(movements: RecurringMovement[], lastMonth: string): RecurringCandidate[] {
    const history = RecurringExpenseHelper.monthsUntil(lastMonth, RECURRING_HISTORY_MONTHS);
    const window = new Set(history.slice(-RECURRING_WINDOW_MONTHS));
    const groups = new Map<string, RecurringMovement[]>();
    movements
      .filter(m => m.amount > 0 && history.includes(m.date.slice(0, 7)))
      .forEach(m => {
        const key = RecurringExpenseHelper.key(m.categoryExternalId, m.note);
        groups.set(key, [...(groups.get(key) ?? []), m]);
      });

    const result: RecurringCandidate[] = [];
    groups.forEach((group, key) => {
      const candidate = RecurringExpenseHelper.evaluate(key, group, history, window);
      if (candidate) result.push(candidate);
    });
    return result.sort((a, b) => b.averageAmount - a.averageAmount || a.key.localeCompare(b.key));
  }

  private static evaluate(key: string, group: RecurringMovement[], history: string[], window: Set<string>): RecurringCandidate | null {
    const byMonth = new Map<string, RecurringMovement[]>();
    group.forEach(m => byMonth.set(m.date.slice(0, 7), [...(byMonth.get(m.date.slice(0, 7)) ?? []), m]));
    // Meses con pocos movimientos del grupo: los únicos que pueden ser "el pago del mes"
    const regular = [...byMonth.entries()].filter(([, list]) => list.length <= MAX_PER_MONTH);
    if (regular.length === 0) return null;
    const reference = RecurringExpenseHelper.median(regular.flatMap(([, list]) => list.map(m => m.amount)));

    // Por mes, el pago más parecido al monto habitual si está dentro de la tolerancia
    const hits = history
      .map(month => {
        const list = byMonth.get(month);
        if (!list || list.length > MAX_PER_MONTH) return null;
        const best = [...list].sort((a, b) => Math.abs(a.amount - reference) - Math.abs(b.amount - reference))[0];
        return Math.abs(best.amount - reference) <= reference * AMOUNT_TOLERANCE ? { month, movement: best } : null;
      })
      .filter((hit): hit is { month: string; movement: RecurringMovement } => hit !== null);

    if (hits.filter(hit => window.has(hit.month)).length < RECURRING_MIN_MONTHS) return null;

    const last = hits[hits.length - 1];
    const previous = hits.length > 1 ? hits[hits.length - 2] : null;
    const increase = previous && last.movement.amount > previous.movement.amount * (1 + INCREASE_THRESHOLD)
      ? {
        percentage: Math.round((last.movement.amount / previous.movement.amount - 1) * 100),
        previousAmount: Math.round(previous.movement.amount),
        previousMonth: previous.month,
      }
      : null;

    return {
      key,
      categoryExternalId: last.movement.categoryExternalId,
      note: RecurringExpenseHelper.suggestedName(last.movement.note),
      averageAmount: Math.round(hits.reduce((sum, hit) => sum + hit.movement.amount, 0) / hits.length),
      lastAmount: Math.round(last.movement.amount),
      lastDate: last.movement.date,
      usualDay: Math.round(RecurringExpenseHelper.median(hits.map(hit => Number(hit.movement.date.slice(8, 10))))),
      monthsSeen: hits.map(hit => hit.month),
      increase,
    };
  }

  private static median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  }
}
