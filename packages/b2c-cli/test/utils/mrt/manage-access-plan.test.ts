/*
 * Copyright (c) 2025, Salesforce, Inc.
 * SPDX-License-Identifier: Apache-2
 * For full license text, see the license.txt file in the repo root or http://www.apache.org/licenses/LICENSE-2.0
 */

import {expect} from 'chai';
import {
  formatManageAccessPlan,
  formatResolvedSummary,
  planManageAccessChanges,
  type ManageAccessState,
} from '../../../src/utils/mrt/manage-access.js';

const CURRENT: ManageAccessState = {ui: 'mrt', scapi: false, 'legacy-mrt-api': true};

const BM_ROLES_LINK = 'https://help.salesforce.com/s/articleView?id=cc.b2c_creating_roles.htm';
const DEPRECATION_LINK =
  'https://developer.salesforce.com/docs/commerce/pwa-kit-managed-runtime/references/about-pwa-kit-managed-runtime/feature-retirement.html';

function render(requested: Parameters<typeof planManageAccessChanges>[1], current = CURRENT): string {
  const plan = planManageAccessChanges(current, requested);
  return formatManageAccessPlan(plan, {...current, ...requested}).join('\n');
}

describe('utils/mrt/manage-access plan', () => {
  describe('planManageAccessChanges', () => {
    it('returns every key in a fixed order; unrequested keys are unchanged', () => {
      expect(planManageAccessChanges(CURRENT, {'legacy-mrt-api': true, ui: 'b2c'})).to.deep.equal([
        {key: 'ui', from: 'mrt', to: 'b2c', changed: true},
        {key: 'scapi', from: false, to: false, changed: false},
        {key: 'legacy-mrt-api', from: true, to: true, changed: false},
      ]);
    });

    it('treats an unknown current value as changed when requested', () => {
      const scapi = planManageAccessChanges({...CURRENT, scapi: null}, {scapi: false}).find((e) => e.key === 'scapi');
      expect(scapi).to.deep.equal({key: 'scapi', from: null, to: false, changed: true});
    });
  });

  describe('formatManageAccessPlan', () => {
    it('renders changes with notes, then unchanged flags', () => {
      expect(render({ui: 'b2c', scapi: true, 'legacy-mrt-api': true})).to.equal(
        [
          'The following will change, across ALL environments/instances above:',
          '',
          '  ui: mrt -> b2c',
          '    [!] Runtime Admin becomes READ-ONLY for this storefront. BM users need a',
          '        role with Storefront management permission to continue managing it.',
          '        This command does not create BM roles for you.',
          `        Docs: Creating BM roles -> ${BM_ROLES_LINK}`,
          '',
          '  scapi: false -> true',
          '    [i] SCAPI MRT Admin API becomes available. Requires an API client with',
          '        storefront scope, or client requests will be blocked.',
          '        Docs: Setting up a SCAPI API client -> <link>',
          "        Run `b2c am clients create` if you haven't already.",
          '',
          '  legacy-mrt-api: true (unchanged)',
        ].join('\n'),
      );
    });

    it('lists unrequested flags as unchanged, grouped without notes', () => {
      expect(render({ui: 'b2c'}, {...CURRENT, scapi: true})).to.match(
        /\n\n {2}scapi: true \(unchanged\)\n {2}legacy-mrt-api: true \(unchanged\)$/,
      );
    });

    it('shows both notes when moving from b2c back to mrt', () => {
      expect(render({ui: 'mrt'}, {...CURRENT, ui: 'b2c'})).to.include(
        [
          '  ui: b2c -> mrt',
          '    [i] Runtime Admin becomes writable again. BM Dev Workspace becomes',
          '        read-only for this storefront instead.',
          '    [!] This does NOT revert automation already migrated to SCAPI.',
        ].join('\n'),
      );
    });

    it('warns when disabling SCAPI or legacy MRT API access', () => {
      const out = render({scapi: false, 'legacy-mrt-api': false}, {...CURRENT, scapi: true});
      expect(out).to.include('  scapi: true -> false\n    [!] SCAPI MRT Admin API becomes unavailable');
      expect(out).to.include('  legacy-mrt-api: true -> false\n    [!] Direct MRT API read/writes become blocked');
      expect(out).to.include('[!] No write path anywhere');
    });

    it('links the deprecation timeline when enabling legacy MRT API access', () => {
      const out = render({'legacy-mrt-api': true}, {...CURRENT, 'legacy-mrt-api': false});
      expect(out).to.include('  legacy-mrt-api: false -> true\n    [!] Direct MRT API access becomes allowed.');
      expect(out).to.include(`        Docs: MRT API deprecation timeline -> ${DEPRECATION_LINK}`);
    });

    it('says nothing changes when every value already matches', () => {
      expect(render({ui: 'mrt'})).to.equal(
        [
          'Nothing to change. The storefront already has the requested values:',
          '',
          '  ui: mrt (unchanged)',
          '  scapi: false (unchanged)',
          '  legacy-mrt-api: true (unchanged)',
        ].join('\n'),
      );
    });

    it('shows unknown for an unreported current value', () => {
      expect(render({scapi: true}, {...CURRENT, scapi: null})).to.include('  scapi: unknown -> true');
      expect(render({ui: 'b2c'}, {...CURRENT, scapi: null})).to.include('  scapi: unknown (unchanged)');
    });
  });

  describe('formatResolvedSummary', () => {
    it('pluralizes counts', () => {
      const env = {slug: 'a', name: 'a', instanceId: 'x', sites: []};
      expect(formatResolvedSummary('sf', [env], ['x'])).to.equal(
        'Resolving instances for "sf"... found 1 environment across 1 instance.',
      );
      expect(formatResolvedSummary('sf', [env, env], [])).to.equal(
        'Resolving instances for "sf"... found 2 environments across 0 instances.',
      );
    });
  });
});
