import type { ModelLoaderPort } from '../../core/model/interfaces/model-loader-port.interface';

export class HostedModelLoader implements ModelLoaderPort {
  async ensureLoaded(_modelName: string): Promise<void> {
    return;
  }
}
