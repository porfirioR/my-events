import { ChangeDetectionStrategy, Component, ElementRef, input, signal, viewChild } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

type HelpTipPosition = 'top' | 'bottom';

interface HelpTipBubble {
  top: number;
  left: number;
  width: number;
  above: boolean;
}

const MAX_WIDTH = 256;
const MARGIN = 8;
let nextId = 0;

/**
 * Ícono (i) con una explicación corta. Se abre con hover, con foco de teclado o con un toque (mobile), y se
 * cierra al salir, al perder el foco, con Escape o al hacer scroll. El globito solo existe mientras está
 * abierto y va en posición fija recortada a la pantalla: nunca ensancha la página en mobile (#305).
 */
@Component({
  selector: 'app-help-tip',
  templateUrl: './help-tip.component.html',
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:scroll)': 'hide()', '(window:resize)': 'hide()' },
})
export class HelpTipComponent {
  /** Clave de traducción del texto de ayuda */
  public readonly text = input.required<string>();
  public readonly position = input<HelpTipPosition>('top');

  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');
  protected readonly bubble = signal<HelpTipBubble | null>(null);
  protected readonly id = `help-tip-${nextId++}`;

  protected show(): void {
    const rect = this.button().nativeElement.getBoundingClientRect();
    const width = Math.min(MAX_WIDTH, window.innerWidth - MARGIN * 2);
    const left = Math.min(Math.max(rect.left + rect.width / 2 - width / 2, MARGIN), window.innerWidth - width - MARGIN);
    // Arriba solo si hay lugar; si no, abajo
    const above = this.position() === 'top' && rect.top > 120;
    this.bubble.set({ top: above ? rect.top - MARGIN : rect.bottom + MARGIN, left, width, above });
  }

  // En mobile el toque ya abrió con el foco: el click solo evita que se active el botón o enlace que lo contiene
  protected onClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.show();
  }

  protected hide(): void {
    this.bubble.set(null);
  }
}
