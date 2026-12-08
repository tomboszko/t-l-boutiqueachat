import { DatePipe } from '@angular/common';
import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Api, Cart, messageOf, Order, orderStatuses, price, Session } from './shop';

@Component({
  selector: 'shop-account',
  imports: [FormsModule, RouterLink],
  template: `
    <section class="page-shell narrow">
      <a routerLink="/" class="back-link">← Retour à la boutique</a>
      <h1>{{ kind === 'register' ? 'Créer un compte' : 'Connexion' }}</h1>
      @if (session.user(); as user) {
        <p>Vous êtes connecté en tant que {{ user.name }}.</p>
        <a routerLink="/" class="button">Continuer vers la boutique</a>
      } @else {
        <form class="panel field-stack" #form="ngForm" (ngSubmit)="submit()">
          @if (kind === 'register') {
            <label for="name">Nom</label>
            <input id="name" name="name" autocomplete="name" [(ngModel)]="values.name" minlength="2" maxlength="100" required>
          }
          <label for="email">Adresse e-mail</label>
          <input id="email" type="email" name="email" autocomplete="email" [(ngModel)]="values.email" maxlength="254" email required>
          <label for="password">Mot de passe</label>
          <input id="password" type="password" name="password" [attr.autocomplete]="kind === 'register' ? 'new-password' : 'current-password'"
            [attr.aria-describedby]="kind === 'register' ? 'password-hint' : null"
            [minlength]="kind === 'register' ? 8 : 1" maxlength="128" [(ngModel)]="values.password" required>
          @if (kind === 'register') { <p class="field-hint" id="password-hint">Au moins 8 caractères.</p> }
          @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
          <button class="button" type="submit" [disabled]="loading() || form.invalid">
            {{ loading() ? 'Chargement…' : kind === 'register' ? 'Créer mon compte' : 'Se connecter' }}
          </button>
        </form>
        <p><a [routerLink]="kind === 'register' ? '/connexion' : '/inscription'" [queryParams]="{ retour: returnUrl }">
          {{ kind === 'register' ? 'Me connecter à mon compte' : 'Créer un compte' }}
        </a></p>
      }
    </section>
  `,
})
export class AccountPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  protected readonly kind: 'login' | 'register' = this.route.snapshot.data['kind'];
  protected readonly returnUrl = this.route.snapshot.queryParamMap.get('retour');
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected values = { name: '', email: '', password: '' };

  protected async submit() {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      await this.session.ready;
      await this.session.authenticate(this.kind, { ...this.values, name: this.values.name.trim(), email: this.values.email.trim() });
      const target = this.returnUrl?.startsWith('/') && !this.returnUrl.startsWith('//') && !this.returnUrl.includes('\\') ? this.returnUrl : '/';
      await this.router.navigateByUrl(target);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }
}

