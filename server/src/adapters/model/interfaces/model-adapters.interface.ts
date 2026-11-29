import type { ModelCatalogPort } from '../../../core/model/interfaces/model-catalog-port.interface';
import type { ModelLoaderPort } from '../../../core/model/interfaces/model-loader-port.interface';
import type { ModelPort } from '../../../core/model/interfaces/model-port.interface';

export interface ModelAdapters {
  readonly model: ModelPort;
  readonly catalog: ModelCatalogPort;
  readonly loader: ModelLoaderPort;
}
