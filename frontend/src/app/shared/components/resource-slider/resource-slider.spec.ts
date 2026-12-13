import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Slider } from 'primeng/slider';
import { ResourceSliderComponent } from './resource-slider';

describe('Create playroom resource sliders', () => {
  function render(resource: 'CPU' | 'Memory' | 'Disk', maximum: string, guaranteed?: string) {
    const fixture = TestBed.createComponent(ResourceSliderComponent);
    fixture.componentRef.setInput('resource', resource);
    fixture.componentRef.setInput('maximum', maximum);
    fixture.componentRef.setInput('guaranteed', guaranteed);
    fixture.componentInstance.guaranteedChange.subscribe((value) => {
      fixture.componentRef.setInput('guaranteed', value);
    });
    fixture.detectChanges();
    const slider = fixture.debugElement.query(By.directive(Slider)).componentInstance as Slider;
    const root = fixture.nativeElement as HTMLElement;
    const button = (name: string) =>
      root.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!;
    const handle = (name: string) =>
      root.querySelector<HTMLElement>(`[role="slider"][aria-label="${name}"]`)!;
    return { fixture, slider, button, handle, component: fixture.componentInstance };
  }

  it('snaps a disk drag to the nearest supported stop', async () => {
    const { fixture, slider, component, handle } = render('Disk', '1Gi');
    slider.onSlideEnd.emit({ originalEvent: new Event('mouseup'), value: 3.49 });
    expect(component.maximum()).toBe('10Gi');

    slider.onSlideEnd.emit({ originalEvent: new Event('mouseup'), value: 3.51 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.maximum()).toBe('20Gi');
    expect(handle('Disk').getAttribute('aria-valuetext')).toBe('20 GiB');
  });

  it('disables the CPU maximum stepper at both Easy bounds and moves between stops', async () => {
    const { fixture, component, button, handle } = render('CPU', '250m');
    const decrease = button('Decrease CPU maximum');
    const increase = button('Increase CPU maximum');
    expect(decrease.disabled).toBe(true);
    expect(increase.disabled).toBe(false);

    increase.click();
    fixture.detectChanges();
    expect(component.maximum()).toBe('500m');
    expect(decrease.disabled).toBe(false);

    await fixture.whenStable();
    handle('CPU maximum').dispatchEvent(new KeyboardEvent('keydown', { code: 'End' }));
    fixture.detectChanges();
    expect(component.maximum()).toBe('16');
    expect(increase.disabled).toBe(true);
    expect(decrease.disabled).toBe(false);
  });

  it('uses the supported stops for each CPU handle and keeps both None stops', async () => {
    const { fixture, component, button, handle } = render('CPU', 'none', 'none');
    await fixture.whenStable();
    expect(handle('CPU guaranteed').getAttribute('aria-valuetext')).toBe('None');
    expect(handle('CPU maximum').getAttribute('aria-valuetext')).toBe('None');
    expect(button('Decrease CPU guaranteed').disabled).toBe(true);
    expect(button('Decrease CPU maximum').disabled).toBe(true);

    button('Increase CPU guaranteed').click();
    button('Increase CPU maximum').click();
    fixture.detectChanges();
    expect(component.guaranteed()).toBe('100m');
    expect(component.maximum()).toBe('250m');
    expect(handle('CPU guaranteed').getAttribute('aria-valuetext')).toBe('0.1 CPU');
    expect(handle('CPU maximum').getAttribute('aria-valuetext')).toBe('0.25 CPU');

    button('Increase CPU guaranteed').click();
    fixture.detectChanges();
    expect(component.guaranteed()).toBe('250m');
    expect(button('Increase CPU guaranteed').disabled).toBe(true);
  });

  it('keeps a legacy maximum until the user picks a supported stop', () => {
    const { component, button } = render('Memory', '6Gi');
    expect(component.maximum()).toBe('6Gi');
    button('Increase Memory maximum').click();
    expect(component.maximum()).toBe('8Gi');
  });
});
