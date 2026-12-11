import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dialog } from 'primeng/dialog';
import { OverlayFocusDirective, resolveOpener } from './overlay-focus';

@Component({
  imports: [Dialog, OverlayFocusDirective],
  template: `<p-dialog appOverlayFocus="Example" [appOverlayVisible]="false" [visible]="false" />`,
})
class HostComponent {
  readonly dialog = viewChild.required(Dialog);
}

describe('OverlayFocusDirective', () => {
  it('owns the initial focus so PrimeNG does not move it again after the transition', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    expect(fixture.componentInstance.dialog().focusOnShow).toBe(false);
  });

  describe('resolveOpener', () => {
    afterEach(() => (document.body.innerHTML = ''));

    function add(html: string): HTMLElement {
      const host = document.createElement('div');
      host.innerHTML = html;
      document.body.append(host);
      return host;
    }

    it('keeps a visible active element', () => {
      const host = add('<button id="a">a</button><button id="t">t</button>');
      const a = host.querySelector<HTMLElement>('#a')!;
      const t = host.querySelector<HTMLElement>('#t')!;
      vi.spyOn(a, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
      expect(resolveOpener(a, t)).toBe(a);
    });

    it('falls back to the menu trigger when the active element is a menu item', () => {
      const host = add(
        '<button id="t">t</button><div class="p-menu-overlay"><a id="i" tabindex="0">x</a></div>',
      );
      const item = host.querySelector<HTMLElement>('#i')!;
      const trigger = host.querySelector<HTMLElement>('#t')!;
      expect(resolveOpener(item, trigger)).toBe(trigger);
    });

    it('falls back to the menu trigger when focus is on the body or the element is detached', () => {
      const host = add('<button id="t">t</button>');
      const trigger = host.querySelector<HTMLElement>('#t')!;
      expect(resolveOpener(document.body, trigger)).toBe(trigger);
      const gone = document.createElement('button');
      expect(resolveOpener(gone, trigger)).toBe(trigger);
    });

    it('returns the active element when there is no trigger', () => {
      const gone = document.createElement('button');
      expect(resolveOpener(gone, null)).toBe(gone);
    });
  });
});
