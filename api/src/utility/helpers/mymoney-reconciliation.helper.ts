import { MyMoneyMovementTypeEnum } from '../enums';

// Conciliación de las transferencias importadas de MyMoney con las cuotas de my-events (#233).
// Sin base de datos, para poder probarlo: el manager carga los datos y aplica lo que se decide acá.

export type ReconciliationTargetKind = 'savings' | 'loan';

// Ahorro o préstamo al que apunta un movimiento (por patrón de descripción o por su categoría)
export interface ReconciliationTarget {
  kind: ReconciliationTargetKind;
  id: number;
  name: string;
  // Tipo de movimiento que paga una cuota: aporte a un ahorro o cuota de un préstamo recibido son
  // gastos; el cobro de un préstamo otorgado es un ingreso. El otro sentido (cobro de un ahorro,
  // desembolso) no es una cuota y no se concilia.
  installmentMovementType: MyMoneyMovementTypeEnum;
}

export interface ReconciliationInstallment {
  id: number;
  targetKind: ReconciliationTargetKind;
  targetId: number;
  number: number;
  amount: number;
  // 'YYYY-MM-DD'
  dueDate: string | null;
  // 1 Pending, 2 Paid, 3 Skipped
  statusId: number;
  paidDate: string | null;
}

export interface InstallmentRef {
  kind: ReconciliationTargetKind;
  id: number;
}

export interface ReconciliationMovement {
  id: number;
  date: string;
  movementType: MyMoneyMovementTypeEnum;
  amount: number;
  note: string;
  target: ReconciliationTarget | null;
  // Cuotas con las que ya está conciliado (vacío = sin conciliar)
  linkedInstallments: InstallmentRef[];
  // El usuario dijo que no corresponde a ninguna cuota: no se le propone nada
  ignored?: boolean;
}

export type ReconciliationStatus =
  // Ya conciliado
  | 'reconciled'
  // Cuota(s) encontrada(s) y pagada(s) en los dos lados: falta solo conciliar
  | 'matched'
  // Cuota(s) encontrada(s) pero pendiente(s) en my-events: pagado en MyMoney y no en my-events
  | 'paidOnlyInMyMoney'
  // Va a un ahorro o préstamo pero no se encontró la cuota
  | 'unmatched'
  // El ahorro no tiene cuotas (aportes libres, p. ej. un fondo mutuo): no hay nada que conciliar
  | 'noInstallments'
  // El usuario la marcó como "No corresponde": no paga ninguna cuota
  | 'ignored';

export interface ReconciliationRow {
  movement: ReconciliationMovement;
  target: ReconciliationTarget;
  // Casi siempre una; un aporte mensual puede pagar varias (Ña 10 septiembre = cuotas 8 a 11)
  installments: ReconciliationInstallment[];
  status: ReconciliationStatus;
  // Número de cuota leído de la descripción ("Aho3 4/12" → 4)
  noteNumber: number | null;
  // La suma de las cuotas no es el monto del movimiento
  amountDiffers: boolean;
  // La cuota del número de la descripción vence muy lejos del movimiento: la numeración de MyMoney y
  // la de my-events no coinciden (p. ej. el ahorro se cargó con otra fecha de inicio)
  dateDiffers: boolean;
}

export interface ReconciliationReport {
  rows: ReconciliationRow[];
  // Pagadas en my-events dentro del período sin movimiento de MyMoney que las pague
  paidOnlyInMyEvents: ReconciliationInstallment[];
  // Vencen en el período y no están pagadas en ningún lado
  pendingInBoth: ReconciliationInstallment[];
}

export interface ReconciliationInput {
  // Período del reporte ('YYYY-MM-DD', inclusive)
  from: string;
  to: string;
  // Movimientos del período y también de los meses vecinos: las cuotas que pagan esos se descuentan
  // de las diferencias (una cuota que vence el 9/9 puede estar pagada por el movimiento del 3/8)
  movements: ReconciliationMovement[];
  // Todos los ahorros y préstamos a los que apunta algún patrón o categoría
  targets: ReconciliationTarget[];
  // Todas las cuotas de esos destinos
  installments: ReconciliationInstallment[];
  // Cuotas ya conciliadas con algún movimiento (también de fuera del período)
  linkedInstallmentKeys: Set<string>;
}

