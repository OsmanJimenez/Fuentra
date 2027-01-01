import { Injectable, signal } from '@angular/core';
import { stripHtml } from '../domain/feed-parser';

@Injectable({ providedIn: 'root' })
export class TtsService {
  readonly supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  readonly speaking = signal(false);
  readonly paused = signal(false);
  readonly activeArticleId = signal<string | null>(null);
  readonly rate = signal(1.0);

  speak(articleId: string, title: string, html: string, rate = 1.0): void {
    if (!this.supported) return;
    this.stop();
    const text = `${title}. ${stripHtml(html)}`.slice(0, 18000);
    if (!text.trim()) return;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-ES';
    utterance.rate = Math.min(2, Math.max(0.7, rate));
    this.rate.set(utterance.rate);

    utterance.onstart = () => {
      this.activeArticleId.set(articleId);
      this.speaking.set(true);
      this.paused.set(false);
    };
    utterance.onend = () => {
      this.speaking.set(false);
      this.paused.set(false);
      this.activeArticleId.set(null);
    };
    utterance.onerror = () => {
      this.speaking.set(false);
      this.paused.set(false);
      this.activeArticleId.set(null);
    };

    window.speechSynthesis.speak(utterance);
  }

  togglePause(): void {
    if (!this.supported || !this.speaking()) return;
    if (this.paused()) {
      window.speechSynthesis.resume();
      this.paused.set(false);
    } else {
      window.speechSynthesis.pause();
      this.paused.set(true);
    }
  }

  stop(): void {
    if (!this.supported) return;
    window.speechSynthesis.cancel();
    this.speaking.set(false);
    this.paused.set(false);
    this.activeArticleId.set(null);
  }
}
