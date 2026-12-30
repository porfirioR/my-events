import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TextComponent } from '../inputs/text/text.component';

/** Términos del glosario: cada uno tiene term, definition y example en glossary.terms.<id> */
export const GLOSSARY_TERMS = [
  'netWorth', 'availability', 'owedToYou', 'debts', 'cushion', 'savingsRate', 'debtRate', 'spendingVsTransfer',
  'earnings', 'annualRate', 'cda', 'mutualFund', 'rotatingSavings', 'paymentPlan', 'reviewPayments',
  'property', 'depreciation', 'cashFlowForecast', 'frozenFunds', 'budget', 'avalanche', 'snowball',
] as const;

export type GlossaryTerm = typeof GLOSSARY_TERMS[number];

// "¿Qué significa?" (#301): las palabras de la app explicadas en una línea, con un ejemplo en guaraníes.
@Component({
  selector: 'app-glossary',
  templateUrl: './glossary.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterModule, ReactiveFormsModule, TranslateModule, TextComponent],
})
export class GlossaryComponent {
  private readonly translate = inject(TranslateService);

  protected readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly search = toSignal(this.searchControl.valueChanges, { initialValue: '' });
  private readonly language = toSignal(this.translate.onLangChange);

  protected readonly terms = computed(() => {
    this.language();
    const query = this.normalize(this.search());
    return GLOSSARY_TERMS.filter(id => !query || this.normalize(
      `${this.translate.instant(`glossary.terms.${id}.term`)} ${this.translate.instant(`glossary.terms.${id}.definition`)}`
    ).includes(query));
  });

  private normalize(value: string): string {
    return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }
}