// ==================== COBROS DE AHORROS (#286) ====================
// Un retiro de MyMoney (ingreso que apunta a un ahorro) se concilia con el cobro del ahorro en my-events.

export type PayoutStatus =
  // Ya conciliado con el cobro
  | 'reconciled'
  // El ahorro se cobró en my-events el mismo monto, a 3 días o menos: falta solo conciliar
  | 'matched'
  // El ahorro se cobró en my-events cerca de la fecha pero por otro monto, o el mismo monto en otra fecha
  | 'differs'
  // Cobrado en MyMoney y no en my-events: el retiro cubre todo lo ahorrado ("Registrar cobro")
  | 'notPaidOut'
  // Retiro parcial (menos de lo ahorrado, o el ahorro ya se concilió con otro retiro): solo informativo
  | 'partial';

export interface PayoutGoal {
  id: number;
  name: string;
  // 1 Active, 2 Completed, 3 Paused, 4 Cancelled, 5 Withdrawn
  statusId: number;
  currentAmount: number;
  payoutDate: string | null;
  payoutAmount: number | null;
}

export interface PayoutWithdrawal {
  id: number;
  date: string;
  amount: number;
  note: string;
  // Ahorro al que apunta (patrón o categoría)
  goalId: number;
  // Ahorro con cuyo cobro ya está conciliado
  linkedGoalId: number | null;
}

export interface PayoutRow {
  withdrawal: PayoutWithdrawal;
  goal: PayoutGoal;
  status: PayoutStatus;
}

export interface PayoutReport {
  rows: PayoutRow[];
  // Ahorros cobrados en my-events dentro del período sin retiro de MyMoney que los concilie
  payoutsWithoutWithdrawal: PayoutGoal[];
}

export interface PayoutInput {
  from: string;
  to: string;
  // Retiros del período y de los meses vecinos (los vecinos solo descuentan cobros)
  withdrawals: PayoutWithdrawal[];
  // Ahorros a los que apunta algún patrón o categoría
  goals: PayoutGoal[];
  // Ahorros ya conciliados con algún retiro (también de fuera del período)
  linkedGoalIds: Set<number>;
}

// Entre el retiro en MyMoney y el cobro en my-events
const PAYOUT_MAX_DAYS = 3;
const GOAL_CANCELLED = 4;
const GOAL_WITHDRAWN = 5;

const PAID = 2;
const SKIPPED = 3;
// Sin número en la descripción, la cuota se busca por fecha: hasta 25 días entre el vencimiento
// (o el pago, si ya está pagada) y el movimiento
const MAX_DAYS_APART = 25;
// Con número, más de 40 días entre el vencimiento y el movimiento se marca como diferencia de fecha
const MAX_DAYS_FOR_NUMBER = 40;
// Un aporte agrupa a lo sumo estas cuotas seguidas
const MAX_GROUP_SIZE = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

export const installmentKey = (kind: ReconciliationTargetKind, id: number): string => `${kind}:${id}`;

export class MyMoneyReconciliationHelper {
  // "Aho3 4/12" → 4; "Ña 10 septiembre" → null. El número tiene que estar al final.
  static installmentNumberFromNote(note: string): number | null {
    const match = /(\d+)\s*\/\s*(\d+)\s*$/.exec(note.trim());
    if (!match) return null;
    const number = +match[1];
    return number > 0 && number <= +match[2] ? number : null;
  }

