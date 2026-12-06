import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { AuthService } from './auth.service';

/** `<button *appCan="'queue.call_next'">` — renders only if the user holds the permission (any of an array). */
@Directive({ selector: '[appCan]' })
export class CanDirective {
  readonly appCan = input.required<string | string[]>();
  private readonly auth = inject(AuthService);
  private readonly tpl = inject(TemplateRef);
  private readonly vcr = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      this.vcr.clear();
      if (this.auth.hasPermission(this.appCan())) this.vcr.createEmbeddedView(this.tpl);
    });
  }
}
