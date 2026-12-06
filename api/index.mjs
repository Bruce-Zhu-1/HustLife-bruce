import { getRequestListener } from '@hono/node-server';
import handle from '../apps/api/dist/vercel.js';

export default getRequestListener(handle);
