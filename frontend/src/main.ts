import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CanActivateFn, provideRouter, Router, RouterLink, RouterLinkActive, RouterOutlet, Routes } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AccountPage, CartPage, OrdersPage } from './client-pages';
import { AssistantPage, CatalogPage, ProductPage } from './catalog-pages';
import { AdminOrdersPage, AdminProductsPage } from './admin-pages';
import { Cart, messageOf, Session } from './shop';

const requiresLogin: CanActivateFn = async (_route, state) => {
  const session = inject(Session);
  const router = inject(Router);
  await session.ready;
  return session.user() ? true : router.createUrlTree(['/connexion'], { queryParams: { retour: state.url } });
};

const requiresAdmin: CanActivateFn = async (_route, state) => {
  const session = inject(Session);
  const router = inject(Router);
  await session.ready;
  if (!session.user()) {
    return router.createUrlTree(['/connexion'], { queryParams: { retour: state.url } });
  }
  return session.user()?.role === 'admin' ? true : router.createUrlTree(['/']);
};

@Component({
  selector: 'shop-not-found',
  imports: [RouterLink],
  template: `
    <section class="page-shell narrow">
      <h1>Page introuvable</h1>
      <a routerLink="/" class="button">Retour à la boutique</a>
    </section>
  `,
})
class NotFoundPage {}

const routes: Routes = [
  { path: '', component: CatalogPage, title: 'Zoum Zoum Zen – Boutique' },
  { path: 'produits/:id', component: ProductPage, title: 'Zoum Zoum Zen – Produit' },
  { path: 'connexion', component: AccountPage, title: 'Connexion – Zoum Zoum Zen', data: { kind: 'login' } },
  { path: 'inscription', component: AccountPage, title: 'Inscription – Zoum Zoum Zen', data: { kind: 'register' } },
  { path: 'panier', component: CartPage, title: 'Panier – Zoum Zoum Zen' },
  { path: 'commandes', component: OrdersPage, title: 'Vos commandes – Zoum Zoum Zen', canActivate: [requiresLogin] },
  { path: 'assistant', component: AssistantPage, title: 'Assistant – Zoum Zoum Zen' },
  { path: 'admin', pathMatch: 'full', redirectTo: 'admin/produits' },
  { path: 'admin/produits', component: AdminProductsPage, title: 'Produits – Administration', canActivate: [requiresAdmin] },
  { path: 'admin/commandes', component: AdminOrdersPage, title: 'Commandes – Administration', canActivate: [requiresAdmin] },
  { path: '**', component: NotFoundPage, title: 'Page introuvable – Zoum Zoum Zen' },
];

@Component({
  selector: 'shop-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <a class="skip-link" href="#contenu">Accéder au contenu</a>
    <header class="site-header">
      <div class="header-inner">
        <a routerLink="/" class="wordmark">Zoum Zoum <span>Zen</span></a>
        <nav class="main-nav" aria-label="Navigation principale">
          <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{exact:true}">Boutique</a>
          <a routerLink="/assistant" routerLinkActive="active" ariaCurrentWhenActive="page">Assistant</a>
          @if (session.user()) {
            <a routerLink="/commandes" routerLinkActive="active" ariaCurrentWhenActive="page">Commandes</a>
          }
          @if (session.user()?.role === 'admin') {
            <a routerLink="/admin" routerLinkActive="active" ariaCurrentWhenActive="page">Administration</a>
          }
        </nav>
        <nav class="account-nav" aria-label="Compte et panier">
          @if (session.user()) {
            <button type="button" class="link-button" (click)="signout()" [disabled]="signingOut()">Déconnexion</button>
          } @else {
            <a routerLink="/connexion" routerLinkActive="active" ariaCurrentWhenActive="page">Connexion</a>
          }
          <a class="header-cart" routerLink="/panier" routerLinkActive="active" ariaCurrentWhenActive="page">
            Panier <span>{{ cart.count() }}</span>
          </a>
        </nav>
      </div>
    </header>
    @if (error()) { <p class="notice error header-error" role="alert">{{ error() }}</p> }
    <main id="contenu"><router-outlet /></main>
    <footer class="site-footer">
      <div class="footer-inner">
        <a routerLink="/" class="wordmark">Zoum Zoum <span>Zen</span></a>
        <a routerLink="/assistant">Une question sur nos produits ?</a>
      </div>
    </footer>
  `,
})
class App {
  protected readonly session = inject(Session);
  protected readonly cart = inject(Cart);
  protected readonly error = signal('');
  protected readonly signingOut = signal(false);
  private readonly router = inject(Router);

  protected async signout() {
    this.signingOut.set(true);
    this.error.set('');
    try {
      await this.session.signout();
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.signingOut.set(false);
    }
  }
}

bootstrapApplication(App, {
  providers: [
    provideHttpClient(withInterceptors([(request, next) => {
      const session = request.url === '/api/auth/me' ? undefined : inject(Session);
      return next(request).pipe(catchError(error => {
        if (error.status === 401 && !request.url.startsWith('/api/auth/')) session?.user.set(null);
        return throwError(() => error);
      }));
    }])),
    provideRouter(routes),
  ],
}).catch(error => console.error(error));
