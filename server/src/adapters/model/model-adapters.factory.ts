import Anthropic from '@anthropic-ai/sdk';
import { ANTHROPIC_BASE_URL, ANTHROPIC_MAX_RETRIES, ANTHROPIC_TIMEOUT_MILLISECONDS } from '../../constants';
import { ModelLoadingDecorator } from '../../core/model/model-loading.decorator';
import type { CurbieConfig } from '../../infrastructure/config/interfaces/curbie-config.interface';
import { AnthropicModelAdapter } from './anthropic-model.adapter';
import { ClaudeModelCatalogAdapter } from './claude-model-catalog.adapter';
import { HostedModelLoader } from './hosted-model.loader';
import type { ModelAdapters } from './interfaces/model-adapters.interface';
import { OllamaModelCatalogAdapter } from './ollama-model-catalog.adapter';
import { OllamaModelAdapter } from './ollama-model.adapter';
import { OllamaModelLoader } from './ollama-model.loader';

export function createModelAdapters(config: CurbieConfig): ModelAdapters {
  if (config.modelProvider === 'anthropic') return createAnthropicAdapters(config);
  return createOllamaAdapters(config);
}

function createAnthropicAdapters(config: CurbieConfig): ModelAdapters {
  if (config.anthropicApiKey === undefined) {
    throw new Error('ANTHROPIC_API_KEY is required to build the Anthropic adapters.');
  }
  const client = new Anthropic({
    apiKey: config.anthropicApiKey,
    authToken: null,
    baseURL: ANTHROPIC_BASE_URL,
    timeout: ANTHROPIC_TIMEOUT_MILLISECONDS,
    maxRetries: ANTHROPIC_MAX_RETRIES,
  });
  return {
    model: new AnthropicModelAdapter({ messagesCreate: (params) => client.messages.create(params) }),
    catalog: new ClaudeModelCatalogAdapter(),
    loader: new HostedModelLoader(),
  };
}

function createOllamaAdapters(config: CurbieConfig): ModelAdapters {
  const loader = new OllamaModelLoader({
    baseUrl: config.ollamaBaseUrl,
    getFunction: (url, init) => fetch(url, init),
    postFunction: (url, init) => fetch(url, init),
  });
  const adapter = new OllamaModelAdapter({
    baseUrl: config.ollamaBaseUrl,
    fetchFunction: (url, init) => fetch(url, init),
  });
  return {
    model: new ModelLoadingDecorator(loader, adapter),
    catalog: new OllamaModelCatalogAdapter({ baseUrl: config.ollamaBaseUrl, fetchFunction: (url, init) => fetch(url, init) }),
    loader,
  };
}
