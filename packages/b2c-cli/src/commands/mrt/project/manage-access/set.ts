/*
 * Copyright (c) 2025, Salesforce, Inc.
 * SPDX-License-Identifier: Apache-2
 * For full license text, see the license.txt file in the repo root or http://www.apache.org/licenses/LICENSE-2.0
 */
import {Flags} from '@oclif/core';
import {MrtCommand} from '@salesforce/b2c-tooling-sdk/cli';
import {setStorefrontManageAccess, type UiManagedAt} from '@salesforce/b2c-tooling-sdk/operations/mrt';
import {t, withDocs} from '../../../../i18n/index.js';
import {confirm} from '../../../../prompts.js';

/**
 * JSON result of `mrt project manage-access set`.
 */
export interface ManageAccessSetResult {
  project: string;
  applied: boolean;
  changes: {
    ui?: UiManagedAt;
    scapi?: boolean;
    'legacy-mrt-api'?: boolean;
  };
}

const BOOLEAN_OPTIONS = ['true', 'false'] as const;

function parseBoolean(value: string | undefined): boolean | undefined {
  return value === undefined ? undefined : value === 'true';
}

/**
 * Change which surface manages an MRT project's storefront and its API access.
 */
export default class MrtProjectManageAccessSet extends MrtCommand<typeof MrtProjectManageAccessSet> {
  static aliases = ['mrt:storefront:manage-access:set'];

  static description = withDocs(
    t(
      'commands.mrt.project.manage-access.set.description',
      'Change where a storefront is managed (Runtime Admin or Business Manager) and whether SCAPI and direct MRT API access are enabled',
    ),
    '/cli/mrt.html#b2c-mrt-project-manage-access-set',
  );

  static enableJsonFlag = true;

  static examples = [
    '<%= config.bin %> <%= command.id %> -p my-storefront --ui b2c',
    '<%= config.bin %> <%= command.id %> -p my-storefront --ui b2c --scapi true --legacy-mrt-api false',
    '<%= config.bin %> <%= command.id %> -p my-storefront --legacy-mrt-api true --force',
  ];

  static flags = {
    ...MrtCommand.baseFlags,
    ui: Flags.string({
      description: 'Surface that manages the storefront: mrt (Runtime Admin) or b2c (Business Manager)',
      options: ['mrt', 'b2c'],
    }),
    scapi: Flags.string({
      description: 'Enable (true) or disable (false) the SCAPI MRT Admin API for the storefront',
      options: [...BOOLEAN_OPTIONS],
    }),
    'legacy-mrt-api': Flags.string({
      description: 'Allow (true) or block (false) direct MRT API read/writes for the storefront',
      options: [...BOOLEAN_OPTIONS],
    }),
    force: Flags.boolean({
      char: 'f',
      description: 'Skip confirmation prompt',
      default: false,
    }),
  };

  protected operations = {
    confirm,
    setStorefrontManageAccess,
  };

  async run(): Promise<ManageAccessSetResult> {
    this.requireMrtCredentials();

    const {mrtProject: project} = this.resolvedConfig.values;

    if (!project) {
      this.error(
        'MRT project is required. Provide --project/--storefront (-p/-s), set MRT_PROJECT, or set mrtProject in dw.json.',
      );
    }

    const {ui, scapi, 'legacy-mrt-api': legacyMrtApi, force} = this.flags;

    const changes: ManageAccessSetResult['changes'] = {};
    if (ui !== undefined) changes.ui = ui as UiManagedAt;
    if (scapi !== undefined) changes.scapi = parseBoolean(scapi);
    if (legacyMrtApi !== undefined) changes['legacy-mrt-api'] = parseBoolean(legacyMrtApi);

    if (Object.keys(changes).length === 0) {
      this.error(
        t(
          'commands.mrt.project.manage-access.set.noChanges',
          'Nothing to change. Provide at least one of --ui, --scapi, or --legacy-mrt-api.',
        ),
      );
    }

    if (!force && this.jsonEnabled()) {
      this.error(
        t(
          'commands.mrt.project.manage-access.set.forceRequired',
          'Use --force to apply manage-access changes with --json (no confirmation prompt is shown).',
        ),
      );
    }

    this.log(
      t('commands.mrt.project.manage-access.set.applying', 'Applying changes to storefront "{{project}}"...', {
        project,
      }),
    );

    if (!force) {
      const confirmed = await this.operations.confirm(
        t('commands.mrt.project.manage-access.set.confirm', 'Apply these changes?'),
      );
      if (!confirmed) {
        this.log(t('commands.mrt.project.manage-access.set.cancelled', 'No changes applied.'));
        return {project, applied: false, changes};
      }
    }

    await this.operations.setStorefrontManageAccess(
      {
        projectSlug: project,
        origin: this.resolvedConfig.values.mrtOrigin,
        uiManagedAt: changes.ui,
        scapiEnabled: changes.scapi,
        mrtApiEnabled: changes['legacy-mrt-api'],
      },
      this.getMrtAuth(),
    );

    this.log(t('commands.mrt.project.manage-access.set.applied', 'Changes applied.'));

    return {project, applied: true, changes};
  }
}
