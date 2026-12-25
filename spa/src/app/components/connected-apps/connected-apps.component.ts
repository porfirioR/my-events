import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { environment } from '../../../environments/environment';
import { OAuthConnectionApiModel } from '../../models/api/oauth';
import { AlertService, FormatterHelperService } from '../../services';
import { OAuthApiService } from '../../services/api/oauth-api.service';
import { ConfirmDialogComponent, ConfirmDialogResult } from '../confirm-dialog/confirm-dialog.component';
import { TextComponent } from '../inputs/text/text.component';

// Aplicaciones conectadas (#291): las conexiones del conector de Claude que siguen activas y botón para
// revocarlas. Revocar corta el acceso al instante: el MCP comprueba la conexión en cada llamada.
@Component({
  selector: 'app-connected-apps',
  templateUrl: './connected-apps.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterModule, ReactiveFormsModule, TranslateModule, ConfirmDialogComponent, TextComponent],
})
export class ConnectedAppsComponent implements OnInit {
  @ViewChild(ConfirmDialogComponent) private confirmDialog!: ConfirmDialogComponent;

  private readonly destroyRef = inject(DestroyRef);
  private readonly oauthApiService = inject(OAuthApiService);
  private readonly alertService = inject(AlertService);
  private readonly translate = inject(TranslateService);
  private readonly formatterService = inject(FormatterHelperService);

  protected readonly connections = signal<OAuthConnectionApiModel[] | null>(null);
  protected readonly loadError = signal(false);
  protected readonly revokingId = signal<number | null>(null);
  protected readonly mcpUrl = environment.mcpUrl;
  // Solo lectura: app-text necesita un control para mostrar el valor
  protected readonly mcpUrlControl = new FormControl(environment.mcpUrl, { nonNullable: true });
  protected readonly copied = signal(false);

  private pendingRevoke: OAuthConnectionApiModel | null = null;

  ngOnInit(): void {
    this.load();
  }

  protected load = (): void => {
    this.loadError.set(false);
    this.oauthApiService.getConnections().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: connections => this.connections.set(connections),
      error: () => this.loadError.set(true),
    });
  };

  protected askRevoke = (connection: OAuthConnectionApiModel): void => {
    this.pendingRevoke = connection;
    this.confirmDialog.open({
      title: this.translate.instant('connectedApps.revokeTitle'),
      message: this.translate.instant('connectedApps.revokeMessage', { app: this.translate.instant(this.appLabel(connection)) }),
      confirmLabel: this.translate.instant('connectedApps.revoke'),
      type: 'warning',
    });
  };

  protected onConfirmResult = (result: ConfirmDialogResult): void => {
    const connection = this.pendingRevoke;
    this.pendingRevoke = null;
    if (!result.confirmed || !connection) return;

    this.revokingId.set(connection.id);
    this.oauthApiService.revokeConnection(connection.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.revokingId.set(null);
        this.connections.update(list => (list ?? []).filter(c => c.id !== connection.id));
        this.alertService.showSuccess(this.translate.instant('connectedApps.revoked'));
      },
      // El interceptor ya mostró el error; se recarga por si la conexión ya no estaba
      error: () => {
        this.revokingId.set(null);
        this.load();
      },
    });
  };

  protected copyMcpUrl = (): void => {
    navigator.clipboard?.writeText(this.mcpUrl).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    });
  };

  // Qué app es, por el host al que vuelve: Claude Code abre un puerto local; la web, el escritorio y el
  // celular vuelven a claude.ai
  protected appLabel = (connection: OAuthConnectionApiModel): string => {
    if (connection.redirectHost === 'localhost' || connection.redirectHost === '127.0.0.1') return 'connectedApps.claudeCode';
    if (connection.redirectHost === 'claude.ai' || connection.redirectHost.endsWith('.claude.ai')) return 'connectedApps.claudeWeb';
    return 'connectedApps.otherApp';
  };

  protected appIcon = (connection: OAuthConnectionApiModel): string =>
    this.appLabel(connection) === 'connectedApps.claudeCode' ? 'fa-terminal' : 'fa-comments';

  protected connectedOn = (connection: OAuthConnectionApiModel): string =>
    this.formatterService.getFormattedDate(new Date(connection.dateCreated), true);

  protected lastUsed = (connection: OAuthConnectionApiModel): string | null =>
    connection.lastUsedAt ? this.formatterService.getFormattedDate(new Date(connection.lastUsedAt)) : null;
}
