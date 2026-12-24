import { Directive, Input, OnChanges, OnDestroy, SimpleChanges, inject } from '@angular/core';
import { Drawer } from 'primeng/drawer';
import { Dialog } from 'primeng/dialog';

const initialFocusSelector =
  '[data-initial-focus], input:not([disabled]), [role="combobox"], textarea, button:not([disabled])';

const menuSelector = '.p-menu-overlay, [role="menu"]';
let lastTrigger: HTMLElement | null = null;
let tracking = false;

/** Remember the last button clicked outside a menu: a dialog opened from a menu item must return
 * focus to the button that opened the menu, not to the item, which is gone once the menu closes. */
function trackTrigger(): void {
  if (tracking || typeof document === 'undefined') return;
  tracking = true;
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(menuSelector)) return;
      lastTrigger = target.closest<HTMLElement>('button, [role="button"], a[href]');
    },
    true,
  );
}

/** The element to focus on close: the active element, or the menu trigger when that is a menu item, gone or hidden. */
export function resolveOpener(
  active: Element | null,
  trigger: HTMLElement | null,
): HTMLElement | null {
  const el = active instanceof HTMLElement ? active : null;
  const usable =
    !!el &&
    el !== document.body &&
    el.isConnected &&
    !el.closest(menuSelector) &&
    el.getClientRects().length > 0;
  if (usable) return el;
  return trigger?.isConnected ? trigger : el;
}

/** Complements PrimeNG's focus trap: name the actual portalled panel, move
 * focus inside on open, and return it to its invoker on dismissal. */
@Directive({ selector: 'p-drawer[appOverlayFocus], p-dialog[appOverlayFocus]' })
export class OverlayFocusDirective implements OnChanges, OnDestroy {
  @Input() appOverlayFocus = '';
  @Input() appOverlayVisible = false;
  /** A CSS selector for the control that gets focus first; the generic first field when it matches nothing. */
  @Input() appOverlayInitialFocus = '';
  private readonly drawer = inject(Drawer, { optional: true });
  private readonly dialog = inject(Dialog, { optional: true });
  private opener: HTMLElement | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly shown = (this.drawer ?? this.dialog)!.onShow.subscribe(() => {
    this.timer = setTimeout(() => {
      const panel = this.drawer?.container ?? this.dialog?.container();
      if (!panel || !this.appOverlayVisible) return;
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-label', this.appOverlayFocus);
      panel.removeAttribute('aria-labelledby');
      const content: HTMLElement = this.dialog?.contentViewChild?.nativeElement ?? panel;
      const field =
        (this.appOverlayInitialFocus
          ? content.querySelector<HTMLElement>(this.appOverlayInitialFocus)
          : null) ?? content.querySelector<HTMLElement>(initialFocusSelector);
      (field ?? panel.querySelector<HTMLElement>(initialFocusSelector) ?? panel).focus();
    });
  });
  private readonly hidden = (this.drawer ?? this.dialog)!.onHide.subscribe(() => {
    const opener = this.opener?.isConnected ? this.opener : lastTrigger;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });

  constructor() {
    trackTrigger();
    // PrimeNG focuses the first field again after its transition, stealing focus from a control opened meanwhile.
    if (this.dialog) this.dialog.focusOnShow = false;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['appOverlayVisible'] && this.appOverlayVisible)
      this.opener = resolveOpener(document.activeElement, lastTrigger);
  }
  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.shown.unsubscribe();
    this.hidden.unsubscribe();
  }
}