@Component({
  selector: 'shop-cart',
  imports: [RouterLink],
  template: `
    <section class="page-shell">
      <a routerLink="/" class="back-link">← Retour à la boutique</a>
      <h1>Votre panier</h1>
      @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @if (cart.items().length === 0) {
        <div class="empty-state">
          <p>Votre panier est vide.</p>
          <a class="button" routerLink="/">Explorer la collection</a>
        </div>
      } @else {
        <div class="cart-layout">
          <div class="cart-lines">
            @for (item of cart.items(); track item.product.id) {
              <article class="cart-line">
                <a class="cart-image product-photo" [routerLink]="['/produits', item.product.id]" tabindex="-1" aria-hidden="true">
                  @if (item.product.imageUrl) { <img [src]="item.product.imageUrl" alt=""> }
                </a>
                <div class="cart-item-name">
                  <h2><a [routerLink]="['/produits', item.product.id]">{{ item.product.name }}</a></h2>
                  <p class="muted">{{ price(item.product.priceCents) }} / unité</p>
                  <button class="link-button danger" type="button" [disabled]="busy()" (click)="cart.remove(item.product.id)">Retirer</button>
                </div>
                <div class="quantity" [attr.aria-label]="'Quantité pour ' + item.product.name" role="group">
                  <button type="button" aria-label="Diminuer la quantité" [disabled]="busy() || item.quantity <= 1" (click)="cart.setQuantity(item.product.id, item.quantity - 1)">−</button>
                  <span>{{ item.quantity }}</span>
                  <button type="button" aria-label="Augmenter la quantité" [disabled]="busy() || item.quantity >= item.product.stock" (click)="cart.setQuantity(item.product.id, item.quantity + 1)">+</button>
                </div>
                <strong class="line-total">{{ price(item.product.priceCents * item.quantity) }}</strong>
              </article>
            }
          </div>
          <aside class="panel cart-summary" aria-label="Total du panier">
            <h2>Récapitulatif</h2>
            <p class="total-row"><strong>Total estimé</strong> <strong>{{ price(cart.total()) }}</strong></p>
            @if (session.user()) {
              <button type="button" class="button" (click)="checkout()" [disabled]="busy()">
                {{ busy() ? 'Validation…' : 'Valider la commande' }}
              </button>
            } @else {
              <a routerLink="/connexion" [queryParams]="{ retour: '/panier' }" class="button">Se connecter pour commander</a>
            }
          </aside>
        </div>
      }
    </section>
  `,
})
export class CartPage {
  protected readonly cart = inject(Cart);
  protected readonly session = inject(Session);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly price = price;
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  protected async checkout() {
    if (!this.cart.count() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const order = await this.api.order(this.cart.items().map(({ product, quantity }) => ({ productId: product.id, quantity })));
      this.cart.clear();
      await this.router.navigateByUrl('/commandes', { state: { createdOrderId: order.id } });
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  selector: 'shop-order-details',
  imports: [DatePipe],
  template: `
    <div class="order-title">
      <div>
        <h2>Commande n°{{ order().id }}</h2>
        <p class="muted">{{ order().createdAt | date:'dd/MM/yyyy' }}</p>
      </div>
      <span class="status">{{ statuses[order().status] }}</span>
    </div>
    <ul class="order-items">
      @for (item of order().items; track item.productId) {
        <li><span>{{ item.quantity }} × {{ item.name }}</span><span>{{ price(item.unitPriceCents * item.quantity) }}</span></li>
      }
    </ul>
    <p class="total-row"><strong>Total</strong><strong>{{ price(order().totalCents) }}</strong></p>
  `,
})
export class OrderDetails {
  readonly order = input.required<Order>();
  protected readonly statuses = orderStatuses;
  protected readonly price = price;
}

@Component({
  selector: 'shop-orders',
  imports: [OrderDetails, RouterLink],
  template: `
    <section class="page-shell narrow">
      <a routerLink="/" class="back-link">← Retour à la boutique</a>
      <h1>Vos commandes</h1>
      @if (created()) { <p class="notice" role="status">Votre commande n°{{ created() }} a été enregistrée.</p> }
      @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @if (loading()) { <p class="muted" role="status">Chargement de vos commandes…</p> }
      @else if (orders().length === 0 && !error()) {
        <div class="empty-state">
          <p>Vous n’avez passé aucune commande.</p>
          <a class="button" routerLink="/">Explorer la collection</a>
        </div>
      }
      <div class="order-list">
        @for (order of orders(); track order.id) {
          <article class="panel"><shop-order-details [order]="order" /></article>
        }
      </div>
    </section>
  `,
})
export class OrdersPage {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  protected readonly created = signal<number | null>(null);
  protected readonly orders = signal<Order[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  constructor() {
    const createdOrderId: unknown = inject(Router).getCurrentNavigation()?.extras.state?.['createdOrderId'];
    if (typeof createdOrderId === 'number') this.created.set(createdOrderId);
    void this.load();
  }

  private async load() {
    try {
      this.orders.set((await this.api.orders()).filter(order => order.userId === this.session.user()?.id));
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }
}
