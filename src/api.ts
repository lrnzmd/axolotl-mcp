import { z } from 'zod';
import type { Config } from './config.js';

const TIMEOUT_MS = 15_000;

/** Errore con un messaggio adatto da mostrare all'utente. */
export class AxolotlError extends Error {
  override name = 'AxolotlError';
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  query?: Record<string, string | number>;
  body?: unknown;
}

const ErrorBody = z.object({ message: z.string() });

/**
 * Chiamate alle API di Axolotl. Ogni risposta passa da uno schema zod: se il contratto cambia
 * l'errore è chiaro, e i campi non elencati (email, telefono…) si scartano e non arrivano all'AI.
 */
export class AxolotlApi {
  constructor(
    private readonly config: Config,
    private readonly fetchFn: typeof fetch = fetch
  ) {}

  async request<T extends z.ZodType>(
    schema: T,
    path: string,
    { method = 'GET', query = {}, body }: RequestOptions = {}
  ): Promise<z.infer<T>> {
    const url = new URL(this.config.url + path);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method,
        headers: {
          authorization: `Bearer ${this.config.token}`,
          ...(body !== undefined && { 'content-type': 'application/json' }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        // Un redirect potrebbe portare il token altrove
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new AxolotlError(
        `Axolotl non risponde su ${this.config.url}. Controlla che sia acceso e che AXOLOTL_URL sia giusto.`
      );
    }

    const data: unknown = await response.json().catch(() => undefined);
    if (response.status === 401) {
      throw new AxolotlError(
        'Token non valido, scaduto o revocato: creane uno nuovo in Axolotl, Il mio profilo → App collegate.'
      );
    }
    if (!response.ok) {
      const error = ErrorBody.safeParse(data);
      throw new AxolotlError(
        error.success ? error.data.message : `Axolotl ha risposto con l'errore ${response.status}.`
      );
    }

    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      console.error(`Risposta inattesa da ${method} ${path}:\n${z.prettifyError(parsed.error)}`);
      throw new AxolotlError('Risposta inattesa da Axolotl: forse questo MCP va aggiornato.');
    }
    return parsed.data;
  }
}
