import type { HouseholdSettingsService } from '../../core/settings/household-settings.service';
import { logIgnoredStoredModel } from './ignored-stored-model.logger';

function settingsIgnoring(storedModelName: string | undefined): Pick<HouseholdSettingsService, 'ignoredStoredModelName'> {
  return { ignoredStoredModelName: () => storedModelName };
}

describe('logIgnoredStoredModel', () => {
  const config = { modelProvider: 'anthropic', modelName: 'claude-haiku-5-5', anthropicApiKey: 'secret-key-123' } as const;

  it('warns once with the stored name, the provider and the default, and never the key', () => {
    const warn = jest.fn();
    logIgnoredStoredModel(settingsIgnoring('qwen3:4b-instruct'), config, { warn });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'Stored model "qwen3:4b-instruct" isn\'t an anthropic model; using "claude-haiku-5-5" until Settings is saved.',
    );
    expect(String(warn.mock.calls[0][0])).not.toContain('secret-key-123');
  });

  it('stays silent when no stored model is being ignored', () => {
    const warn = jest.fn();
    logIgnoredStoredModel(settingsIgnoring(undefined), config, { warn });
    expect(warn).not.toHaveBeenCalled();
  });
});
