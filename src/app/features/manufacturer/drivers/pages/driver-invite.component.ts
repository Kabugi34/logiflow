import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { internationalPhone, licenceValue, personName, trimmedRequired } from '../../../../core/forms/form-validators';
import { FormValidationSummaryComponent } from '../../../../shared/forms/form-validation-summary.component';
import { ManufacturerFleetService } from '../../fleet/fleet.service';

@Component({
  selector: 'app-driver-invite',
  standalone: true,
  imports: [FormValidationSummaryComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './driver-invite.component.html',
})
export class DriverInviteComponent {
  private readonly fb = inject(FormBuilder);
  private readonly fleet = inject(ManufacturerFleetService);
  private readonly router = inject(Router);
  protected readonly saving = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly form = this.fb.nonNullable.group({
    name: ['', [trimmedRequired, personName, Validators.maxLength(80)]],
    email: ['', [trimmedRequired, Validators.email, Validators.maxLength(120)]],
    phone: ['', [trimmedRequired, internationalPhone, Validators.maxLength(32)]],
    license: ['', [trimmedRequired, licenceValue, Validators.maxLength(40)]],
    nationalId: ['', [trimmedRequired, Validators.maxLength(32)]],
    licenseExpiryDate: ['', [trimmedRequired, Validators.pattern(/^\d{4}-\d{2}-\d{2}$/)]],
    notes: ['', Validators.maxLength(1000)],
  });

  protected fieldError(field: 'name' | 'email' | 'phone' | 'license' | 'nationalId' | 'licenseExpiryDate' | 'notes'): string {
    const control = this.form.controls[field];
    if (!control.touched || control.valid) return '';
    if (control.hasError('required')) return 'This field is required.';
    if (control.hasError('email')) return 'Enter a valid email address.';
    if (control.hasError('internationalPhone')) return 'Enter an international number with country code, e.g. +254712345678.';
    if (control.hasError('personName')) return 'Use letters, spaces, apostrophes, periods, or hyphens.';
    if (control.hasError('licenceValue')) return 'Use 2–40 letters, numbers, spaces, slashes, or hyphens.';
    if (control.hasError('pattern')) return 'Enter a valid licence expiry date.';
    if (control.hasError('maxlength')) return `Maximum length is ${control.getError('maxlength').requiredLength} characters.`;
    return 'Check this value.';
  }

  protected save(): void {
    if (this.saving()) return;
    this.errorMessage.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.fleet.createDriverApi(this.form.getRawValue()).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => void this.router.navigate(['/manufacturer/drivers'], { queryParams: { invited: '1' } }),
      error: error => this.errorMessage.set(error?.status === 403
        ? 'Your organization is not currently permitted to add drivers. No driver record was created; contact an administrator.'
        : error?.error?.message ?? 'The driver could not be added. Check the list before trying again.'),
    });
  }
}
