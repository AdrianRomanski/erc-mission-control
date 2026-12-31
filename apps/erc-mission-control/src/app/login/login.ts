import { Component, Injector, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthSession, SignInResult } from '../auth/auth-session';
import { PasswordLink, PasswordLinkResult } from '../auth/password-link';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Page } from '../ui/page';

const ERROR_MESSAGES: Record<Exclude<SignInResult, 'ok' | 'cancelled'>, string> = {
  invalidCredentials: 'Incorrect email or password.',
  offline: 'You are offline. Connect to the internet to sign in.',
  tooManyAttempts: 'Too many attempts. Wait a moment and try again.',
  notInvited: "This Google account isn't invited. Ask the head judge to add your email.",
  popupBlocked: 'Allow pop-ups for this site and try again.',
  unknown: 'Sign-in failed. Try again.',
};

const LINK_ERRORS: Record<Exclude<PasswordLinkResult, 'sent'>, string> = {
  offline: 'You are offline. Connect to the internet to get a link.',
  tooManyAttempts: 'Too many attempts. Wait a moment and try again.',
  unknown: "The link couldn't be sent. Try again, or ask the head judge to reset your access.",
};

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, Button, Field, Page],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  /** The link needs Firebase, which a build without a client config doesn't have. */
  private readonly injector = inject(Injector);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The email a password link was asked for. */
  protected readonly linkSentTo = signal<string | null>(null);
  protected readonly ended = this.session.ended;

  protected async submit(): Promise<void> {
    if (this.pending()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    await this.run(() => this.session.signIn(email.trim(), password));
  }

  protected async signInWithGoogle(): Promise<void> {
    if (this.pending()) {
      return;
    }
    await this.run(() => this.session.signInWithGoogle());
  }

  protected async sendLink(): Promise<void> {
    if (this.pending()) {
      return;
    }
    const { email } = this.form.controls;
    if (email.invalid) {
      email.markAsTouched();
      return;
    }
    const address = email.value.trim();
    this.pending.set(true);
    this.error.set(null);
    this.linkSentTo.set(null);
    try {
      const result = await this.injector.get(PasswordLink).send(address);
      if (result === 'sent') {
        this.linkSentTo.set(address);
      } else {
        this.error.set(LINK_ERRORS[result]);
      }
    } finally {
      this.pending.set(false);
    }
  }

  private async run(signIn: () => Promise<SignInResult>): Promise<void> {
    this.pending.set(true);
    this.error.set(null);
    this.linkSentTo.set(null);
    try {
      const result = await signIn();
      if (result === 'ok') {
        await this.router.navigateByUrl('/');
      } else if (result !== 'cancelled') {
        this.error.set(ERROR_MESSAGES[result]);
      }
    } finally {
      this.pending.set(false);
    }
  }
}
