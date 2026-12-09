import { Component, inject } from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { FieldDescriptionDirective } from '../../../../shared/directives/field-description';
import { EnvironmentService } from '../../../../core/services/environment';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { AcloudBinaryCardComponent } from '../../components/acloud-binary/acloud-binary';
import { TailscaleBinaryCardComponent } from '../../components/tailscale-binary/tailscale-binary';
import { T3CodePathCardComponent } from '../../components/t3-code-path/t3-code-path';

@Component({
  selector: 'app-tools-settings',
  imports: [
    PageHeadingDirective,
    TitleCasePipe,
    FieldDescriptionDirective,
    FormsModule,
    ButtonModule,
    RouterLink,
    ToggleSwitchModule,
    AcloudBinaryCardComponent,
    TailscaleBinaryCardComponent,
    T3CodePathCardComponent,
  ],
  templateUrl: './tools.html',
  styleUrls: ['../settings/settings-sections.css', './tools.css'],
})
export class ToolsSettingsComponent {
  readonly environment = inject(EnvironmentService);
  readonly session = inject(AcloudSessionService);
}
