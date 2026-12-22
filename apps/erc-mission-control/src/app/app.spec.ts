import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';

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

describe('App startup loader', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: '', component: Routed },
          { path: 'blocked', component: Routed, canActivate: [() => false] },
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

  it('keeps the loader visible after a cancelled navigation', async () => {
    const { fixture, loader } = await render();

    await expect(TestBed.inject(Router).navigateByUrl('/blocked')).resolves.toBe(false);
    await fixture.whenStable();

    expect(loader()).not.toBeNull();
  });
});
