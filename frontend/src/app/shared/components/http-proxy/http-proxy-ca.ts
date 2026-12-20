import { Component, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { wailsApi } from '../../../core/services/wails-api';
import type { HttpProxyCAMode } from '../../models/playroom';

export type HttpProxyCAAction = HttpProxyCAMode | 'keep' | 'remove';

@Component({
  selector: 'app-http-proxy-ca',
  imports: [FormsModule, ButtonModule, InputTextModule],
  templateUrl: './http-proxy-ca.html',
  styleUrl: './http-proxy.css',
})
export class HttpProxyCAComponent {
  readonly mode = model.required<HttpProxyCAAction>();
  readonly directory = model.required<string>();
  readonly file = model.required<string>();
  readonly updating = input(false);
  readonly choosing = signal(false);
  readonly pickerError = signal('');
  readonly caChoices: { mode: HttpProxyCAAction; label: string }[] = [
    { mode: 'none', label: 'None' },
    { mode: 'keep', label: 'Keep as is' },
    { mode: 'generate', label: 'Generate a CA' },
    { mode: 'certificate', label: 'Use my CA certificate' },
    { mode: 'remove', label: 'Remove CA' },
  ];

  async chooseCertificate(): Promise<void> {
    this.choosing.set(true);
    this.pickerError.set('');
    try {
      const path = await wailsApi.pickHttpProxyFile(true);
      if (path) this.file.set(path);
    } catch {
      this.pickerError.set('Could not open the file picker. Try again.');
    } finally {
      this.choosing.set(false);
    }
  }
}
