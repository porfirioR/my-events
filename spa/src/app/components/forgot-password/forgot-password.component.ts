import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ForgotPasswordFormGroup } from '../../models/forms';
import { AlertService, UserApiService } from '../../services';
import { ForgotPasswordApiRequest } from '../../models/api';
import { TextComponent } from '../inputs/text/text.component';
import { LanguageSelectorComponent } from '../language-selector/language-selector.component';

@Component({
  selector: 'app-forgot-password',
  templateUrl: './forgot-password.component.html',
  styleUrls: ['./forgot-password.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterModule,
    ReactiveFormsModule,
    TranslateModule,
    TextComponent,
    LanguageSelectorComponent,
  ],
})
export class ForgotPasswordComponent {
  protected formGroup: FormGroup<ForgotPasswordFormGroup>;
  protected showMessage: boolean = false;
  protected isSubmitting = signal<boolean>(false);
  private translate = inject(TranslateService);

  constructor(
    private readonly userApiService: UserApiService,
    private readonly alertService: AlertService,
    private readonly destroyRef: DestroyRef
  ) {
    this.formGroup = new FormGroup<ForgotPasswordFormGroup>({
      email: new FormControl(null, [Validators.required, Validators.email]),
    });
  }

  protected sendCode = (event?: Event): void => {
    event?.preventDefault();
    if (this.formGroup.invalid) {
      return;
    }
    this.isSubmitting.set(true);
    const email = this.formGroup.value.email!;
    this.showMessage = false;
    this.userApiService
      .forgotPassword(new ForgotPasswordApiRequest(email))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          // Mismo mensaje exista o no el email (la API no revela cuál es el caso)
          this.alertService.showSuccess(this.translate.instant('messages.forgotPasswordSent'));
          this.showMessage = true;
          this.isSubmitting.set(false);
        },
        error: () => {
          this.showMessage = false;
          this.isSubmitting.set(false);
          this.alertService.showError(this.translate.instant('messages.forgotPasswordError'));
        },
      });
  };
}
