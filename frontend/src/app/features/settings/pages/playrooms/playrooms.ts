import { EnvironmentService } from '../../../../core/services/environment';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { FieldDescriptionDirective } from '../../../../shared/directives/field-description';
import { FavouriteGitRepositoriesService } from '../../../../core/services/favourite-git-repositories';
import { Component, inject, signal } from '@angular/core';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import type { PlayroomTemplate } from '../../../../shared/models/playroom-template';
import { PlayroomTemplatesService } from '../../../../core/services/playroom-templates';
import { InputTextModule } from 'primeng/inputtext';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DefaultsPageComponent } from '../../../defaults/pages/defaults/defaults';

@Component({
  selector: 'app-playrooms-settings',
  imports: [
    PageHeadingDirective,
    ToggleSwitchModule,
    FieldDescriptionDirective,
    FormsModule,
    InputTextModule,
    ButtonModule,
    DefaultsPageComponent,
  ],
  templateUrl: './playrooms.html',
  styleUrls: ['../settings/settings-sections.css', './playrooms.css'],
})
export class PlayroomsSettingsComponent {
  readonly environment = inject(EnvironmentService);
  readonly favourites = inject(FavouriteGitRepositoriesService);
  readonly templates = inject(PlayroomTemplatesService);

  readonly renamingTemplate = signal('');
  readonly templateName = signal('');

  beginTemplateRename(template: PlayroomTemplate): void {
    this.renamingTemplate.set(template.name);
    this.templateName.set(template.name);
    setTimeout(() => {
      const input = document.getElementById('rename-template') as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }

  cancelTemplateRename(): void {
    this.renamingTemplate.set('');
    this.templateName.set('');
  }

  async saveTemplateName(template: PlayroomTemplate): Promise<void> {
    if (await this.templates.renameTemplate(template, this.templateName()))
      this.cancelTemplateRename();
  }

  constructor() {
    void this.templates.loadTemplates();
  }
}
