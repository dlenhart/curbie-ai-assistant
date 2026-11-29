import { CLAUDE_MODEL_NAMES } from '../../constants';
import type { ModelCatalogPort } from '../../core/model/interfaces/model-catalog-port.interface';

export class ClaudeModelCatalogAdapter implements ModelCatalogPort {
  async listInstalledModelNames(): Promise<readonly string[]> {
    return CLAUDE_MODEL_NAMES;
  }
}
