/*
 * Copyright (c) 2025, Salesforce, Inc.
 * SPDX-License-Identifier: Apache-2
 * For full license text, see the license.txt file in the repo root or http://www.apache.org/licenses/LICENSE-2.0
 */
import type {
  StorefrontEnvironment,
  StorefrontManageAccess,
  UiManagedAt,
} from '@salesforce/b2c-tooling-sdk/operations/mrt';

/**
 * Manage-access state using the CLI's user-facing keys.
 */
export interface ManageAccessState {
  ui: UiManagedAt;
  scapi: boolean | null;
  'legacy-mrt-api': boolean | null;
}

/**
 * JSON result of `mrt project manage-access get`.
 */
export interface ManageAccessGetResult extends ManageAccessState {
  project: string;
  environments: StorefrontEnvironment[];
  instances: string[];
}

const UI_EXPLANATIONS: Record<UiManagedAt, string> = {
  mrt: 'Managed in Runtime Admin. BM Dev Workspace is read-only for this storefront.',
  b2c: 'Managed in Business Manager. Runtime Admin is read-only for this storefront.',
};

const SCAPI_EXPLANATIONS = {
  true: 'SCAPI MRT Admin API available for this storefront.',
  false: 'SCAPI MRT Admin API not available for this storefront.',
};

const LEGACY_EXPLANATIONS = {
  true: 'Direct MRT API read/writes allowed.',
  false: 'Direct MRT API read/writes blocked.',
};

const UNKNOWN_EXPLANATION = 'Not reported by the server.';

const NO_WRITE_PATH_WARNING =
  '[!] No write path anywhere: SCAPI and direct MRT API access are both off for this storefront.';

/**
 * Maps SDK manage-access fields to the CLI's user-facing keys.
 */
