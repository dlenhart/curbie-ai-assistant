import type { ModelProvider } from '../../../core/model/types/model-provider.type';

export interface CurbieConfig {
  readonly dataDirectory: string;
  readonly skillsDirectory: string;
  readonly ollamaBaseUrl: string;
  readonly modelProvider: ModelProvider;
  readonly anthropicApiKey: string | undefined;
  readonly modelName: string;
  readonly httpHost: string;
  readonly httpPort: number;
  readonly historyMessageLimit: number;
  readonly maxToolRounds: number;
  readonly ocrBinaryPath: string;
}
