import { FormValidationSummaryComponent } from '../../../shared/forms/form-validation-summary.component';
import { Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { LoadingIndicatorComponent } from '../../../shared/loading/loading-indicator.component';
import { BrandLogoComponent } from '../../../shared/brand-logo.component';
import { trimmedRequired } from '../../../core/forms/form-validators';
import { finalize } from 'rxjs';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    BrandLogoComponent,
    FormValidationSummaryComponent,
    LoadingIndicatorComponent,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './login.component.html',
})
export class LoginComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  protected readonly errorMessage = signal('');
  protected readonly isSubmitting = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly sessionMessage = computed(() => {
    const reason = this.route.snapshot.queryParamMap.get('session');
    switch (reason) {
      case 'idle': return 'Your session expired after 20 minutes of inactivity. Sign in to continue.';
      case 'absolute': return 'Your 8-hour session limit was reached. Sign in to continue.';
      case 'refresh-failed': return 'Your session could not be renewed. Sign in again to continue.';
      case 'revoked': return 'Your account access has expired or been revoked. Sign in again or contact your administrator.';
      case 'logout': return 'You have been signed out.';
      default: return '';
    }
  });

  protected readonly form = this.formBuilder.nonNullable.group({
    email: [
      this.route.snapshot.queryParamMap.get('email') ?? '',
      [trimmedRequired, Validators.email, Validators.maxLength(120)],
    ],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  protected submit(): void {
    if (this.isSubmitting()) return;

    this.errorMessage.set('');

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('Please enter a valid email and password.');
      return;
    }

    const { email, password } = this.form.getRawValue();
    this.isSubmitting.set(true);

    this.authService.login(email, password).pipe(finalize(() => this.isSubmitting.set(false))).subscribe({
      next: (user) => {
        const destination = user ? this.destinationForRole(user.roles[0]) : null;

        if (!destination) {
          this.errorMessage.set(
            'This portal is available to Manufacturer and Distributor accounts with an assigned workspace role.',
          );
          return;
        }

        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');

        const workspace = destination.startsWith('/manufacturer/') ? 'manufacturer' : 'distributor';
        const target =
          returnUrl && this.validWorkspaceReturnUrl(returnUrl, workspace) ? returnUrl : destination;

        if (this.authService.organizationChanged() && typeof window !== 'undefined') {
          window.location.replace(target);
        } else {
          void this.router.navigateByUrl(target);
        }
      },
      error: (error) => {
        const apiMessage =
          error instanceof HttpErrorResponse &&
          typeof error.error === 'object' &&
          error.error !== null &&
          typeof error.error.message === 'string'
            ? error.error.message
            : '';
        this.errorMessage.set(
          error instanceof HttpErrorResponse && error.status === 401
            ? 'Incorrect email or password.'
            : apiMessage || 'Unable to sign in. Please try again.',
        );
      },
    });
  }

  private destinationForRole(role?: string | null): string | null {
    switch (role) {
      case 'MANUFACTURER_ADMIN':
      case 'MANUFACTURER_STAFF':
        return '/manufacturer/dashboard';

      case 'DISTRIBUTOR_ADMIN':
      case 'DISTRIBUTOR_STAFF':
        return '/distributor/dashboard';

      default:
        return null;
    }
  }

  private validWorkspaceReturnUrl(
    returnUrl: string | null,
    workspace: 'manufacturer' | 'distributor',
  ): boolean {
    if (!returnUrl?.startsWith(`/${workspace}/`)) return false;

    const validSections =
      workspace === 'manufacturer'
        ? [
            'dashboard',
            'products',
            'inventory',
            'purchase-orders',
            'warehouses',
            'shipments',
            'logistics',
            'drivers',
            'vehicles',
            'staff',
            'reports',
            'settings',
          ]
        : ['dashboard', 'catalog', 'inventory', 'procurement', 'logistics', 'customers', 'orders'];

    try {
      const segments =
        this.router
          .parseUrl(returnUrl)
          .root.children['primary']?.segments.map((segment) => segment.path) ?? [];
      return (
        segments[0] === workspace && segments.length > 1 && validSections.includes(segments[1])
      );
    } catch {
      return false;
    }
  }
}
