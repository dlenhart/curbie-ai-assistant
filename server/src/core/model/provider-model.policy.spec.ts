import { ProviderModelPolicy } from './provider-model.policy';

describe('ProviderModelPolicy', () => {
  it('anthropic accepts a Claude model name', () => {
    expect(new ProviderModelPolicy('anthropic').belongsToProvider('claude-haiku-5-5')).toBe(true);
  });

  it('anthropic rejects an Ollama model name and an empty name', () => {
    const policy = new ProviderModelPolicy('anthropic');
    expect(policy.belongsToProvider('qwen3:4b-instruct')).toBe(false);
    expect(policy.belongsToProvider('')).toBe(false);
  });

  it('ollama accepts an Ollama model name', () => {
    expect(new ProviderModelPolicy('ollama').belongsToProvider('qwen3:4b-instruct')).toBe(true);
  });

  it('ollama rejects a Claude model name and an empty name', () => {
    const policy = new ProviderModelPolicy('ollama');
    expect(policy.belongsToProvider('claude-haiku-5-5')).toBe(false);
    expect(policy.belongsToProvider('')).toBe(false);
  });
});
