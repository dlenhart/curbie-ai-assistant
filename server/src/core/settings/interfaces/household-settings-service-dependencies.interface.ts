import type { ModelCatalogPort } from '../../model/interfaces/model-catalog-port.interface';
import type { ProviderModelPolicy } from '../../model/provider-model.policy';
import type { Clock } from '../../shared/interfaces/clock.interface';
import type { HouseholdSettings } from './household-settings.interface';
import type { SettingsRepository } from './settings-repository.interface';

export interface HouseholdSettingsServiceDependencies {
  readonly repository: SettingsRepository;
  readonly modelCatalog: ModelCatalogPort;
  readonly modelPolicy: ProviderModelPolicy;
  readonly clock: Clock;
  readonly defaults: HouseholdSettings;
  readonly supportedTimeZones: ReadonlySet<string>;
}
