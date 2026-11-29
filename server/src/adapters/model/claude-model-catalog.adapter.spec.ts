import { ClaudeModelCatalogAdapter } from './claude-model-catalog.adapter';

describe('ClaudeModelCatalogAdapter', () => {
  it('lists the supported Claude models without any network call', async () => {
    expect(await new ClaudeModelCatalogAdapter().listInstalledModelNames()).toEqual(['claude-haiku-5-5']);
  });
});
