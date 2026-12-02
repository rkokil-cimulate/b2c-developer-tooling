/*
 * Copyright (c) 2025, Salesforce, Inc.
 * SPDX-License-Identifier: Apache-2
 * For full license text, see the license.txt file in the repo root or http://www.apache.org/licenses/LICENSE-2.0
 */
import {Flags} from '@oclif/core';
import {MrtCommand} from '@salesforce/b2c-tooling-sdk/cli';
import {
  getStorefrontManageAccess,
  setStorefrontManageAccess,
  type StorefrontEnvironment,
  type UiManagedAt,
} from '@salesforce/b2c-tooling-sdk/operations/mrt';
import {t, withDocs} from '../../../../i18n/index.js';
import {confirm} from '../../../../prompts.js';
import {
  formatEnvironments,
  formatManageAccessApplied,
  formatManageAccessPlan,
  formatResolvedSummary,
  planManageAccessChanges,
  toManageAccessState,
  type ManageAccessChanges,
  type ManageAccessState,
} from '../../../../utils/mrt/manage-access.js';

/**
 * JSON result of `mrt project manage-access set`.
 */
export interface ManageAccessSetResult {
  project: string;
  /** Whether the changes were written. */
  applied: boolean;
  /** State before the command ran. */
  before: ManageAccessState;
  /** State after the command (equals `before` when nothing was applied). */
  after: ManageAccessState;
  /** Keys whose value changed (the keys sent in the update). */
  changed: (keyof ManageAccessState)[];
  /** Requested keys that already had the requested value. */
  unchanged: (keyof ManageAccessState)[];
  environments: StorefrontEnvironment[];
  instances: string[];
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
    getStorefrontManageAccess,
    setStorefrontManageAccess,
  };

  async run(): Promise<ManageAccessSetResult> {
    this.requireMrtCredentials();

    const {mrtProject: project, mrtOrigin: origin} = this.resolvedConfig.values;

    if (!project) {
      this.error(
        'MRT project is required. Provide --project/--storefront (-p/-s), set MRT_PROJECT, or set mrtProject in dw.json.',
      );
    }

    const {ui, scapi, 'legacy-mrt-api': legacyMrtApi, force} = this.flags;

    const requested: ManageAccessChanges = {};
    if (ui !== undefined) requested.ui = ui as UiManagedAt;
    if (scapi !== undefined) requested.scapi = parseBoolean(scapi);
    if (legacyMrtApi !== undefined) requested['legacy-mrt-api'] = parseBoolean(legacyMrtApi);

    if (Object.keys(requested).length === 0) {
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

    const auth = this.getMrtAuth();
    const access = await this.operations.getStorefrontManageAccess({projectSlug: project, origin}, auth);
    const before = toManageAccessState(access);
    const plan = planManageAccessChanges(before, requested);
    const changedEntries = plan.filter((e) => e.changed);
    const after: ManageAccessState = {...before, ...requested};

    const result = (applied: boolean): ManageAccessSetResult => ({
      project: access.slug,
      applied,
      before,
      after: applied ? after : before,
      changed: changedEntries.map((e) => e.key),
      unchanged: plan.filter((e) => !e.changed).map((e) => e.key),
      environments: access.environments,
      instances: access.instanceIds,
    });

    const envLines = formatEnvironments(access.environments);
    this.log(
      [
        formatResolvedSummary(access.slug, access.environments, access.instanceIds),
        ...(envLines.length > 0 ? ['', ...envLines] : []),
        '',
        ...formatManageAccessPlan(plan, after),
        '',
      ].join('\n'),
    );

    if (changedEntries.length === 0) {
      return result(false);
    }

    if (!force) {
      const confirmed = await this.operations.confirm(
        t('commands.mrt.project.manage-access.set.confirm', 'Apply these changes?'),
      );
      if (!confirmed) {
        this.log(t('commands.mrt.project.manage-access.set.cancelled', 'No changes applied.'));
        return result(false);
      }
    }

    await this.operations.setStorefrontManageAccess(
      {
        projectSlug: project,
        origin,
        uiManagedAt: changedEntries.some((e) => e.key === 'ui') ? requested.ui : undefined,
        scapiEnabled: changedEntries.some((e) => e.key === 'scapi') ? requested.scapi : undefined,
        mrtApiEnabled: changedEntries.some((e) => e.key === 'legacy-mrt-api') ? requested['legacy-mrt-api'] : undefined,
      },
      auth,
    );

    this.log(formatManageAccessApplied(access.slug, changedEntries, access.instanceIds));

    return result(true);
  }
}
