import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface User {
  id: number;
  name: string;
  email: string;
  role: 'customer' | 'admin';
}

export interface Product {
  id: number;
  name: string;
  description: string;
  priceCents: number;
  stock: number;
  imageUrl: string | null;
}

export interface ProductComment {
  id: number;
  productId: number;
  userId: number;
  authorName: string;
  content: string;
  createdAt: string;
}

export const orderStatuses = {
  pending: 'En attente',
  confirmed: 'Confirmée',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  cancelled: 'Annulée',
} as const;

export interface Order {
  id: number;
  userId: number;
  status: keyof typeof orderStatuses;
  totalCents: number;
  createdAt: string;
  items: Array<{ productId: number; name: string; quantity: number; unitPriceCents: number }>;
}

const money = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' });
export function price(value: number): string {
  return money.format(value / 100);
}

export function messageOf(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'Le service est momentanément inaccessible.';
    if (typeof error.error?.error === 'string') return error.error.error;
  }
  return 'Une erreur est survenue. Veuillez réessayer.';
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  products(query = '') {
    return firstValueFrom(this.http.get<Product[]>('/api/products', { params: { q: query } }));
  }

  product(id: number) {
    return firstValueFrom(this.http.get<Product>('/api/products/' + id));
  }

  saveProduct(product: Omit<Product, 'id'>, id?: number) {
    return firstValueFrom(id === undefined
      ? this.http.post<Product>('/api/products', product)
      : this.http.put<Product>('/api/products/' + id, product));
  }

  deleteProduct(id: number) {
    return firstValueFrom(this.http.delete('/api/products/' + id));
  }

  comments(productId: number) {
    return firstValueFrom(this.http.get<ProductComment[]>('/api/products/' + productId + '/comments'));
  }

  saveComment(productId: number, content: string, id?: number) {
    return firstValueFrom(id === undefined
      ? this.http.post<ProductComment>('/api/products/' + productId + '/comments', { content })
      : this.http.put<ProductComment>('/api/comments/' + id, { content }));
  }

  deleteComment(id: number) {
    return firstValueFrom(this.http.delete('/api/comments/' + id));
  }

  orders() {
    return firstValueFrom(this.http.get<Order[]>('/api/orders'));
  }

  order(items: Array<{ productId: number; quantity: number }>) {
    return firstValueFrom(this.http.post<Order>('/api/orders', { items }));
  }

  setOrderStatus(id: number, status: Order['status']) {
    return firstValueFrom(this.http.patch<Order>('/api/orders/' + id + '/status', { status }));
  }

  ask(question: string) {
    return firstValueFrom(this.http.post<{ answer: string }>('/api/assistant', { question }));
  }
}

@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  readonly user = signal<User | null>(null);
  readonly ready = firstValueFrom(this.http.get<User>('/api/auth/me')).then(
    user => this.user.set(user),
    () => undefined,
  );

  async authenticate(kind: 'login' | 'register', values: { name: string; email: string; password: string }) {
    const body = kind === 'register' ? values : { email: values.email, password: values.password };
    const user = await firstValueFrom(this.http.post<User>('/api/auth/' + kind, body));
    this.user.set(user);
  }

  async signout() {
    await firstValueFrom(this.http.post<void>('/api/auth/logout', {}));
    this.user.set(null);
  }
}

interface CartItem {
  product: Product;
  quantity: number;
}

function savedCart(): CartItem[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('maison-calme-cart') ?? '[]');
    return Array.isArray(saved) ? saved.filter(item => item?.product?.id && Number.isInteger(item.quantity) && item.quantity > 0) : [];
  } catch {
    return [];
  }
}

@Injectable({ providedIn: 'root' })
export class Cart {
  readonly items = signal<CartItem[]>(savedCart());
  readonly count = computed(() => this.items().reduce((sum, item) => sum + item.quantity, 0));
  readonly total = computed(() => this.items().reduce((sum, item) => sum + item.quantity * item.product.priceCents, 0));

  constructor() {
    effect(() => {
      const current = this.items();
      try {
        localStorage.setItem('maison-calme-cart', JSON.stringify(current));
      } catch {
        // The basket remains usable in memory if browser storage is disabled.
      }
    });
  }

  add(product: Product): boolean {
    const item = this.items().find(line => line.product.id === product.id);
    const quantity = (item?.quantity ?? 0) + 1;
    if (quantity > product.stock) return false;
    this.items.update(items => item
      ? items.map(line => line.product.id === product.id ? { product, quantity } : line)
      : [...items, { product, quantity }]);
    return true;
  }

  setQuantity(id: number, quantity: number) {
    if (!Number.isInteger(quantity) || quantity < 1) return;
    this.items.update(items => items.map(item => item.product.id === id
      ? { ...item, quantity: Math.min(quantity, item.product.stock) }
      : item));
  }

  remove(id: number) {
    this.items.update(items => items.filter(item => item.product.id !== id));
  }

  clear() {
    this.items.set([]);
  }
}
