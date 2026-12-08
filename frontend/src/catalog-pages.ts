import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api, Cart, messageOf, price, Product, ProductComment, Session } from './shop';

@Component({
  selector: 'shop-catalog',
  imports: [FormsModule, RouterLink],
  template: `
    <section class="hero page-width" aria-labelledby="hero-title">
      <div class="hero-copy">
        <h1 id="hero-title">De beaux objets<br>pour les jours<br class="hero-break"> ordinaires.</h1>
        <p>Une sélection d’essentiels pour la maison et le bureau, choisis pour le plaisir de les utiliser chaque jour.</p>
        <a href="#catalogue" class="button">Découvrir la collection <span aria-hidden="true">↓</span></a>
      </div>
      <img class="hero-image" src="/images/atelier.webp" alt="Vases en terre cuite et en céramique dans un atelier ensoleillé" fetchpriority="high">
    </section>
    <section class="collection page-width" id="catalogue" aria-labelledby="collection-title">
      <div class="collection-heading">
        <div>
          <h2 id="collection-title">La collection</h2>
          @if (!loading() && !error()) {
            <p>{{ products().length }} {{ products().length === 1 ? 'objet' : 'objets' }}</p>
          }
        </div>
        <form class="search-form" role="search" (ngSubmit)="load(query)">
          <label class="sr-only" for="catalog-search">Rechercher un produit par son nom</label>
          <input #searchInput id="catalog-search" type="search" name="query" placeholder="Rechercher un produit" [(ngModel)]="query" (search)="load(searchInput.value)">
          <button type="submit" class="button secondary">Rechercher</button>
        </form>
      </div>
      @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @if (loading()) { <p class="muted" role="status">Chargement de la collection…</p> }
      @else if (products().length === 0 && !error()) {
        <div class="empty-state">
          <p>Aucun produit ne correspond à cette recherche.</p>
          <button type="button" class="button secondary" (click)="query = ''; load('')">Voir tous les produits</button>
        </div>
      }
      <div class="product-grid">
        @for (product of products(); track product.id) {
          <article class="product-card">
            <a [routerLink]="['/produits', product.id]" class="product-photo" tabindex="-1" aria-hidden="true">
              @if (product.imageUrl) { <img [src]="product.imageUrl" alt="" loading="lazy"> }
            </a>
            <div class="product-card-info">
              <h3><a [routerLink]="['/produits', product.id]">{{ product.name }}</a></h3>
              <span class="product-price">{{ price(product.priceCents) }}</span>
            </div>
            @if (!product.stock) { <p class="stock out">Épuisé</p> }
          </article>
        }
      </div>
    </section>
  `,
})
export class CatalogPage {
  private readonly api = inject(Api);
  protected readonly products = signal<Product[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly price = price;
  protected query = '';
  private request = 0;

  constructor() {
    void this.load('');
  }

  protected async load(query: string) {
    const current = ++this.request;
    this.error.set('');
    this.loading.set(true);
    try {
      const products = await this.api.products(query.trim());
      if (current === this.request) this.products.set(products);
    } catch (error) {
      if (current === this.request) this.error.set(messageOf(error));
    } finally {
      if (current === this.request) this.loading.set(false);
    }
  }
}

@Component({
  selector: 'shop-product',
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <div class="page-shell">
      <a routerLink="/" class="back-link">← Retour à la boutique</a>
      @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @if (loading()) { <p class="muted" role="status">Chargement du produit…</p> }
      @if (product(); as item) {
        <section class="product-detail">
          <div class="product-photo">@if (item.imageUrl) { <img [src]="item.imageUrl" [alt]="item.name"> }</div>
          <div class="product-summary">
            <h1>{{ item.name }}</h1>
            <p class="detail-price">{{ price(item.priceCents) }}</p>
            <p class="description">{{ item.description }}</p>
            <p class="stock" [class.out]="!item.stock">
              {{ item.stock ? item.stock + ' en stock' : 'Épuisé' }}
            </p>
            <button type="button" class="button" [disabled]="!item.stock" (click)="add(item)">Ajouter au panier</button>
            @if (feedback()) { <p class="notice" role="status">{{ feedback() }}</p> }
          </div>
        </section>

        <section class="comments" aria-labelledby="comment-title">
          <h2 id="comment-title">Commentaires</h2>
          @if (!session.user()) {
            <p><a routerLink="/connexion" [queryParams]="{ retour: '/produits/' + item.id }">Connectez-vous</a> pour voir les commentaires et partager votre avis.</p>
          } @else {
            @if (commentError()) { <p class="notice error" role="alert">{{ commentError() }}</p> }
            @if (commentsLoading()) { <p class="muted">Chargement des commentaires…</p> }
            @else if (comments().length === 0 && !commentError()) { <p class="muted">Aucun commentaire pour ce produit.</p> }
            @for (comment of comments(); track comment.id) {
              <article class="comment">
                <div class="comment-heading">
                  <strong>{{ comment.authorName }}</strong>
                  <span>{{ comment.createdAt | date:'dd/MM/yyyy' }}</span>
                </div>
                <p>{{ comment.content }}</p>
                @if (session.user()?.id === comment.userId || session.user()?.role === 'admin') {
                  <div class="button-row">
                    <button class="link-button" type="button" [disabled]="saving()" (click)="edit(comment)">Modifier</button>
                    <button class="link-button danger" type="button" [disabled]="saving()" (click)="removeComment(item.id, comment.id)">Supprimer</button>
                  </div>
                }
              </article>
            }
            <form class="field-stack comment-form" (ngSubmit)="saveComment(item.id)">
              <label for="comment">{{ editingId === undefined ? 'Votre commentaire' : 'Modifier le commentaire' }}</label>
              <textarea id="comment" name="content" rows="4" maxlength="1000" [(ngModel)]="content" required></textarea>
              <div class="button-row">
                <button class="button" type="submit" [disabled]="saving() || !content.trim()">{{ editingId === undefined ? 'Publier' : 'Enregistrer' }}</button>
                @if (editingId !== undefined) { <button class="button secondary" type="button" (click)="cancelEdit()">Annuler</button> }
              </div>
            </form>
          }
        </section>
      }
    </div>
  `,
})
export class ProductPage {
  protected readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly cart = inject(Cart);
  protected readonly product = signal<Product | null>(null);
  protected readonly comments = signal<ProductComment[]>([]);
  protected readonly loading = signal(true);
  protected readonly commentsLoading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly commentError = signal('');
  protected readonly feedback = signal('');
  protected readonly price = price;
  protected content = '';
  protected editingId?: number;
  private request = 0;

  constructor() {
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => { this.request++; });
    inject(ActivatedRoute).paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
      void this.load(Number(params.get('id')));
    });
  }

  private async load(id: number) {
    const current = ++this.request;
    this.product.set(null);
    this.comments.set([]);
    this.commentsLoading.set(false);
    this.feedback.set('');
    this.error.set('');
    this.commentError.set('');
    this.cancelEdit();
    this.loading.set(true);
    try {
      const product = await this.api.product(id);
      if (current !== this.request) return;
      this.product.set(product);
      await this.session.ready;
      if (this.session.user() && current === this.request) await this.loadComments(id, current);
    } catch (error) {
      if (current === this.request) this.error.set(messageOf(error));
    } finally {
      if (current === this.request) this.loading.set(false);
    }
  }

  private async loadComments(id: number, current = this.request) {
    this.commentsLoading.set(true);
    try {
      const comments = await this.api.comments(id);
      if (current === this.request) this.comments.set(comments);
    } catch (error) {
      if (current === this.request) this.commentError.set(messageOf(error));
    } finally {
      if (current === this.request) this.commentsLoading.set(false);
    }
  }

  protected add(product: Product) {
    this.feedback.set(this.cart.add(product) ? 'Article ajouté au panier.' : 'La quantité disponible est déjà dans votre panier.');
  }

  protected edit(comment: ProductComment) {
    this.editingId = comment.id;
    this.content = comment.content;
  }

  protected cancelEdit() {
    this.editingId = undefined;
    this.content = '';
  }

  protected async saveComment(id: number) {
    const current = this.request;
    this.saving.set(true);
    this.commentError.set('');
    try {
      await this.api.saveComment(id, this.content.trim(), this.editingId);
      if (current === this.request) {
        this.cancelEdit();
        await this.loadComments(id, current);
      }
    } catch (error) {
      if (current === this.request) this.commentError.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  protected async removeComment(productId: number, id: number) {
    if (!window.confirm('Supprimer ce commentaire ?')) return;
    const current = this.request;
    this.saving.set(true);
    this.commentError.set('');
    try {
      await this.api.deleteComment(id);
      if (current === this.request) {
        if (this.editingId === id) this.cancelEdit();
        await this.loadComments(productId, current);
      }
    } catch (error) {
      if (current === this.request) this.commentError.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }
}

@Component({
  selector: 'shop-assistant',
  imports: [FormsModule, RouterLink],
  template: `
    <section class="page-shell narrow">
      <a routerLink="/" class="back-link">← Retour à la boutique</a>
      <h1>Assistant de la boutique</h1>
      <p class="muted">Posez une question sur les produits, leur prix ou leur disponibilité.</p>
      <form class="panel field-stack" (ngSubmit)="ask()">
        <label for="question">Votre question</label>
        <textarea id="question" name="question" rows="4" maxlength="500" required
          placeholder="La lampe Sève est-elle en stock ?" [(ngModel)]="question"></textarea>
        <button class="button" type="submit" [disabled]="loading() || !question.trim()">{{ loading() ? 'Recherche…' : 'Poser la question' }}</button>
      </form>
      @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      <div aria-live="polite">
        @if (answer()) {
          <div class="answer">
            <h2>Réponse</h2>
            <p>{{ answer() }}</p>
          </div>
        }
      </div>
    </section>
  `,
})
export class AssistantPage {
  private readonly api = inject(Api);
  protected readonly loading = signal(false);
  protected readonly answer = signal('');
  protected readonly error = signal('');
  protected question = '';

  protected async ask() {
    if (!this.question.trim() || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.answer.set('');
    try {
      const { answer } = await this.api.ask(this.question.trim());
      this.answer.set(answer);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }
}
