/*
 * Copyright (c) 2025, Salesforce, Inc.
 * SPDX-License-Identifier: Apache-2
 * For full license text, see the license.txt file in the repo root or http://www.apache.org/licenses/LICENSE-2.0
 */

import {expect} from 'chai';
import sinon from 'sinon';
import {Config} from '@oclif/core';
import MrtProjectManageAccessSet from '../../../../../src/commands/mrt/project/manage-access/set.js';
import {isolateConfig, restoreConfig} from '@salesforce/b2c-tooling-sdk/test-utils';
import {stubParse} from '../../../../helpers/stub-parse.js';

const AUTH = {fetch: () => Promise.reject(new Error('unexpected fetch'))};

describe('mrt project manage-access set', () => {
  let config: Config;

  beforeEach(async () => {
    isolateConfig();
    config = await Config.load();
  });

  afterEach(() => {
    sinon.restore();
    restoreConfig();
  });

  async function createCommand(
    flags: Record<string, unknown>,
    {confirmed = true, json = false}: {confirmed?: boolean; json?: boolean} = {},
  ) {
    const command: any = new MrtProjectManageAccessSet([], config);
    stubParse(command, flags, {});
    await command.init();
    sinon.stub(command, 'requireMrtCredentials').returns(void 0);
    sinon.stub(command, 'getMrtAuth').returns(AUTH);
    sinon.stub(command, 'resolvedConfig').get(() => ({values: {mrtProject: 'sf', mrtOrigin: 'https://mrt.test'}}));
    sinon.stub(command, 'jsonEnabled').returns(json);
    const log = sinon.stub(command, 'log');
    const confirm = sinon.stub().resolves(confirmed);
    const set = sinon.stub().resolves();
    command.operations = {confirm, setStorefrontManageAccess: set};
    return {command, log, confirm, set};
  }

  it('prints "Applying", confirms, applies all flags in one call, then prints "applied"', async () => {
    const {command, log, confirm, set} = await createCommand({
      ui: 'b2c',
      scapi: 'false',
      'legacy-mrt-api': 'false',
    });

    const result = await command.run();

    expect(confirm.calledOnce).to.equal(true);
    expect(set.calledOnce).to.equal(true);
    expect(set.firstCall.args[0]).to.deep.equal({
      projectSlug: 'sf',
      origin: 'https://mrt.test',
      uiManagedAt: 'b2c',
      scapiEnabled: false,
      mrtApiEnabled: false,
    });
    expect(set.firstCall.args[1]).to.equal(AUTH);
    expect(log.firstCall.args[0]).to.equal('Applying changes to storefront "sf"...');
    expect(log.lastCall.args[0]).to.equal('Changes applied.');
    expect(confirm.calledBefore(set)).to.equal(true);
    expect(result).to.deep.equal({
      project: 'sf',
      applied: true,
      changes: {ui: 'b2c', scapi: false, 'legacy-mrt-api': false},
    });
  });

  it('sends only the flags that were provided', async () => {
    const {command, set} = await createCommand({scapi: 'true'});

    await command.run();

    expect(set.firstCall.args[0]).to.deep.equal({
      projectSlug: 'sf',
      origin: 'https://mrt.test',
      uiManagedAt: undefined,
      scapiEnabled: true,
      mrtApiEnabled: undefined,
    });
  });

  it('does not write when the user declines', async () => {
    const {command, log, set} = await createCommand({ui: 'mrt'}, {confirmed: false});

    const result = await command.run();

    expect(set.called).to.equal(false);
    expect(log.lastCall.args[0]).to.equal('No changes applied.');
    expect(result.applied).to.equal(false);
  });

  it('skips the prompt with --force', async () => {
    const {command, confirm, set} = await createCommand({ui: 'mrt', force: true});

    await command.run();

    expect(confirm.called).to.equal(false);
    expect(set.calledOnce).to.equal(true);
  });

  it('errors when no flags are provided', async () => {
    const {command, set} = await createCommand({});

    try {
      await command.run();
      expect.fail('should have thrown');
    } catch (error) {
      expect((error as Error).message).to.include('Nothing to change');
    }
    expect(set.called).to.equal(false);
  });

  it('requires --force in JSON mode', async () => {
    const {command, set} = await createCommand({ui: 'b2c'}, {json: true});

    try {
      await command.run();
      expect.fail('should have thrown');
    } catch (error) {
      expect((error as Error).message).to.include('--force');
    }
    expect(set.called).to.equal(false);
  });

  it('propagates API errors without reporting success', async () => {
    const {command, log, set} = await createCommand({scapi: 'false'});
    set.rejects(new Error('Failed to update manage-access for sf: Permission denied'));

    try {
      await command.run();
      expect.fail('should have thrown');
    } catch (error) {
      expect((error as Error).message).to.include('Permission denied');
    }
    expect(log.calledWith('Changes applied.')).to.equal(false);
  });
});
