import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core'
import { takeUntilDestroyed } from '@angular/core/rxjs-interop'
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms'
import { ActivatedRoute, Router, RouterModule } from '@angular/router'
import { TranslateModule, TranslateService } from '@ngx-translate/core'  // ← Agregar TranslateService
import { LoginFormGroup } from '../../models/forms'
import { LoginUserApiRequest } from '../../models/api'
import { AlertService, UserApiService } from '../../services'
import { useAuthStore } from '../../store'
import { TextComponent } from '../inputs/text/text.component'
import { LanguageSelectorComponent } from "../language-selector/language-selector.component";
import { PasswordRules } from '../../constants'

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterModule,
    ReactiveFormsModule,
    TranslateModule,
    TextComponent,
    LanguageSelectorComponent
  ]
})
export class LoginComponent {
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private userApiService = inject(UserApiService);
  private alertService = inject(AlertService);
  private authStore = useAuthStore();
  private translate = inject(TranslateService);
  
  protected isLoading = this.authStore.loginLoading;
  protected loginError = this.authStore.error;

  protected formGroup: FormGroup<LoginFormGroup>

  constructor() {
    this.formGroup = new FormGroup<LoginFormGroup>({
      email: new FormControl(null, [Validators.required, Validators.email]),
      password: new FormControl(null, [Validators.required, Validators.minLength(PasswordRules.minLength), Validators.maxLength(PasswordRules.maxLength)])
    })
  }

  protected loginUser = (): void => {
    if (this.formGroup.invalid) {
      return;
    }
    this.authStore.loginStart();
    const request: LoginUserApiRequest = new LoginUserApiRequest(
      this.formGroup.value.email!,
      this.formGroup.value.password!
    );
    this.userApiService.loginUser(request).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (user) => {
        this.authStore.loginSuccess(user.id, user.token, user.email, user.name, user.surname, user.userCollaboratorId, user.isEmailVerified);

        if (!user.isEmailVerified) {
          this.alertService.showError(
            this.translate.instant('messages.verifyEmailToAccess')
          );
          this.router.navigate(['/verify-email-pending']);
        } else {
          this.alertService.showSuccess(
            this.translate.instant('messages.welcomeBack', { email: user.email })
          );
          this.router.navigateByUrl(this.safeReturnUrl());
        }
      },
      error: () => {
        this.authStore.loginFailure(
          this.translate.instant('messages.loginFailed')
        );
      },
    });
  };

  // Solo rutas de la propia app: "//otro-sitio" o "https://..." serían una redirección abierta
  private safeReturnUrl = (): string => {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    return returnUrl && /^\/(?![/\\])/.test(returnUrl) ? returnUrl : '/';
  };
}