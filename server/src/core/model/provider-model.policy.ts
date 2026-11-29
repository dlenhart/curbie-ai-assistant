import { CLAUDE_MODEL_NAMES } from '../../constants';
import type { ModelProvider } from './types/model-provider.type';

export class ProviderModelPolicy {
  constructor(private readonly provider: ModelProvider) {}

  belongsToProvider(modelName: string): boolean {
    if (modelName.trim() === '') return false;
    const isClaudeModel = (CLAUDE_MODEL_NAMES as readonly string[]).includes(modelName);
    return this.provider === 'anthropic' ? isClaudeModel : !isClaudeModel;
  }
}
