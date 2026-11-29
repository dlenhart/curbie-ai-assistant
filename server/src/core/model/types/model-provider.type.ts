import type { MODEL_PROVIDERS } from '../../../constants';

export type ModelProvider = (typeof MODEL_PROVIDERS)[number];
