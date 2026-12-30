import { ChangeDetectionStrategy, Component, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { TextComponent } from '../inputs/text/text.component';
import { BudgetCategoryApiModel } from '../../models/api/budgets';

export interface BudgetEditModalData {
  category: BudgetCategoryApiModel;
  // Mes desde el que aplica, ya formateado para mostrar
  fromMonthLabel: string;
  formatCurrency: (amount: number) => string;
}

// Tope propio de una categoría (#309). amount 0 = sin tope; null = volver a usar el de MyMoney
@Component({
  selector: 'app-budget-edit-modal',
  templateUrl: './budget-edit-modal.component.html',
  styleUrls: ['./budget-edit-modal.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TranslateModule, TextComponent],
})
export class BudgetEditModalComponent {
  public confirmed = output<{ categoryExternalId: string; amount: number | null }>();

  protected visible = signal(false);
  protected data = signal<BudgetEditModalData | null>(null);
  protected form = new FormGroup({
    amount: new FormControl<number | null>(null, [Validators.required, Validators.min(1)]),
  });

  public open(data: BudgetEditModalData): void {
    this.data.set(data);
    this.form.reset({ amount: data.category.amount ?? data.category.suggestion ?? null });
    this.visible.set(true);
  }

  protected close(): void {
    this.visible.set(false);
    this.data.set(null);
  }

  protected useSuggestion(): void {
    const suggestion = this.data()?.category.suggestion;
    if (suggestion) this.form.controls.amount.setValue(suggestion);
  }

  protected submit(event?: Event): void {
    event?.preventDefault();
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.emit(Number(this.form.controls.amount.value));
  }

  // 0 = sin tope aunque MyMoney tenga uno
  protected removeLimit(): void { this.emit(0); }

  // Vuelve a usar el tope que venga de MyMoney
  protected useMyMoney(): void { this.emit(null); }

  private emit(amount: number | null): void {
    const data = this.data();
    if (!data) return;
    this.confirmed.emit({ categoryExternalId: data.category.categoryExternalId, amount });
    this.close();
  }
}
