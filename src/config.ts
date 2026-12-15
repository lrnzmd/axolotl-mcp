export interface Config {
  /** Base delle API, senza slash finale (es. http://localhost:3000/api). */
  url: string;
  token: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Legge la configurazione dall'ambiente; l'errore dice cosa manca e dove trovarlo. */
export function readConfig(env: NodeJS.ProcessEnv): Config {
  const token = env.AXOLOTL_TOKEN?.trim();
  if (!token) {
    throw new Error(
      'AXOLOTL_TOKEN mancante: crea un token in Axolotl, Il mio profilo → App collegate.'
    );
  }
  if (!token.startsWith('axl_')) {
    throw new Error('AXOLOTL_TOKEN non valido: un token personale inizia con "axl_".');
  }

  const raw = env.AXOLOTL_URL?.trim() || 'http://localhost:3000/api';
  if (!URL.canParse(raw)) throw new Error(`AXOLOTL_URL non valido: ${raw}`);
  const { protocol, hostname } = new URL(raw);
  // Fuori da questo PC il token viaggerebbe in chiaro
  if (protocol !== 'https:' && !(protocol === 'http:' && LOCAL_HOSTS.has(hostname))) {
    throw new Error('AXOLOTL_URL deve usare https (http solo per localhost).');
  }
  return { url: raw.replace(/\/+$/, ''), token };
}
