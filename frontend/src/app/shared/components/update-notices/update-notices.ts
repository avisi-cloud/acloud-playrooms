import {
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { PopoverModule } from 'primeng/popover';
import { TooltipModule } from 'primeng/tooltip';
import { IdleStopWarningService } from '../../../core/services/idle-stop-warning';
import { UpdatesService, UpdateNotice } from '../../../core/services/updates';
import { wailsApi } from '../../../core/services/wails-api';

@Component({
  selector: 'app-update-notices',
  imports: [ButtonModule, PopoverModule, TooltipModule],
  host: { '[class.page-notice]': "placement() === 'page'" },
  styles: `
    :host {
      display: block;
    }
    :host.page-notice {
      position: absolute;
      z-index: 20;
      top: 20px;
      right: 20px;
      width: min(420px, calc(100% - 40px));
      max-height: calc(100% - 40px);
      pointer-events: none;
      overflow-y: auto;
    }
    .sidebar-update {
      --wails-draggable: no-drag;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--side-tx);
      font: inherit;
      font-size: 10.5px;
      line-height: 1.5;
      text-align: left;
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
    .sidebar-update:hover {
      color: var(--cyan);
    }
    .sidebar-update:focus-visible {
      outline: 2px solid var(--cyan);
      outline-offset: 3px;
    }
    /* The icon strip's version: an icon with a dot, named by the same label. */
    .strip-update {
      --wails-draggable: no-drag;
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 36px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: var(--side-tx);
      font: inherit;
      cursor: pointer;
    }
    .strip-update:hover {
      background: rgba(255, 255, 255, 0.08);
      border-color: rgba(245, 247, 250, 0.16);
    }
    .strip-update:focus-visible {
      outline: 2px solid var(--busy-on-dark);
      outline-offset: 3px;
    }
    .strip-update .pi {
      font-size: 15px;
    }
    .strip-update::after {
      content: '';
      position: absolute;
      top: 6px;
      right: 8px;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--busy-on-dark);
      box-shadow: 0 0 0 2px rgb(10 18 40);
    }
    .update-details {
      width: min(340px, calc(100vw - 72px));
      color: var(--tx);
    }
    .update-details section {
      padding: 12px 0;
      border-bottom: 1px solid var(--border);
    }
    .update-details section:first-child {
      padding-top: 0;
    }
    .update-details section:last-child {
      padding-bottom: 0;
      border-bottom: 0;
    }
    .whats-new {
      pointer-events: auto;
      margin-bottom: 10px;
      padding: 12px 16px;
      border: 1px solid var(--border);
      border-radius: var(--r);
      background: var(--surf-2);
      color: var(--tx);
    }
    p {
      margin: 0 0 10px;
      font-size: 13px;
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    code {
      display: block;
      margin-bottom: 10px;
      font-size: 12px;
      overflow-wrap: anywhere;
    }
    details {
      margin-top: 10px;
      font-size: 12px;
    }
    summary {
      width: fit-content;
      cursor: pointer;
      color: var(--tx-2);
    }
    summary:focus-visible {
      outline: 2px solid var(--cyan);
      outline-offset: 3px;
    }
    details p {
      margin: 8px 0;
      font-size: 12px;
    }
    details code {
      margin-bottom: 0;
      user-select: all;
    }
  `,
  template: `
    @if (placement() !== 'page') {
      @if (updates.availableUpdates().length) {
        @if (placement() === 'strip') {
          <button
            type="button"
            #updateButton
            class="strip-update"
            aria-haspopup="dialog"
            [attr.aria-expanded]="details.overlayVisible"
            [attr.aria-label]="updates.sidebarLabel()"
            [pTooltip]="updates.sidebarLabel()"
            tooltipPosition="right"
            tooltipEvent="both"
            (click)="details.toggle($event)"
          >
            <i class="pi pi-arrow-circle-up" aria-hidden="true"></i>
          </button>
        } @else {
          <button
            type="button"
            #updateButton
            class="sidebar-update"
            aria-haspopup="dialog"
            [attr.aria-expanded]="details.overlayVisible"
            (click)="details.toggle($event)"
          >
            {{ updates.sidebarLabel() }}
          </button>
        }
      }
      <p-popover
        #details
        appendTo="body"
        ariaLabel="Available updates"
        (onHide)="returnFocusToButton()"
      >
        <div class="update-details">
          @for (notice of updates.availableUpdates(); track notice.kind) {
            <section [attr.aria-label]="notice.title" role="region">
              <p>{{ notice.title }}</p>
              <code>{{ notice.command }}</code>
              <div class="actions">
                @if (notice.releaseUrl) {
                  <a
                    pButton
                    size="small"
                    severity="secondary"
                    [href]="notice.releaseUrl"
                    (click)="openReleaseNotes($event, notice)"
                    >Release notes</a
                  >
                }
                <p-button
                  [label]="copied() === notice.kind ? 'Copied' : 'Copy upgrade command'"
                  size="small"
                  severity="secondary"
                  (click)="copyCommand(notice)"
                />
                <p-button
                  label="Dismiss"
                  size="small"
                  severity="secondary"
                  (click)="
                    updates.dismiss(notice.kind);
                    !updates.availableUpdates().length && details.hide()
                  "
                />
              </div>
              @if (error() === notice.kind) {
                <p role="alert">{{ errorMessage() }}</p>
              }
              @if (notice.channelSwitch; as channelSwitch) {
                <details>
                  <summary>How to switch to {{ channelSwitch.target }}</summary>
                  <p>The two versions cannot be installed together. Run in a terminal:</p>
                  <code>{{ channelSwitch.command }}</code>
                </details>
              }
            </section>
          }
        </div>
      </p-popover>
    } @else if (whatsNew(); as notice) {
      <section class="whats-new" role="status" [attr.aria-label]="notice.title">
        <p>{{ notice.title }}</p>
        <div class="actions">
          <a
            pButton
            size="small"
            severity="secondary"
            [href]="notice.releaseUrl"
            (click)="openReleaseNotes($event, notice)"
            >Release notes</a
          >
          <p-button
            label="Dismiss"
            size="small"
            severity="secondary"
            (click)="updates.dismiss(notice.kind)"
          />
        </div>
        @if (error() === notice.kind) {
          <p role="alert">{{ errorMessage() }}</p>
        }
      </section>
    }
  `,
})
export class UpdateNoticesComponent implements OnInit {
  private readonly updateButton = viewChild<ElementRef<HTMLButtonElement>>('updateButton');

  returnFocusToButton(): void {
    this.updateButton()?.nativeElement.focus({ preventScroll: true });
  }

  /** `strip` is the sidebar's icon-only form, shown while the sidebar is collapsed. */
  readonly placement = input<'sidebar' | 'strip' | 'page'>('sidebar');
  readonly updates = inject(UpdatesService);
  private readonly idleNotices = inject(IdleStopWarningService);
  readonly whatsNew = computed(() =>
    this.idleNotices.notices().length ? undefined : this.updates.whatsNew(),
  );
  readonly copied = signal('');
  readonly error = signal('');
  readonly errorMessage = signal('');
  ngOnInit(): void {
    void this.updates.start();
  }
  async openReleaseNotes(event: Event, notice: UpdateNotice): Promise<void> {
    event.preventDefault();
    try {
      await wailsApi.openUrlInDefaultBrowser(notice.releaseUrl);
      this.error.set('');
    } catch (error) {
      console.warn('Could not open release notes', error);
      this.error.set(notice.kind);
      this.errorMessage.set(
        'Could not open release notes. Copy the link address and open it in your browser.',
      );
    }
  }
  async copyCommand(notice: UpdateNotice): Promise<void> {
    try {
      await navigator.clipboard.writeText(notice.command);
      this.copied.set(notice.kind);
      this.error.set('');
    } catch {
      this.error.set(notice.kind);
      this.errorMessage.set('Could not copy the command. Select the text above to copy it.');
    }
  }
}
