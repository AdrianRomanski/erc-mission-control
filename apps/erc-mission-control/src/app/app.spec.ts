import { Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationCancel, Router, provideRouter } from '@angular/router';
import { App } from './app';
import { AuthSession } from './auth/auth-session';

@Component({ template: '<p>Routed</p>' })
class Routed {}

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('should render the router outlet shell', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).not.toBeNull();
  });
});

describe('App session end', () => {
  it('leaves an open page for the login page when the session ends from outside', async () => {
    const ended = signal(false);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: 'score', component: Routed },
          { path: 'login', component: Routed },
        ]),
        { provide: AuthSession, useValue: { ended } },
      ],
    });
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl('/score');
    expect(router.url).toBe('/score');

    ended.set(true);
    await fixture.whenStable();

    expect(router.url).toBe('/login');
  });
});

describe('App startup loader', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: '', component: Routed },
          { path: 'blocked', component: Routed, canActivate: [() => false] },
          { path: 'moved', component: Routed, canActivate: [() => inject(Router).parseUrl('/')] },
        ]),
      ],
    }).compileComponents();
  });

  async function render() {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const loader = () => el.querySelector('[data-testid="app-loader"]');
    return { fixture, el, loader };
  }

  it('keeps the router outlet in the DOM while booting', async () => {
    const { el, loader } = await render();

    expect(loader()).not.toBeNull();
    expect(el.querySelector('router-outlet')).not.toBeNull();
  });

  it('shows the loader as a status before the first navigation', async () => {
    const { loader } = await render();

    expect(loader()?.getAttribute('role')).toBe('status');
    expect(loader()?.textContent).toContain('Loading…');
  });

  it('hides the loader once the first navigation ends', async () => {
    const { fixture, el, loader } = await render();

    await expect(TestBed.inject(Router).navigateByUrl('/')).resolves.toBe(true);
    await fixture.whenStable();

    expect(loader()).toBeNull();
    expect(el.textContent).toContain('Routed');
  });

  it('hides the loader when a guard rejects the first navigation', async () => {
    const { fixture, loader } = await render();

    await expect(TestBed.inject(Router).navigateByUrl('/blocked')).resolves.toBe(false);
    await fixture.whenStable();

    expect(loader()).toBeNull();
  });

  it('keeps booting through a guard redirect until the redirected navigation ends', async () => {
    const { fixture, el, loader } = await render();
    const router = TestBed.inject(Router);
    const bootingAtCancel: boolean[] = [];
    router.events.subscribe((event) => {
      if (event instanceof NavigationCancel) {
        bootingAtCancel.push(fixture.componentInstance['booting']());
      }
    });

    await router.navigateByUrl('/moved');
    await fixture.whenStable();

    expect(bootingAtCancel).toEqual([true]);
    expect(loader()).toBeNull();
    expect(el.textContent).toContain('Routed');
  });
});