  static reconcile(input: ReconciliationInput): ReconciliationReport {
    const installmentsByTarget = new Map<string, ReconciliationInstallment[]>();
    const installmentByKey = new Map<string, ReconciliationInstallment>();
    input.installments.forEach(installment => {
      const targetKey = installmentKey(installment.targetKind, installment.targetId);
      installmentsByTarget.set(targetKey, [...(installmentsByTarget.get(targetKey) ?? []), installment]);
      installmentByKey.set(installmentKey(installment.targetKind, installment.id), installment);
    });
    installmentsByTarget.forEach(list => list.sort((a, b) => a.number - b.number));

    // Las cuotas ya conciliadas no se vuelven a proponer; las propuestas tampoco se repiten
    const taken = new Set(input.linkedInstallmentKeys);
    const isFree = (i: ReconciliationInstallment): boolean => i.statusId !== SKIPPED && !taken.has(installmentKey(i.targetKind, i.id));
    const rows = new Map<number, ReconciliationRow>();
    const targetInstallments = (m: ReconciliationMovement): ReconciliationInstallment[] =>
      installmentsByTarget.get(installmentKey(m.target!.kind, m.target!.id)) ?? [];

    const candidates = input.movements
      .filter(m => m.target && m.movementType === m.target.installmentMovementType)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

    // 1. Lo ya conciliado
    candidates.filter(m => m.linkedInstallments.length > 0).forEach(movement => {
      const installments = movement.linkedInstallments
        .map(ref => installmentByKey.get(installmentKey(ref.kind, ref.id)))
        .filter((i): i is ReconciliationInstallment => !!i);
      rows.set(movement.id, this.row(movement, installments, 'reconciled'));
    });

    // 1b. Lo que el usuario marcó como "No corresponde"
    candidates.filter(m => m.ignored && m.linkedInstallments.length === 0).forEach(movement => {
      rows.set(movement.id, this.row(movement, [], 'ignored'));
    });

    const pending = candidates.filter(m => m.linkedInstallments.length === 0 && !m.ignored);

    // 2. Ahorros sin cuotas: aportes libres
    pending.filter(m => targetInstallments(m).length === 0).forEach(movement => {
      rows.set(movement.id, this.row(movement, [], 'noInstallments'));
    });

    // 3. Con número de cuota en la descripción: esa cuota y ninguna otra
    pending.filter(m => !rows.has(m.id)).forEach(movement => {
      const number = this.installmentNumberFromNote(movement.note);
      if (number === null) return;
      const installment = targetInstallments(movement).find(i => i.number === number && isFree(i));
      this.propose(rows, taken, movement, installment ? [installment] : []);
    });

    // 4. Sin número: por fecha y monto
    pending.filter(m => !rows.has(m.id)).forEach(movement => {
      const free = targetInstallments(movement).filter(isFree);
      const near = (i: ReconciliationInstallment): number | null => {
        const date = i.statusId === PAID ? (i.paidDate ?? i.dueDate) : i.dueDate;
        if (!date) return null;
        const days = this.daysApart(date, movement.date);
        return days <= MAX_DAYS_APART ? days : null;
      };
      const byDistance = (list: ReconciliationInstallment[]): ReconciliationInstallment[] =>
        list.filter(i => near(i) !== null).sort((a, b) => near(a)! - near(b)! || a.number - b.number);

      // a. Una cuota del mismo monto cerca de la fecha
      const exact = byDistance(free.filter(i => i.amount === movement.amount))[0];
      // b. Varias cuotas que suman el monto (un aporte mensual que paga varias cuotas): primero las pagadas
      //    juntas en my-events, aunque los números salteen (Ña 10 diciembre = cuotas 17, 18, 28 y 39);
      //    después las ya pagadas seguidas cerca de la fecha; si no alcanza, también pendientes sin vencimiento
      const group = exact
        ? null
        : this.findPaidBatch(free, movement)
          ?? this.findGroup(free, movement.amount, i => i.statusId === PAID && near(i) !== null)
          ?? this.findGroup(free, movement.amount, i => near(i) !== null || (i.statusId !== PAID && !i.dueDate));
      // c. La cuota más cercana aunque el monto no coincida
      const closest = exact || group ? null : byDistance(free)[0];

      this.propose(rows, taken, movement, exact ? [exact] : group ?? (closest ? [closest] : []));
    });

    const inPeriod = (date: string | null): boolean => !!date && date >= input.from && date <= input.to;
    const targetKeys = new Set(input.targets.map(t => installmentKey(t.kind, t.id)));
    const ownInstallments = input.installments.filter(i => targetKeys.has(installmentKey(i.targetKind, i.targetId)));

    return {
      // Los movimientos de los meses vecinos solo sirven para no contar sus cuotas como diferencias
      rows: [...rows.values()].filter(r => inPeriod(r.movement.date)).sort((a, b) => a.movement.date.localeCompare(b.movement.date) || a.movement.id - b.movement.id),
      // Por vencimiento (si tiene): una cuota marcada pagada tarde o de a varias juntas pertenece al mes
      // en que vence, que es donde está su movimiento de MyMoney
      paidOnlyInMyEvents: ownInstallments
        .filter(i => i.statusId === PAID && inPeriod(i.dueDate ?? i.paidDate) && !taken.has(installmentKey(i.targetKind, i.id)))
        .sort(this.byDate),
      pendingInBoth: ownInstallments
        .filter(i => i.statusId !== PAID && i.statusId !== SKIPPED && inPeriod(i.dueDate) && !taken.has(installmentKey(i.targetKind, i.id)))
        .sort(this.byDate),
    };
  }

