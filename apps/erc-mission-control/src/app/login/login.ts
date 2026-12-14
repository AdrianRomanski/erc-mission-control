import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthSession, SignInResult } from '../auth/auth-session';

const ERROR_MESSAGES: Record<Exclude<SignInResult, 'ok'>, string> = {
  invalidCredentials: 'Incorrect email or password.',
  offline: 'You are offline. Connect to the internet to sign in.',
  tooManyAttempts: 'Too many attempts. Wait a moment and try again.',
  unknown: 'Sign-in failed. Try again.',
};

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    if (this.pending()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    const { email, password } = this.form.getRawValue();
    try {
      const result = await this.session.signIn(email.trim(), password);
      if (result === 'ok') {
        await this.router.navigateByUrl('/');
      } else {
        this.error.set(ERROR_MESSAGES[result]);
      }
    } finally {
      this.pending.set(false);
    }
  }
}
