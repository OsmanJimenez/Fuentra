import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

@Injectable({ providedIn: 'root' })
export class HapticsService {
  enabled = true;

  tap(): void {
    if (!this.enabled || !Capacitor.isNativePlatform()) return;
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  }

  success(): void {
    if (!this.enabled || !Capacitor.isNativePlatform()) return;
    void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  }

  warn(): void {
    if (!this.enabled || !Capacitor.isNativePlatform()) return;
    void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
  }
}
