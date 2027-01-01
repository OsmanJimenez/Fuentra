import { Injectable } from '@angular/core';

export interface AdPolicyPort {
  readonly enabled: boolean;
  readonly provider: 'none';
}

@Injectable({ providedIn: 'root' })
export class AdPolicyService implements AdPolicyPort {
  readonly enabled = false;
  readonly provider = 'none' as const;
}
