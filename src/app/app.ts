import { Component, afterNextRender, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { Toaster } from './shared/ui/toast';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toaster],
  templateUrl: './app.html',
})
export class App {
  constructor() {
    const auth = inject(AuthService);
    // Pick up role / permission / clinic status changes made since the last visit.
    afterNextRender(() => auth.syncMe());
  }
}
