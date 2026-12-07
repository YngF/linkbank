import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter(),

    // Content-Security-Policy. SvelteKit adds a per-response nonce to the
    // scripts and styles it generates, so `script-src 'self'` can stay strict
    // with no 'unsafe-inline'. Everything LinkBank loads is same-origin —
    // favicons are fetched and cached server-side (src/lib/server/favicons.ts),
    // not pulled from a third-party icon service — so 'self' is enough.
    //
    // The one concession is `style-src-attr`: Svelte renders inline `style="…"`
    // attributes for things like tree indentation and the marquee rectangle,
    // and those are parsed from the SSR'd markup, so they need 'unsafe-inline'.
    // It is scoped to attributes only — a <style> block or stylesheet still has
    // to be same-origin or carry the nonce.
    csp: {
      mode: 'auto',
      directives: {
        'default-src': ['self'],
        'script-src': ['self'],
        'style-src': ['self'],
        'style-src-attr': ['unsafe-inline'],
        'img-src': ['self', 'data:'],
        'font-src': ['self'],
        'connect-src': ['self'],
        'manifest-src': ['self'],
        'object-src': ['none'],
        'base-uri': ['self'],
        'form-action': ['self'],
        'frame-ancestors': ['none']
      }
    }
  }
};

export default config;
