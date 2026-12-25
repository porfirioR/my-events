import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

type HelpTipPosition = 'top' | 'bottom' | 'left' | 'right';

/**
 * Ícono (i) con una explicación corta. Se abre con hover, con foco de teclado
 * o con un toque (mobile), y se cierra al salir del foco o con Escape.
 */
@Component({
  selector: 'app-help-tip',
  templateUrl: './help-tip.component.html',
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HelpTipComponent {
  /** Clave de traducción del texto de ayuda */
  public readonly text = input.required<string>();
  public readonly position = input<HelpTipPosition>('top');

  protected readonly isOpen = signal(false);

  protected toggle(event: Event): void {
    // Dentro de un botón o enlace, el toque solo abre la ayuda
    event.preventDefault();
    event.stopPropagation();
    this.isOpen.update(open => !open);
  }

  protected close(): void {
    this.isOpen.set(false);
  }
}
