import { ChangeDetectionStrategy, Component, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { DateInputComponent } from '../inputs/date-input/date-input.component';
import { localToday } from '../../store/local-today';

export interface FrozenFundsModalData {
  name: string;
  // null = todavía no está retenida (se va a marcar); con fecha = está retenida (se va a liberar)
  frozenSince: string | null;
}

// Marca o libera la plata retenida en un banco o cooperativa intervenida (#316)
@Component({
  selector: 'app-frozen-funds-modal',
  templateUrl: './frozen-funds-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TranslateModule, DateInputComponent],
})
export class FrozenFundsModalComponent {
  // Fecha desde la que queda retenida, o null para liberarla
  public confirmed = output<string | null>();

  protected visible = signal(false);
  protected data = signal<FrozenFundsModalData | null>(null);
  protected today = localToday();
  protected form = new FormGroup({
    frozenSince: new FormControl<string | null>(null, [Validators.required]),
  });

  public open(data: FrozenFundsModalData): void {
    this.data.set(data);
    this.form.reset({ frozenSince: this.today });
    this.visible.set(true);
  }

  protected close(): void {
    this.visible.set(false);
    this.data.set(null);
  }

  // Una fecha futura no tiene sentido: todavía no está retenida
  protected isFuture = (): boolean => (this.form.controls.frozenSince.value ?? '') > this.today;

  protected submit(event?: Event): void {
    event?.preventDefault();
    const data = this.data();
    if (!data) return;
    if (data.frozenSince === null) {
      if (this.form.invalid || this.isFuture()) { this.form.markAllAsTouched(); return; }
      this.confirmed.emit(this.form.controls.frozenSince.value);
    } else {
      this.confirmed.emit(null);
    }
    this.close();
  }
}