  // Cada retiro con el cobro de su ahorro. Un ahorro se cobra una sola vez: el primer retiro que lo toma
  // (por fecha) se queda con él y los siguientes son parciales.
  static reconcilePayouts(input: PayoutInput): PayoutReport {
    const goalById = new Map(input.goals.map(goal => [goal.id, goal]));
    const taken = new Set(input.linkedGoalIds);
    const rows: PayoutRow[] = [];
    const withdrawals = [...input.withdrawals].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

    // 1. Lo ya conciliado
    withdrawals.filter(w => w.linkedGoalId !== null).forEach(withdrawal => {
      const goal = goalById.get(withdrawal.linkedGoalId!);
      if (goal) rows.push({ withdrawal, goal, status: 'reconciled' });
    });

    // 2. El resto
    withdrawals.filter(w => w.linkedGoalId === null).forEach(withdrawal => {
      const goal = goalById.get(withdrawal.goalId);
      if (!goal) return;
      const status = this.payoutStatus(withdrawal, goal, taken.has(goal.id));
      if (status === 'matched' || status === 'differs' || status === 'notPaidOut') taken.add(goal.id);
      rows.push({ withdrawal, goal, status });
    });

    const inPeriod = (date: string | null): boolean => !!date && date >= input.from && date <= input.to;
    return {
      rows: rows
        .filter(row => inPeriod(row.withdrawal.date))
        .sort((a, b) => a.withdrawal.date.localeCompare(b.withdrawal.date) || a.withdrawal.id - b.withdrawal.id),
      payoutsWithoutWithdrawal: input.goals
        .filter(goal => inPeriod(goal.payoutDate) && !taken.has(goal.id))
        .sort((a, b) => a.payoutDate!.localeCompare(b.payoutDate!) || a.id - b.id),
    };
  }

  private static payoutStatus(withdrawal: PayoutWithdrawal, goal: PayoutGoal, goalTaken: boolean): PayoutStatus {
    if (goalTaken) return 'partial';
    if (goal.payoutDate) {
      const days = this.daysApart(goal.payoutDate, withdrawal.date);
      const sameAmount = goal.payoutAmount === withdrawal.amount;
      if (days <= PAYOUT_MAX_DAYS) return sameAmount ? 'matched' : 'differs';
      // El mismo monto un poco más lejos todavía es el cobro (cargado con otra fecha)
      return sameAmount && days <= MAX_DAYS_FOR_NUMBER ? 'differs' : 'partial';
    }
    // Cobrado sin fecha (datos viejos): se puede conciliar, pero no se puede comparar la fecha
    if (goal.statusId === GOAL_WITHDRAWN) return 'differs';
    if (goal.statusId === GOAL_CANCELLED) return 'partial';
    // Sin cobro en my-events: si el retiro cubre lo ahorrado (el retiro trae además el rendimiento)
    // es el cobro; si no, un retiro parcial
    return goal.currentAmount > 0 && withdrawal.amount >= goal.currentAmount ? 'notPaidOut' : 'partial';
  }

