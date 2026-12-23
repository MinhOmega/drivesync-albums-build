// Preload for every node process of a check: test scripts get getPlatformProxy without remote
// bindings. There is no Cloudflare account on the runner, and no test may need one.
import { registerHooks } from 'node:module';
const shim = new URL('./wrangler-local.mjs', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'wrangler' && /\/scripts\//.test(context.parentURL ?? '') && !context.parentURL.includes('/node_modules/') && context.parentURL !== shim) {
      return { url: shim, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
