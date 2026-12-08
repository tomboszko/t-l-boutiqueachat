import { Component, inject, signal, viewChild, ElementRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, messageOf } from './shop';

@Component({
  selector: 'shop-assistant',
  imports: [FormsModule],
  host: { '(keydown.escape)': 'close()' },
  template: `
    <div class="assistant-widget">
      @if (open()) {
        <section class="assistant-panel" id="assistant-panel" aria-labelledby="assistant-title">
          <header class="assistant-heading">
            <h2 id="assistant-title">Assistant de la boutique</h2>
            <button type="button" class="assistant-close" aria-label="Fermer l’assistant" (click)="close()">×</button>
          </header>
          <div class="assistant-messages" role="log" aria-label="Conversation" #messages>
            @if (!messagesList().length) {
              <p class="muted">Posez une question sur les produits, leur prix ou leur disponibilité.</p>
            }
            @for (message of messagesList(); track $index) {
              <p [class.assistant-question]="message.fromCustomer">
                <span class="sr-only">{{ message.fromCustomer ? 'Vous : ' : 'Assistant : ' }}</span>{{ message.text }}
              </p>
            }
            @if (loading()) { <p class="muted">Recherche en cours…</p> }
            @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
          </div>
          <form class="assistant-form" (ngSubmit)="ask()">
            <label class="sr-only" for="assistant-question">Votre question</label>
            <input #questionInput id="assistant-question" name="question" maxlength="500" required
              placeholder="Votre question sur le catalogue" [(ngModel)]="question">
            <button class="button" type="submit" [disabled]="loading() || !question.trim()">Envoyer</button>
          </form>
        </section>
      }
      <button #launcher class="button assistant-launcher" type="button"
        [attr.aria-expanded]="open()" [attr.aria-controls]="open() ? 'assistant-panel' : null"
        (pointerenter)="onPointerEnter($event)" (click)="openFromButton()">Assistant</button>
    </div>
  `,
})
export class AssistantWidget {
  private readonly api = inject(Api);
  private readonly launcher = viewChild.required<ElementRef<HTMLButtonElement>>('launcher');
  private readonly questionInput = viewChild<ElementRef<HTMLInputElement>>('questionInput');
  private readonly messages = viewChild<ElementRef<HTMLDivElement>>('messages');
  protected readonly open = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly messagesList = signal<{ text: string; fromCustomer: boolean }[]>([]);
  protected question = '';

  protected onPointerEnter(event: PointerEvent) {
    if (event.pointerType === 'mouse') this.open.set(true);
  }

  protected openFromButton() {
    this.open.set(true);
    requestAnimationFrame(() => this.questionInput()?.nativeElement.focus());
  }

  protected close() {
    this.open.set(false);
    this.launcher().nativeElement.focus();
  }

  protected async ask() {
    const question = this.question.trim();
    if (!question || this.loading()) return;
    this.question = '';
    this.error.set('');
    this.loading.set(true);
    this.addMessage(question, true);
    try {
      const { answer } = await this.api.ask(question);
      this.addMessage(answer, false);
    } catch (error) {
      this.error.set(messageOf(error));
      if (!this.question) this.question = question;
      this.scrollToEnd();
    } finally {
      this.loading.set(false);
    }
  }

  private addMessage(text: string, fromCustomer: boolean) {
    this.messagesList.update(messages => [...messages, { text, fromCustomer }]);
    this.scrollToEnd();
  }

  private scrollToEnd() {
    requestAnimationFrame(() => {
      const container = this.messages()?.nativeElement;
      if (container) container.scrollTop = container.scrollHeight;
    });
  }
}
