import { getStore } from '@netlify/blobs';
import { createHandler } from '../../lib/handler.js';
import { BlobStore } from '../../lib/store.js';

export const config = { path: ['/api/*', '/auth/*'] };

let handle;
export default req => {
  handle ||= createHandler(process.env, new BlobStore(getStore({ name: 'jarvis', consistency: 'strong' })), {
    publicUrl: process.env.URL || new URL(req.url).origin, needPassword: true,
  });
  return handle(req);
};
