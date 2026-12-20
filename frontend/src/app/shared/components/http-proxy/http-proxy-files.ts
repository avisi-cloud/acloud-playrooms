import { Component, computed, effect, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { wailsApi } from '../../../core/services/wails-api';
import { PLAYROOM_OPTION_TEXTS } from '../../data';
import {
  HTTP_PROXY_MAX_FILE_BYTES,
  httpProxyFilesProblem,
  splitHttpProxyFile,
} from '../../utils/http-proxy';
import { InfoTipComponent } from '../info-tip/info-tip';

@Component({
  selector: 'app-http-proxy-files',
  imports: [FormsModule, ButtonModule, InputTextModule, InfoTipComponent],
  templateUrl: './http-proxy-files.html',
  styleUrl: './http-proxy.css',
})
export class HttpProxyFilesComponent {
  readonly files = model.required<string[]>();
  readonly fileOptions = PLAYROOM_OPTION_TEXTS['http-proxy-file'];
  readonly rows = computed(() => this.files().filter(Boolean).map(splitHttpProxyFile));
  private readonly paths = computed(() => this.rows().map((row) => row.local), {
    equal: (before, after) =>
      before.length === after.length && before.every((path, i) => path === after[i]),
  });
  private readonly sizes = signal<Record<string, number | undefined> | null>(null);
  readonly choosing = signal(false);
  readonly pickerError = signal('');
  readonly problem = computed(() => httpProxyFilesProblem(this.files()));
  readonly limitExceeded = computed(() => (this.totalBytes() ?? 0) > HTTP_PROXY_MAX_FILE_BYTES);
  readonly totalBytes = computed(() => {
    const sizes = this.sizes();
    const rows = this.rows();
    let total = 0;
    for (const { local } of rows) {
      const size = sizes?.[local];
      if (size === undefined) return null;
      total += size;
    }
    return total;
  });
  readonly sizeLabel = computed(() => {
    const size = this.totalBytes();
    return size === null ? 'File total not reported' : `${size.toLocaleString()} bytes / 1 MiB`;
  });

  constructor() {
    effect((onCleanup) => {
      const paths = this.paths();
      let active = true;
      onCleanup(() => {
        active = false;
      });
      this.sizes.set(null);
      if (!paths.length) return;
      void wailsApi.httpProxyFileSizes(paths).then(
        (sizes) => {
          if (active) this.sizes.set(sizes);
        },
        () => {
          if (active) this.sizes.set(null);
        },
      );
    });
  }

  async addFile(): Promise<void> {
    this.choosing.set(true);
    this.pickerError.set('');
    try {
      const path = await wailsApi.pickHttpProxyFile(false);
      if (path) this.files.update((files) => [...files.filter(Boolean), path + ':']);
    } catch {
      this.pickerError.set('Could not open the file picker. Try again.');
    } finally {
      this.choosing.set(false);
    }
  }

  setDestination(index: number, local: string, destination: string, input: HTMLInputElement): void {
    if (destination.includes(':')) {
      this.pickerError.set('A path in the proxy cannot contain a colon.');
      input.value = splitHttpProxyFile(this.files().filter(Boolean)[index]).destination;
      return;
    }
    this.pickerError.set('');
    this.files.update((files) =>
      files
        .filter(Boolean)
        .map((entry, current) => (current === index ? `${local}:${destination}` : entry)),
    );
  }

  removeFile(index: number): void {
    this.files.update((files) => files.filter(Boolean).filter((_, current) => current !== index));
  }
}
