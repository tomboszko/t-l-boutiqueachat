import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { OrderDetails } from './client-pages';
import { Api, messageOf, Order, orderStatuses, price, Product } from './shop';

@Component({
  selector: 'shop-admin-nav',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="tabs" aria-label="Administration">
      <a routerLink="/admin/produits" routerLinkActive="active" ariaCurrentWhenActive="page">Produits</a>
      <a routerLink="/admin/commandes" routerLinkActive="active" ariaCurrentWhenActive="page">Commandes</a>
    </nav>
  `,
})
class AdminNav {}

@Component({
  selector: 'shop-admin-products',
  imports: [AdminNav, FormsModule],
  template: `
    <section class="page-shell">
      <h1>Administration</h1>
      <shop-admin-nav />
      <div class="admin-product-layout">
        <section>
          <h2>Catalogue</h2>
          @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
          @if (success()) { <p class="notice" role="status">{{ success() }}</p> }
          @if (loading()) { <p class="muted" role="status">Chargement du catalogue…</p> }
          @else if (products().length === 0 && !error()) { <p class="muted">Le catalogue est vide.</p> }
          @if (products().length) {
            <div class="table-wrap">
              <table>
                <thead><tr><th>Nom</th><th>Prix</th><th>Stock</th><th>Actions</th></tr></thead>
                <tbody>
                  @for (product of products(); track product.id) {
                    <tr>
                      <th scope="row">{{ product.name }}</th><td>{{ price(product.priceCents) }}</td><td>{{ product.stock }}</td>
                      <td><div class="button-row">
                        <button class="link-button" type="button" [disabled]="saving()" (click)="edit(product)">Modifier</button>
                        <button class="link-button danger" type="button" [disabled]="saving()" (click)="remove(product)">Supprimer</button>
                      </div></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
        <section>
          <h2>{{ editingId === undefined ? 'Nouveau produit' : 'Modifier le produit' }}</h2>
          <form class="panel field-stack" #form="ngForm" (ngSubmit)="save()">
            <label for="product-name">Nom</label>
            <input id="product-name" name="name" [(ngModel)]="values.name" maxlength="120" required>
            <label for="product-description">Description</label>
            <textarea id="product-description" name="description" rows="4" [(ngModel)]="values.description" maxlength="4000" required></textarea>
            <label for="product-price">Prix en euros</label>
            <input id="product-price" type="number" step="0.01" min="0" max="1000000" name="price" [(ngModel)]="values.price" required>
            <label for="product-stock">Stock</label>
            <input id="product-stock" type="number" step="1" min="0" max="1000000" name="stock" [(ngModel)]="values.stock" required>
            <label for="product-image">Adresse de l’image <span class="muted">(facultative)</span></label>
            <input id="product-image" name="imageUrl" maxlength="2048" [(ngModel)]="values.imageUrl" placeholder="/images/produit.webp">
            @if (formError()) { <p class="notice error" role="alert">{{ formError() }}</p> }
            <div class="button-row">
              <button class="button" type="submit" [disabled]="saving() || form.invalid">{{ editingId === undefined ? 'Créer le produit' : 'Enregistrer' }}</button>
              @if (editingId !== undefined) { <button class="button secondary" type="button" [disabled]="saving()" (click)="reset()">Annuler</button> }
            </div>
          </form>
        </section>
      </div>
    </section>
  `,
})
export class AdminProductsPage {
  private readonly api = inject(Api);
  protected readonly products = signal<Product[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly success = signal('');
  protected readonly price = price;
  protected editingId?: number;
  protected values = { name: '', description: '', price: 0, stock: 0, imageUrl: '' };

  constructor() {
    void this.load();
  }

  private async load() {
    this.error.set('');
    try {
      this.products.set(await this.api.products());
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  protected edit(product: Product) {
    this.formError.set('');
    this.editingId = product.id;
    this.values = {
      name: product.name,
      description: product.description,
      price: product.priceCents / 100,
      stock: product.stock,
      imageUrl: product.imageUrl ?? '',
    };
  }

  protected reset() {
    this.editingId = undefined;
    this.values = { name: '', description: '', price: 0, stock: 0, imageUrl: '' };
    this.formError.set('');
  }

  protected async save() {
    if (this.saving()) return;
    this.formError.set('');
    this.success.set('');
    const { name, description, price, stock, imageUrl } = this.values;
    const priceCents = Math.round(price * 100);
    if (!name.trim() || !description.trim() || price == null || price < 0 ||
       !Number.isSafeInteger(priceCents) || Math.abs(price * 100 - priceCents) > 0.000001 ||
       !Number.isSafeInteger(stock) || stock < 0) {
      this.formError.set('Indiquez un nom, une description, un prix avec deux décimales au maximum et un stock entier.');
      return;
    }

    this.saving.set(true);
    try {
      const wasEditing = this.editingId !== undefined;
      await this.api.saveProduct({
        name: name.trim(), description: description.trim(), priceCents, stock, imageUrl: imageUrl.trim() || null,
      }, this.editingId);
      this.reset();
      this.success.set(wasEditing ? 'Produit modifié.' : 'Produit créé.');
      await this.load();
    } catch (error) {
      this.formError.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(product: Product) {
    if (this.saving() || !window.confirm('Supprimer le produit « ' + product.name + ' » ?')) return;
    this.saving.set(true);
    this.error.set('');
    this.success.set('');
    try {
      await this.api.deleteProduct(product.id);
      if (this.editingId === product.id) this.reset();
      this.success.set('Produit supprimé.');
      await this.load();
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }
}

@Component({
  selector: 'shop-admin-orders',
  imports: [AdminNav, FormsModule, OrderDetails],
  template: `
    <section class="page-shell">
      <h1>Administration</h1>
      <shop-admin-nav />
      <h2>Commandes clients</h2>
      @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @if (success()) { <p class="notice" role="status">{{ success() }}</p> }
      @if (loading()) { <p class="muted" role="status">Chargement des commandes…</p> }
      @else if (orders().length === 0 && !error()) { <p class="muted">Aucune commande enregistrée.</p> }
      <div class="order-list admin-order-grid">
        @for (order of orders(); track order.id) {
          <article class="panel">
            <shop-order-details [order]="order" />
            <p class="muted">Client n°{{ order.userId }}</p>
            <form class="field-stack" (ngSubmit)="changeStatus(order)">
              <label [for]="'order-status-' + order.id">Changer le statut</label>
              <select [id]="'order-status-' + order.id" name="status" [(ngModel)]="selected[order.id]" [disabled]="saving()">
                @for (status of options; track status) { <option [ngValue]="status">{{ statuses[status] }}</option> }
              </select>
              <button class="button secondary" type="submit" [disabled]="saving() || selected[order.id] === order.status">Enregistrer le statut</button>
            </form>
          </article>
        }
      </div>
    </section>
  `,
})
export class AdminOrdersPage {
  private readonly api = inject(Api);
  protected readonly orders = signal<Order[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly success = signal('');
  protected readonly statuses = orderStatuses;
  protected readonly options = Object.keys(orderStatuses) as Array<Order['status']>;
  protected selected: Record<number, Order['status']> = {};

  constructor() {
    void this.load();
  }

  private async load() {
    try {
      const orders = await this.api.orders();
      this.selected = Object.fromEntries(orders.map(order => [order.id, order.status]));
      this.orders.set(orders);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  protected async changeStatus(order: Order) {
    if (this.saving() || this.selected[order.id] === order.status) return;
    this.saving.set(true);
    this.error.set('');
    this.success.set('');
    try {
      const updated = await this.api.setOrderStatus(order.id, this.selected[order.id]);
      this.orders.update(orders => orders.map(item => item.id === order.id ? updated : item));
      this.selected[order.id] = updated.status;
      this.success.set('Statut de la commande n°' + order.id + ' mis à jour.');
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }
}
