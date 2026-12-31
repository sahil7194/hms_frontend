import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { PaymentReminderService } from './payment-reminder.service';

/** On entering the clinic app: show the payment reminder first when one is due. */
export const paymentReminderGuard: CanActivateFn = (_route, state) => {
  const router = inject(Router);
  return inject(PaymentReminderService)
    .shouldShow(state.url)
    .pipe(map((show) => !show || router.parseUrl('/payment-reminder')));
};
