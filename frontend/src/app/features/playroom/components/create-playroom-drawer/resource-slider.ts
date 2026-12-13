import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Slider, SliderChangeEvent, SliderSlideEndEvent } from 'primeng/slider';
import { PLAYROOM_RESOURCE_SETTINGS } from '../../../../shared/data/playroom-resource-settings';
import { parseResourceQuantity } from '../../../../shared/utils/requested-resources';

export type Resource = 'CPU' | 'Memory' | 'Disk';
type Handle = 'guaranteed' | 'maximum';

const MAXIMUM_STOPS: Record<Resource, string[]> = {
  CPU: PLAYROOM_RESOURCE_SETTINGS['cpu-limit'],
  Memory: PLAYROOM_RESOURCE_SETTINGS['memory-limit'],
  Disk: PLAYROOM_RESOURCE_SETTINGS.storage,
};

export const GUARANTEED_STOPS: Record<Exclude<Resource, 'Disk'>, string[]> = {
  CPU: PLAYROOM_RESOURCE_SETTINGS['cpu-request'],
  Memory: PLAYROOM_RESOURCE_SETTINGS['memory-request'],
};

export function resourceValueLabel(resource: Resource, value: string): string {
  if (!value) return 'Not reported';
  if (value === 'none') return 'None';
  if (resource === 'CPU') {
    const cores = parseResourceQuantity(value);
    return cores === null ? value : `${cores} CPU`;
  }
  return value.replace(/^(\d+(?:\.\d+)?)([KMGTPE]i)$/, '$1 $2B');
}

@Component({
  selector: 'app-resource-slider',
  imports: [FormsModule, NgTemplateOutlet, Slider],
  templateUrl: './resource-slider.html',
  styleUrl: './resource-slider.css',
})
export class ResourceSliderComponent {
  readonly resource = input.required<Resource>();
  readonly maximum = model.required<string>();
  readonly guaranteed = input<string>();
  readonly guaranteedChange = output<string>();
  readonly range = computed(() => this.guaranteed() !== undefined);
  readonly maximumStops = computed(() => {
    const stops = MAXIMUM_STOPS[this.resource()];
    return !this.range() && this.resource() === 'CPU' ? stops.slice(1) : stops;
  });
  readonly guaranteedStops = computed(() => {
    const resource = this.resource();
    return resource === 'Disk' ? [] : GUARANTEED_STOPS[resource];
  });
  readonly stops = computed(() => {
    if (!this.range()) return this.maximumStops();
    return [...new Set([...this.guaranteedStops(), ...this.maximumStops()])].sort(
      (left, right) => (parseResourceQuantity(left) ?? -1) - (parseResourceQuantity(right) ?? -1),
    );
  });

  readonly lastIndex = computed(() => this.stops().length - 1);
  readonly sliderModel = computed(() => this.sliderPositions());
  readonly passThrough = computed(() => ({
    handle: {
      'aria-label': this.handleName('maximum'),
      'aria-valuetext': this.label(this.maximum()),
    },
    startHandler: {
      'aria-label': this.handleName('guaranteed'),
      'aria-valuenow': this.position(this.guaranteed() ?? ''),
      'aria-valuetext': this.label(this.guaranteed() ?? ''),
    },
    endHandler: {
      'aria-label': this.handleName('maximum'),
      'aria-valuenow': this.position(this.maximum()),
      'aria-valuetext': this.label(this.maximum()),
    },
  }));

  label(value: string): string {
    return resourceValueLabel(this.resource(), value);
  }

  handleName(handle: Handle): string {
    return this.resource() === 'Disk' ? 'Disk' : `${this.resource()} ${handle}`;
  }

  private valueOf(handle: Handle): string {
    return handle === 'guaranteed' ? this.guaranteed()! : this.maximum();
  }

  private sliderPositions(): number | number[] {
    const maximum = this.position(this.maximum());
    const guaranteed = this.guaranteed();
    return guaranteed === undefined ? maximum : [this.position(guaranteed), maximum];
  }

  private position(value: string): number {
    const index = this.stops().indexOf(value);
    if (index >= 0) return index;
    const quantity = parseResourceQuantity(value);
    if (quantity === null) return 0;
    return this.stops().indexOf(this.closestStop(this.stops(), quantity, parseResourceQuantity));
  }

  private closestStop(
    stops: string[],
    target: number,
    position: (stop: string) => number | null,
  ): string {
    return stops.reduce((closest, stop) => {
      const current = position(stop);
      const previous = position(closest);
      return current !== null &&
        (previous === null || Math.abs(target - current) <= Math.abs(target - previous))
        ? stop
        : closest;
    });
  }

  private allowedStops(handle: Handle): string[] {
    const stops = handle === 'guaranteed' ? this.guaranteedStops() : this.maximumStops();
    if (!this.range()) return stops;
    const other = parseResourceQuantity(
      this.valueOf(handle === 'guaranteed' ? 'maximum' : 'guaranteed'),
    );
    if (other === null) return stops;
    return stops.filter((stop) => {
      const quantity = parseResourceQuantity(stop);
      return quantity === null || (handle === 'guaranteed' ? quantity <= other : quantity >= other);
    });
  }

  stepTarget(handle: Handle, direction: -1 | 1): string | undefined {
    const current = this.valueOf(handle);
    const stops = this.allowedStops(handle);
    const quantity = parseResourceQuantity(current);
    if (current !== 'none' && quantity === null) return direction === 1 ? stops[0] : undefined;
    const candidates = direction === 1 ? stops : [...stops].reverse();
    return candidates.find(
      (stop) => direction * ((parseResourceQuantity(stop) ?? -1) - (quantity ?? -1)) > 0,
    );
  }

  setValue(handle: Handle, value: string): void {
    if (handle === 'guaranteed') this.guaranteedChange.emit(value);
    else this.maximum.set(value);
  }

  private activeHandle(slider: Slider): Handle {
    return this.range() && slider.handleIndex === 0 ? 'guaranteed' : 'maximum';
  }

  onSlideEnd(slider: Slider, event: SliderSlideEndEvent): void {
    const handle = this.activeHandle(slider);
    const position = event.values?.[slider.handleIndex] ?? event.value;
    if (position === undefined) return;
    this.setValue(
      handle,
      this.closestStop(this.allowedStops(handle), position, (stop) => this.stops().indexOf(stop)),
    );
    slider.writeValue(this.sliderPositions());
  }

  onSliderChange(slider: Slider, event: SliderChangeEvent): void {
    if (!(event.event instanceof KeyboardEvent)) return;
    const handle = this.activeHandle(slider);
    const stops = this.allowedStops(handle);
    const key = event.event.code;
    const target =
      key === 'Home'
        ? stops[0]
        : key === 'End'
          ? stops.at(-1)
          : this.stepTarget(handle, ['ArrowRight', 'ArrowUp', 'PageUp'].includes(key) ? 1 : -1);
    if (target !== undefined) this.setValue(handle, target);
    slider.writeValue(this.sliderPositions());
  }
}
