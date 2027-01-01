import { bootstrapApplication } from '@angular/platform-browser';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideAtralume } from '@osmanjimenez/atralume';
import { Capacitor } from '@capacitor/core';
import { AppComponent } from './app/app';

bootstrapApplication(AppComponent, {
  providers: [provideAtralume(), provideAnimationsAsync()]
})
  .then(() => {
    if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .register(new URL('offline-worker.js', document.baseURI), { scope: './' })
        .catch(() => {});
    }
  })
  .catch((err) => console.error(err));
