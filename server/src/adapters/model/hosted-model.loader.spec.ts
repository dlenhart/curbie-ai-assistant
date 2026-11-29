import { HostedModelLoader } from './hosted-model.loader';

describe('HostedModelLoader', () => {
  it('resolves immediately because a hosted model needs no loading', async () => {
    await expect(new HostedModelLoader().ensureLoaded('claude-haiku-5-5')).resolves.toBeUndefined();
  });
});
