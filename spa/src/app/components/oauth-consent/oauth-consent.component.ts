import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { OAuthConsentApiModel, OAuthConsentDecisionApiRequest } from '../../models/api/oauth';
import { OAuthApiService } from '../../services/api/oauth-api.service';

// Pantalla de consentimiento del conector de Claude (#236). Llega desde /authorize del servidor OAuth con
// client_id, redirect_uri, code_challenge, state...; Permitir emite el código y vuelve al cliente.
// "Aplicaciones conectadas" y revocar quedan para #291.
@Component({
  selector: 'app-oauth-consent',
  templateUrl: './oauth-consent.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslateModule],
})
export class OAuthConsentComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly oauthApiService = inject(OAuthApiService);

  // La query tal cual vino de /authorize: el API la vuelve a validar al decidir
  private readonly query = this.buildQuery();

  protected readonly consent = signal<OAuthConsentApiModel | null>(null);
  protected readonly invalid = signal(false);
  protected readonly deciding = signal(false);

  ngOnInit(): void {
    this.oauthApiService.getConsent(this.query).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: consent => this.consent.set(consent),
      error: () => this.invalid.set(true),
    });
  }

  protected decide = (approved: boolean): void => {
    this.deciding.set(true);
    this.oauthApiService.decideConsent(new OAuthConsentDecisionApiRequest(this.query, approved))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // Sale de la app: vuelve a Claude (o a Claude Code en localhost) con el código
        next: ({ redirectUrl }) => window.location.assign(redirectUrl),
        error: () => {
          this.deciding.set(false);
          this.invalid.set(true);
        },
      });
  };

  private buildQuery(): string {
    const params = new URLSearchParams();
    const queryParams = this.route.snapshot.queryParamMap;
    queryParams.keys.forEach(key => params.set(key, queryParams.get(key) ?? ''));
    return params.toString();
  }
}
