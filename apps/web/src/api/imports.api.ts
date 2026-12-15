import { previewSchema, idSchema, type Upload, type Profile } from '@opsdesk/shared';
import { request } from './client.api';
export const preview = (data: Upload | { example: Profile }) =>
  request(previewSchema, 'imports/preview', undefined, data);
export const confirm = (id: string, allowEmpty: boolean) =>
  request(idSchema, 'imports/' + id + '/confirm', undefined, { allowEmpty });
