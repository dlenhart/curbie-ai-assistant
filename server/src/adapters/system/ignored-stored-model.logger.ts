import type { Logger } from '@nestjs/common';
import type { HouseholdSettingsService } from '../../core/settings/household-settings.service';
import type { CurbieConfig } from '../../infrastructure/config/interfaces/curbie-config.interface';

export function logIgnoredStoredModel(
  settings: Pick<HouseholdSettingsService, 'ignoredStoredModelName'>,
  config: Pick<CurbieConfig, 'modelProvider' | 'modelName'>,
  logger: Pick<Logger, 'warn'>,
): void {
  const ignoredModelName = settings.ignoredStoredModelName();
  if (ignoredModelName === undefined) return;
  logger.warn(
    `Stored model "${ignoredModelName}" isn't an ${config.modelProvider} model; using "${config.modelName}" until Settings is saved.`,
  );
}