  // Cuotas pagadas en my-events el mismo día que, juntas, suman exactamente el monto: de los días de pago
  // cerca del movimiento, el más cercano que cumpla. Los números pueden saltear (ahorros donde se elige
  // qué cuotas pagar cada mes).
  private static findPaidBatch(free: ReconciliationInstallment[], movement: ReconciliationMovement): ReconciliationInstallment[] | null {
    const byPaidDate = new Map<string, ReconciliationInstallment[]>();
    free
      .filter(i => i.statusId === PAID && !!i.paidDate && this.daysApart(i.paidDate, movement.date) <= MAX_DAYS_APART)
      .forEach(i => byPaidDate.set(i.paidDate!, [...(byPaidDate.get(i.paidDate!) ?? []), i]));
    const batch = [...byPaidDate.entries()]
      .sort(([a], [b]) => this.daysApart(a, movement.date) - this.daysApart(b, movement.date) || a.localeCompare(b))
      .map(([, list]) => list)
      .find(list => list.length > 1 && list.reduce((sum, i) => sum + i.amount, 0) === movement.amount);
    return batch ?? null;
  }

  // Primer tramo de cuotas con números seguidos que cumplen la condición y suman exactamente el monto
  private static findGroup(
    free: ReconciliationInstallment[],
    amount: number,
    eligible: (i: ReconciliationInstallment) => boolean,
  ): ReconciliationInstallment[] | null {
    const list = free.filter(eligible);
    for (let start = 0; start < list.length; start++) {
      let sum = 0;
      for (let end = start; end < list.length && end - start < MAX_GROUP_SIZE; end++) {
        if (end > start && list[end].number !== list[end - 1].number + 1) break;
        sum += list[end].amount;
        if (sum === amount && end > start) return list.slice(start, end + 1);
        if (sum >= amount) break;
      }
    }
    return null;
  }

  private static propose(
    rows: Map<number, ReconciliationRow>,
    taken: Set<string>,
    movement: ReconciliationMovement,
    installments: ReconciliationInstallment[],
  ): void {
    if (!installments.length) {
      rows.set(movement.id, this.row(movement, [], 'unmatched'));
      return;
    }
    installments.forEach(i => taken.add(installmentKey(i.targetKind, i.id)));
    const allPaid = installments.every(i => i.statusId === PAID);
    rows.set(movement.id, this.row(movement, installments, allPaid ? 'matched' : 'paidOnlyInMyMoney'));
  }

  private static row(
    movement: ReconciliationMovement,
    installments: ReconciliationInstallment[],
    status: ReconciliationStatus,
  ): ReconciliationRow {
    const noteNumber = this.installmentNumberFromNote(movement.note);
    const single = installments.length === 1 ? installments[0] : null;
    return {
      movement,
      target: movement.target!,
      installments,
      status,
      noteNumber,
      amountDiffers: installments.length > 0 && installments.reduce((sum, i) => sum + i.amount, 0) !== movement.amount,
      dateDiffers: noteNumber !== null && !!single?.dueDate && this.daysApart(single.dueDate, movement.date) > MAX_DAYS_FOR_NUMBER,
    };
  }

  private static byDate = (a: ReconciliationInstallment, b: ReconciliationInstallment): number =>
    (a.dueDate ?? a.paidDate ?? '').localeCompare(b.dueDate ?? b.paidDate ?? '') || a.targetId - b.targetId || a.number - b.number;

  private static daysApart(a: string, b: string): number {
    return Math.abs(this.time(a) - this.time(b)) / DAY_MS;
  }

  private static time(date: string): number {
    const [year, month, day] = date.slice(0, 10).split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  }
}
