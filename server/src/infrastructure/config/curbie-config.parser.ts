import { isIP } from 'node:net';
import { resolve } from 'node:path';
import {
  CLAUDE_MODEL_NAMES,
  DEFAULT_HISTORY_MESSAGE_LIMIT,
  DEFAULT_HTTP_HOST,
  DEFAULT_HTTP_PORT,
  DEFAULT_MAX_TOOL_ROUNDS,
  DEFAULT_ANTHROPIC_MODEL_NAME,
  DEFAULT_MODEL_PROVIDER,
  DEFAULT_OLLAMA_MODEL_NAME,
  DEFAULT_OLLAMA_BASE_URL,
  MAX_HISTORY_MESSAGE_LIMIT,
  MAX_TOOL_ROUNDS_LIMIT,
  MODEL_PROVIDERS,
} from '../../constants';
import { ProviderModelPolicy } from '../../core/model/provider-model.policy';
import type { ModelProvider } from '../../core/model/types/model-provider.type';
import { InvalidConfigurationError } from './errors/invalid-configuration.error';
import type { CurbieConfig } from './interfaces/curbie-config.interface';
import type { Environment } from './types/environment.type';

export function parseConfig(environment: Environment, defaults: { readonly skillsDirectory: string; readonly ocrBinaryPath: string }): CurbieConfig {
  const dataDirectory = readSetting(environment, 'CURBIE_DATA_DIR');
  if (dataDirectory === undefined) {
    throw new InvalidConfigurationError(
      "CURBIE_DATA_DIR is required: the absolute path to Curbie's data directory (on the USB drive).",
    );
  }

  const httpHost = readSetting(environment, 'CURBIE_HTTP_HOST') ?? DEFAULT_HTTP_HOST;
  if (httpHost !== 'localhost' && isIP(httpHost) === 0) {
    throw new InvalidConfigurationError(
      `CURBIE_HTTP_HOST must be an IP address (such as 0.0.0.0 for the home network) or localhost; got "${httpHost}".`,
    );
  }

  const modelProvider = readModelProvider(environment);
  const anthropicApiKey = readSetting(environment, 'ANTHROPIC_API_KEY');
  if (modelProvider === 'anthropic' && anthropicApiKey === undefined) {
    throw new InvalidConfigurationError(
      'ANTHROPIC_API_KEY is required when CURBIE_MODEL_PROVIDER is anthropic (the default); set CURBIE_MODEL_PROVIDER=ollama to run locally without a key.',
    );
  }
  if (modelProvider === 'anthropic' && readSetting(environment, 'ANTHROPIC_CUSTOM_HEADERS') !== undefined) {
    throw new InvalidConfigurationError(
      'ANTHROPIC_CUSTOM_HEADERS is set; the Anthropic SDK would add those headers to every request. Unset it before starting Curbie.',
    );
  }
  const modelName = readModelName(environment, modelProvider);

  return {
    dataDirectory,
    skillsDirectory: resolve(readSetting(environment, 'CURBIE_SKILLS_DIR') ?? defaults.skillsDirectory),
    ollamaBaseUrl: (readSetting(environment, 'OLLAMA_BASE_URL') ?? DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, ''),
    modelProvider,
    anthropicApiKey,
    modelName,
    httpHost,
    httpPort: readIntegerSetting(environment, 'CURBIE_HTTP_PORT', {
      defaultValue: DEFAULT_HTTP_PORT,
      minimum: 1,
      maximum: 65535,
    }),
    historyMessageLimit: readIntegerSetting(environment, 'CURBIE_HISTORY_MESSAGE_LIMIT', {
      defaultValue: DEFAULT_HISTORY_MESSAGE_LIMIT,
      minimum: 0,
      maximum: MAX_HISTORY_MESSAGE_LIMIT,
    }),
    maxToolRounds: readIntegerSetting(environment, 'CURBIE_MAX_TOOL_ROUNDS', {
      defaultValue: DEFAULT_MAX_TOOL_ROUNDS,
      minimum: 1,
      maximum: MAX_TOOL_ROUNDS_LIMIT,
    }),
    ocrBinaryPath: resolve(readSetting(environment, 'CURBIE_OCR_BINARY') ?? defaults.ocrBinaryPath),
  };
}

function readModelProvider(environment: Environment): ModelProvider {
  const raw = readSetting(environment, 'CURBIE_MODEL_PROVIDER') ?? DEFAULT_MODEL_PROVIDER;
  const provider = MODEL_PROVIDERS.find((candidate) => candidate === raw);
  if (provider === undefined) {
    throw new InvalidConfigurationError(`CURBIE_MODEL_PROVIDER must be one of ${MODEL_PROVIDERS.join(', ')}; got "${raw}".`);
  }
  return provider;
}

function readModelName(environment: Environment, modelProvider: ModelProvider): string {
  const configuredName = readSetting(environment, 'CURBIE_MODEL');
  const modelName =
    configuredName ?? (modelProvider === 'anthropic' ? DEFAULT_ANTHROPIC_MODEL_NAME : DEFAULT_OLLAMA_MODEL_NAME);
  if (!new ProviderModelPolicy(modelProvider).belongsToProvider(modelName)) {
    throw new InvalidConfigurationError(
      `${describeAllowedModels(modelProvider)} when CURBIE_MODEL_PROVIDER is ${modelProvider}; got "${modelName}".`,
    );
  }
  return modelName;
}

function describeAllowedModels(modelProvider: ModelProvider): string {
  if (modelProvider === 'anthropic') return `CURBIE_MODEL must be one of ${CLAUDE_MODEL_NAMES.join(', ')}`;
  return 'CURBIE_MODEL must be a locally installed Ollama model, not a Claude model';
}

function readSetting(environment: Environment, name: string): string | undefined {
  const value = environment[name]?.trim();
  return value === undefined || value === '' ? undefined : value;
}

function readIntegerSetting(
  environment: Environment,
  name: string,
  bounds: { readonly defaultValue: number; readonly minimum: number; readonly maximum: number },
): number {
  const raw = readSetting(environment, name);
  if (raw === undefined) return bounds.defaultValue;
  if (!/^\d+$/.test(raw)) {
    throw new InvalidConfigurationError(`${name} must be a whole number; got "${raw}".`);
  }
  const value = Number(raw);
  if (value < bounds.minimum || value > bounds.maximum) {
    throw new InvalidConfigurationError(`${name} must be between ${bounds.minimum} and ${bounds.maximum}; got ${value}.`);
  }
  return value;
}
