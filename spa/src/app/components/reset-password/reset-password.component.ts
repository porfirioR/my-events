import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AlertService, UserApiService } from '../../services';
import { ResetPasswordFormGroup } from '../../models/forms';
import { TextComponent } from '../inputs/text/text.component';
import { useAuthStore } from '../../store';
import { ResetPasswordApiRequest } from '../../models/api/auth';
import { PasswordRules } from '../../constants';

@Component({
  selector: 'app-reset-password',
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, TextComponent, TranslateModule],
})
export class ResetPasswordComponent {
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private activeRoute = inject(ActivatedRoute);
  private userApiService = inject(UserApiService);
  private alertService = inject(AlertService);
  private translate = inject(TranslateService);
  protected authStore = useAuthStore();
  protected isLoading = this.authStore.loginLoading;
  protected formGroup: FormGroup<ResetPasswordFormGroup>;

  constructor() {
    const token = this.activeRoute.snapshot.queryParams['token'];
    const email = this.activeRoute.snapshot.queryParams['email'];

    this.formGroup = new FormGroup<ResetPasswordFormGroup>({
      email: new FormControl(email ? email : null, [Validators.required, Validators.email]),
      newPassword: new FormControl(null, [Validators.required, Validators.minLength(PasswordRules.minLength), Validators.maxLength(PasswordRules.maxLength)]),
      repeatPassword: new FormControl(null, [Validators.required, this.repeatPasswordValidator()]),
      token: new FormControl(token ? token : null, [Validators.required]),
    });
    
    this.formGroup.controls.newPassword.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.formGroup.controls.repeatPassword.updateValueAndValidity();
      },
    });
  }

  protected changePassword = (event: Event): void => {
    event.preventDefault();
    if (this.formGroup.invalid) {
      return;
    }

    this.authStore.loginStart();
    const request = new ResetPasswordApiRequest(
      this.formGroup.value.email!,
      this.formGroup.value.token!,
      this.formGroup.value.newPassword!
    );

    this.userApiService.resetPassword(request).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (user) => {
        this.authStore.loginSuccess(user.id, user.token, user.email, user.name, user.surname, user.userCollaboratorId, user.isEmailVerified);
        this.alertService.showSuccess(this.translate.instant('messages.passwordResetSuccess'));
        this.router.navigate(['']);
      },
      error: () => {
        const message = this.translate.instant('messages.passwordResetError');
        this.authStore.loginFailure(message);
        this.alertService.showError(message);
      },
    });
  };

  private repeatPasswordValidator = (): ValidatorFn => {
    return (control: AbstractControl): { [key: string]: unknown } | null => {
      const password = this.formGroup?.controls?.newPassword.value;
      const repeatPassword = control.value;
      if (repeatPassword && password?.localeCompare(repeatPassword)) {
        return { invalidRepeatPassword: true };
      }
      return null;
    };
  };
}