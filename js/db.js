import { CONFIG } from './config.js';

let impl;
/** Escolhe automaticamente Supabase (se configurado) ou modo demonstração. */
export async function getDB() {
  if (impl) return impl;
  if (CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY) {
    impl = await (await import('./db-supabase.js')).create(CONFIG);
  } else {
    impl = (await import('./db-demo.js')).create();
  }
  return impl;
}