export function toManageAccessState(access: StorefrontManageAccess): ManageAccessState {
  return {
    ui: access.uiManagedAt,
    scapi: access.scapiEnabled,
    'legacy-mrt-api': access.mrtApiEnabled,
  };
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function explainBoolean(value: boolean | null, explanations: {true: string; false: string}): [string, string] {
  if (value === null) return ['unknown', UNKNOWN_EXPLANATION];
  return [String(value), explanations[`${value}`]];
}

/**
 * Formats manage-access state as human-readable text.
 */
export function formatManageAccess(result: ManageAccessGetResult): string {
  const state: ManageAccessState = {ui: result.ui, scapi: result.scapi, 'legacy-mrt-api': result['legacy-mrt-api']};

  const rows: [string, string][] = [
    [`ui: ${state.ui}`, UI_EXPLANATIONS[state.ui]],
    ...[
      ['scapi', explainBoolean(state.scapi, SCAPI_EXPLANATIONS)] as const,
      ['legacy-mrt-api', explainBoolean(state['legacy-mrt-api'], LEGACY_EXPLANATIONS)] as const,
    ].map(([key, [value, explanation]]): [string, string] => [`${key}: ${value}`, explanation]),
  ];
  const labelWidth = Math.max(...rows.map(([label]) => label.length));

  const lines = [
    `Storefront: ${result.project}`,
    `Resolved across ${plural(result.instances.length, 'instance')} / ${plural(result.environments.length, 'environment')}`,
    '',
    JSON.stringify(state, null, 2),
    '',
    ...rows.map(([label, explanation]) => `${label.padEnd(labelWidth)} -> ${explanation}`),
  ];

  if (state.scapi === false && state['legacy-mrt-api'] === false) {
    lines.push('', NO_WRITE_PATH_WARNING);
  }

  if (result.environments.length > 0) {
    lines.push('', ...formatEnvironments(result.environments));
  }

  return lines.join('\n');
}

/**
 * Formats the "Environments:" block listing each environment and its B2C instance.
 */
export function formatEnvironments(environments: StorefrontEnvironment[]): string[] {
  if (environments.length === 0) return [];
  const slugWidth = Math.max(...environments.map((e) => e.slug.length));
  return [
    'Environments:',
    ...environments.map((e) => `  ${e.slug.padEnd(slugWidth)}  ${e.instanceId ?? '(no B2C instance connected)'}`),
  ];
}

/**
 * Formats the "Resolving instances..." summary line.
 */
export function formatResolvedSummary(
  project: string,
  environments: StorefrontEnvironment[],
  instances: string[],
): string {
  return `Resolving instances for "${project}"... found ${plural(environments.length, 'environment')} across ${plural(instances.length, 'instance')}.`;
}

/**
 * Manage-access values requested by `manage-access set`. Omitted keys are not requested.
 */
export type ManageAccessChanges = Partial<{
  ui: UiManagedAt;
  scapi: boolean;
  'legacy-mrt-api': boolean;
}>;

/**
 * A requested manage-access key with its current and requested values.
 */
export interface ManageAccessPlanEntry {
  key: keyof ManageAccessState;
  from: boolean | null | UiManagedAt;
  to: boolean | UiManagedAt;
  changed: boolean;
}

const PLAN_KEYS: (keyof ManageAccessState)[] = ['ui', 'scapi', 'legacy-mrt-api'];

/**
 * Compares requested values with the current state. Only requested keys are returned.
 */
export function planManageAccessChanges(
  current: ManageAccessState,
  requested: ManageAccessChanges,
): ManageAccessPlanEntry[] {
  return PLAN_KEYS.flatMap((key) => {
    const to = requested[key];
    if (to === undefined) return [];
    const from = current[key];
    return [{key, from, to, changed: from !== to}];
  });
}

/**
 * Docs links shown in manage-access warnings.
 * TODO: replace placeholders with the published docs URLs.
 */
const DOCS_LINKS = {
  bmRoles: '<link>',
  scapiClient: '<link>',
  mrtApiDeprecation: '<link>',
};

const UI_DISPLAY: Record<UiManagedAt, string> = {
  mrt: 'runtime-admin',
  b2c: 'business-manager',
};

interface PlanNote {
  marker: '[!]' | '[i]';
  lines: string[];
}

function displayValue(key: keyof ManageAccessState, value: boolean | null | UiManagedAt): string {
  if (value === null) return 'unknown';
  if (key === 'ui') return UI_DISPLAY[value as UiManagedAt];
  return String(value);
}

function planNote(entry: ManageAccessPlanEntry): PlanNote | undefined {
  const {key, to, changed} = entry;

  if (key === 'ui') {
    if (!changed) return undefined;
    return to === 'b2c'
      ? {
          marker: '[!]',
          lines: [
            'Runtime Admin becomes READ-ONLY for this storefront. BM users need a',
            'role with Storefront management permission to continue managing it.',
            'This command does not create BM roles for you.',
            `Docs: Creating BM roles -> ${DOCS_LINKS.bmRoles}`,
          ],
        }
      : {
          marker: '[!]',
          lines: ['Business Manager becomes READ-ONLY for this storefront. Manage it in', 'Runtime Admin from now on.'],
        };
  }

  if (key === 'scapi') {
    if (!changed) return undefined;
    return to
      ? {
          marker: '[i]',
          lines: [
            'SCAPI MRT Admin API becomes available. Requires an API client with',
            'storefront scope, or client requests will be blocked.',
            `Docs: Setting up a SCAPI API client -> ${DOCS_LINKS.scapiClient}`,
            "Run `b2c am clients create` if you haven't already.",
          ],
        }
      : {
          marker: '[!]',
          lines: [
            'SCAPI MRT Admin API becomes unavailable for this storefront. SCAPI',
            'client requests for it will be blocked.',
          ],
        };
  }

  if (to) {
    return {
      marker: '[!]',
      lines: [
        `Direct MRT API access ${changed ? 'becomes allowed' : 'remains allowed for now'}. This may show a`,
        'deprecation warning depending on the current MRT API deprecation',
        `timeline. Docs: MRT API deprecation timeline -> ${DOCS_LINKS.mrtApiDeprecation}`,
      ],
    };
  }
  if (!changed) return undefined;
  return {
    marker: '[!]',
    lines: [
      'Direct MRT API read/writes become blocked for this storefront. Tools',
      'and scripts that call the MRT API directly will fail.',
    ],
  };
}

/**
 * Formats the before/after block shown before confirming `manage-access set`.
 *
 * @param entries - Requested keys from {@link planManageAccessChanges}
 * @param after - Resulting state once the changes are applied
 */
export function formatManageAccessPlan(entries: ManageAccessPlanEntry[], after: ManageAccessState): string[] {
  const hasChanges = entries.some((e) => e.changed);
  const lines: string[] = [
    hasChanges
      ? 'The following will change, across ALL environments/instances above:'
      : 'Nothing to change. The storefront already has the requested values:',
  ];

  for (const entry of entries) {
    const from = displayValue(entry.key, entry.from);
    const to = displayValue(entry.key, entry.to);
    lines.push('', entry.changed ? `  ${entry.key}: ${from} -> ${to}` : `  ${entry.key}: ${to} (unchanged)`);

    const note = planNote(entry);
    if (note) {
      const [first, ...rest] = note.lines;
      lines.push(`    ${note.marker} ${first}`, ...rest.map((line) => `        ${line}`));
    }
  }

  if (hasChanges && after.scapi === false && after['legacy-mrt-api'] === false) {
    lines.push('', '[!] No write path anywhere: SCAPI and direct MRT API access will both be off for this storefront.');
  }

  return lines;
}
