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

function render(requested: Parameters<typeof planManageAccessChanges>[1], current = CURRENT): string {
  const plan = planManageAccessChanges(current, requested);
  return formatManageAccessPlan(plan, {...current, ...requested}).join('\n');
}

describe('utils/mrt/manage-access plan', () => {
  describe('planManageAccessChanges', () => {
    it('returns only requested keys, in a fixed order, flagging unchanged ones', () => {
      expect(planManageAccessChanges(CURRENT, {'legacy-mrt-api': true, ui: 'b2c'})).to.deep.equal([
        {key: 'ui', from: 'mrt', to: 'b2c', changed: true},
        {key: 'legacy-mrt-api', from: true, to: true, changed: false},
      ]);
    });

    it('treats an unknown current value as changed', () => {
      expect(planManageAccessChanges({...CURRENT, scapi: null}, {scapi: false})).to.deep.equal([
        {key: 'scapi', from: null, to: false, changed: true},
      ]);
    });
  });

  describe('formatManageAccessPlan', () => {
    it('renders the example plan', () => {
      expect(render({ui: 'b2c', scapi: true, 'legacy-mrt-api': true})).to.equal(
        [
          'The following will change, across ALL environments/instances above:',
          '',
          '  ui: runtime-admin -> business-manager',
          '    [!] Runtime Admin becomes READ-ONLY for this storefront. BM users need a',
          '        role with Storefront management permission to continue managing it.',
          '        This command does not create BM roles for you.',
          '        Docs: Creating BM roles -> <link>',
          '',
          '  scapi: false -> true',
          '    [i] SCAPI MRT Admin API becomes available. Requires an API client with',
          '        storefront scope, or client requests will be blocked.',
          '        Docs: Setting up a SCAPI API client -> <link>',
          "        Run `b2c am clients create` if you haven't already.",
          '',
          '  legacy-mrt-api: true (unchanged)',
          '    [!] Direct MRT API access remains allowed for now. This may show a',
          '        deprecation warning depending on the current MRT API deprecation',
          '        timeline. Docs: MRT API deprecation timeline -> <link>',
        ].join('\n'),
      );
    });

    it('warns when moving back to Runtime Admin', () => {
      const out = render({ui: 'mrt'}, {...CURRENT, ui: 'b2c'});
      expect(out).to.include('  ui: business-manager -> runtime-admin\n    [!] Business Manager becomes READ-ONLY');
    });

    it('warns when disabling SCAPI or legacy MRT API access', () => {
      const out = render({scapi: false, 'legacy-mrt-api': false}, {...CURRENT, scapi: true});
      expect(out).to.include('  scapi: true -> false\n    [!] SCAPI MRT Admin API becomes unavailable');
      expect(out).to.include('  legacy-mrt-api: true -> false\n    [!] Direct MRT API read/writes become blocked');
      expect(out).to.include('[!] No write path anywhere');
    });

    it('uses "becomes allowed" when enabling legacy MRT API access', () => {
      const out = render({'legacy-mrt-api': true}, {...CURRENT, 'legacy-mrt-api': false});
      expect(out).to.include('  legacy-mrt-api: false -> true\n    [!] Direct MRT API access becomes allowed.');
    });

    it('shows no note for unchanged ui or scapi', () => {
      const out = render({ui: 'mrt', scapi: false});
      expect(out).to.equal(
        [
          'Nothing to change. The storefront already has the requested values:',
          '',
          '  ui: runtime-admin (unchanged)',
          '',
          '  scapi: false (unchanged)',
        ].join('\n'),
      );
    });

    it('shows unknown for an unreported current value', () => {
      expect(render({scapi: true}, {...CURRENT, scapi: null})).to.include('  scapi: unknown -> true');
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
