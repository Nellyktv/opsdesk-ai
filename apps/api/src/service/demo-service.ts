import type { Profile } from '@opsdesk/shared';
import { getExample, parseImport } from './import-service';
export const getDemoRun = async (profile: Profile) =>
  parseImport(await getExample(profile)).data.run;
