import { ModelLoadingDecorator } from '../../core/model/model-loading.decorator';
import { parseConfig } from '../../infrastructure/config/curbie-config.parser';
import { ClaudeModelCatalogAdapter } from './claude-model-catalog.adapter';
import { HostedModelLoader } from './hosted-model.loader';
import { createModelAdapters } from './model-adapters.factory';
import { AnthropicModelAdapter } from './anthropic-model.adapter';
import { OllamaModelCatalogAdapter } from './ollama-model-catalog.adapter';
import { OllamaModelLoader } from './ollama-model.loader';

function configFor(environment: Record<string, string>) {
  return parseConfig(
    { CURBIE_DATA_DIR: '/tmp/curbie-factory-test', ...environment },
    { skillsDirectory: '/tmp/skills', ocrBinaryPath: '/tmp/ocr' },
  );
}

describe('createModelAdapters', () => {
  it('builds the hosted Claude adapters for the anthropic provider', () => {
    const adapters = createModelAdapters(configFor({ CURBIE_MODEL_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'placeholder-key' }));
    expect(adapters.model).toBeInstanceOf(AnthropicModelAdapter);
    expect(adapters.catalog).toBeInstanceOf(ClaudeModelCatalogAdapter);
    expect(adapters.loader).toBeInstanceOf(HostedModelLoader);
  });

  it('builds the Ollama adapters for the ollama provider', () => {
    const adapters = createModelAdapters(configFor({ CURBIE_MODEL_PROVIDER: 'ollama' }));
    expect(adapters.model).toBeInstanceOf(ModelLoadingDecorator);
    expect(adapters.catalog).toBeInstanceOf(OllamaModelCatalogAdapter);
    expect(adapters.loader).toBeInstanceOf(OllamaModelLoader);
  });

  it('wraps the same loader it returns in the Ollama model decorator', async () => {
    const adapters = createModelAdapters(configFor({ CURBIE_MODEL_PROVIDER: 'ollama' }));
    const ensureLoaded = jest.spyOn(adapters.loader, 'ensureLoaded').mockResolvedValue(undefined);
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('fetch is faked'));

    await expect(adapters.model.chat({ modelName: 'qwen3:4b-instruct', messages: [{ role: 'user', content: 'hi' }], tools: [] })).rejects.toThrow();

    expect(ensureLoaded).toHaveBeenCalledWith('qwen3:4b-instruct');
    fetchSpy.mockRestore();
  });

  it('throws when the anthropic provider has no API key', () => {
    const config = { ...configFor({ CURBIE_MODEL_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'placeholder-key' }), anthropicApiKey: undefined };

    expect(() => createModelAdapters(config)).toThrow(/ANTHROPIC_API_KEY/);
  });
});
