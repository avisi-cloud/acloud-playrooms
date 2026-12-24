import { Component, ElementRef, afterRenderEffect, inject } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { EveningStopService } from '../../../core/services/evening-stop';
import { IdleStopWarningService } from '../../../core/services/idle-stop-warning';

@Component({
  selector: 'app-schedule-notices',
  imports: [ButtonModule],
  styles: `
    :host {
      position: absolute;
      z-index: 20;
      top: 20px;
      right: 20px;
      width: min(420px, calc(100% - 40px));
      max-height: calc(100% - 40px);
      pointer-events: none;
      overflow-y: auto;
    }
    section {
      pointer-events: auto;
      margin: 0 0 10px;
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
    .reminder-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
  `,
  template: `
    @for (notice of idle.notices(); track notice.id) {
      <section
        class="schedule-notice idle-stop-notice"
        role="status"
        tabindex="-1"
        [attr.aria-label]="'Playroom notice: ' + notice.title"
      >
        <p>{{ notice.title }}</p>
        <div class="reminder-actions">
          @if (notice.kind === 'warning') {
            <p-button
              label="Keep running 2 hours"
              size="small"
              [disabled]="idle.busy()"
              (click)="idle.keepRunning(notice)"
            />
          } @else {
            <p-button
              label="Start"
              size="small"
              [disabled]="idle.busy()"
              (click)="idle.start(notice)"
            />
            <p-button
              label="Connect"
              size="small"
              severity="secondary"
              [disabled]="idle.busy()"
              (click)="idle.connect(notice)"
            />
          }
          <p-button
            label="Dismiss"
            size="small"
            severity="secondary"
            (click)="idle.dismiss(notice.id)"
          />
        </div>
      </section>
    }
    @for (notice of schedule.notices(); track notice.ID) {
      <section
        class="schedule-notice"
        role="status"
        tabindex="-1"
        [attr.aria-label]="'Playroom reminder: ' + notice.Title"
      >
        <p>{{ notice.Title }}</p>
        <div class="reminder-actions">
          @if (notice.Kind === 'warning') {
            <p-button
              label="Snooze 1 hour"
              size="small"
              [disabled]="schedule.busy()"
              (click)="schedule.act(notice.ID, 'snooze')"
            />
            <p-button
              label="Keep running tonight"
              size="small"
              severity="secondary"
              [disabled]="schedule.busy()"
              (click)="schedule.act(notice.ID, 'keep-tonight')"
            />
          } @else {
            <p-button
              label="Stop"
              size="small"
              [disabled]="schedule.busy()"
              (click)="schedule.act(notice.ID, 'stop')"
            />
          }
          <p-button
            label="Dismiss"
            size="small"
            severity="secondary"
            (click)="schedule.dismiss(notice.ID)"
          />
        </div>
      </section>
    }
  `,
})
export class ScheduleNoticesComponent {
  readonly schedule = inject(EveningStopService);
  readonly idle = inject(IdleStopWarningService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  constructor() {
    let shown = 0;
    // A removed notice must not drop keyboard focus onto the page body while others remain.
    afterRenderEffect(() => {
      const count = this.schedule.notices().length + this.idle.notices().length;
      const removed = count < shown;
      shown = count;
      if (removed && document.activeElement === document.body) {
        this.host.nativeElement.querySelector<HTMLElement>('section')?.focus();
      }
    });
  }
}
