import { createRequire } from 'node:module';
import { join } from 'node:path';
const wrangler = createRequire(join(process.env.SRC, 'package.json'))('wrangler');
export const getPlatformProxy = (options = {}) => wrangler.getPlatformProxy({ ...options, remoteBindings: false });
export const { unstable_dev, unstable_startWorker, unstable_readConfig } = wrangler;
export default { ...wrangler, getPlatformProxy };
