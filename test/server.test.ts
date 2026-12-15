import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AxolotlApi } from '../src/api.js';
import { readConfig } from '../src/config.js';
import { createServer } from '../src/server.js';

const CONFIG = { url: 'http://localhost:3000/api', token: 'axl_prova' };
const NOW = new Date('2026-12-15T23:30:00.000Z'); // a Roma è già il 16

const ME = {
  id: 5,
  name: 'Ada',
  surname: 'Neri',
  email: 'ada@example.com',
  phone: '+390000000',
  defaultLocationId: 9,
};
const LOCATIONS = [
  { id: 9, name: 'Milano', city: 'Milano' },
  { id: 10, name: 'Palermo', city: 'Palermo' },
];
const desk = (id: number, morning: string, afternoon: string, extra = {}) => ({
  id,
  seatNumber: id,
  tableId: 1,
  isActive: true,
  morning,
  afternoon,
  bookings: [],
  ...extra,
});
const AVAILABILITY = [
  {
    name: 'Open Space 1',
    notice: null,
    tables: [{ id: 1, name: 'Desk A' }],
    desks: [
      desk(1, 'free', 'free'),
      desk(2, 'booked', 'free', {
        bookings: [
          { userId: 8, userName: 'Zeno Blu', slot: 'MORNING', jobTitle: 'Dev', avatarUrl: 'x' },
        ],
      }),
      desk(3, 'free', 'booked', {
        bookings: [{ userId: 8, userName: 'Zeno Blu', slot: 'AFTERNOON' }],
      }),
      desk(4, 'free', 'free', { isActive: false }),
    ],
  },
];
const BOOKING = {
  id: 77,
  date: '2026-12-17T00:00:00.000Z',
  status: 'BOOKED',
  slot: 'MORNING',
  cancellableUntil: '2026-12-16T20:00:00.000Z',
  user: ME,
  desk: { seatNumber: 1, room: { name: 'Open Space 1', locationId: 9 }, table: { name: 'Desk A' } },
};

type Routes = Record<string, unknown>;
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

/** Server MCP con API finte (chiave: "METODO /percorso") e un vero client MCP collegato in memoria. */
async function setup(routes: Routes) {
  const all: Routes = {
    'GET /users/me': ME,
    'GET /locations': LOCATIONS,
    'GET /holidays': [],
    ...routes,
  };
  const fetchFn = vi.fn((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input as URL);
    const key = `${init?.method} ${url.pathname.replace('/api', '')}`;
    const found = all[key];
    if (found instanceof Response) return Promise.resolve(found);
    return Promise.resolve(
      found === undefined
        ? Response.json({ message: `manca ${key}` }, { status: 404 })
        : Response.json(found)
    );
  });
  const server = createServer(new AxolotlApi(CONFIG, fetchFn as typeof fetch), () => NOW);
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  closers.push(() => client.close());

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const [content] = result.content as { type: string; text: string }[];
    const text = content?.text ?? '';
    return {
      text,
      isError: result.isError === true,
      data: result.isError ? null : JSON.parse(text),
    };
  };
  const requests = () =>
    fetchFn.mock.calls.map(([input, init]) => ({
      method: init?.method,
      url: new URL(input as URL),
      init,
    }));
  return { client, call, requests };
}

describe('tool', () => {
  it('elenco: 8 di lettura e 2 di scrittura, dichiarati come tali', async () => {
    const { client } = await setup({});
    const { tools } = await client.listTools();
    const writes = tools.filter((tool) => tool.annotations?.readOnlyHint !== true);
    expect(tools).toHaveLength(10);
    expect(writes.map((tool) => tool.name)).toEqual(['prenota_posto', 'annulla_prenotazione']);
  });

  it('profilo: data di oggi a Roma, e niente email o telefono verso l’AI', async () => {
    const { call } = await setup({
      'GET /users/me/summary': { daysInOfficeThisMonth: 6, checkInStreak: 2, upcomingBookings: 3 },
      // null in JSON: nessun posto abituale
      'GET /users/me/usual-desk': null,
    });
    const { data, text } = await call('il_mio_profilo');
    expect(data).toMatchObject({
      oggi: '2026-12-16',
      sedePredefinita: { sedeId: 9, nome: 'Milano' },
      solitoPosto: null,
    });
    expect(text).not.toContain(ME.email);
    expect(text).not.toContain(ME.phone);
  });

  it.each([
    ['giornata', [1]],
    ['mattina', [1, 3]],
    ['pomeriggio', [1, 2]],
  ])('posti liberi per %s', async (fascia, expected) => {
    const { call } = await setup({ 'GET /locations/9/availability': AVAILABILITY });
    const { data } = await call('posti_liberi', { giorno: '2026-12-17', fascia });
    expect(data.stanze[0].posti.map((p: { postoId: number }) => p.postoId)).toEqual(expected);
  });

  it('posti liberi: giorno passato e festività', async () => {
    const { call } = await setup({
      'GET /locations/9/availability': AVAILABILITY,
      'GET /holidays': [{ date: '2026-12-25', name: 'Natale' }],
    });
    expect((await call('posti_liberi', { giorno: '2026-12-15' })).text).toContain('passato');
    expect((await call('posti_liberi', { giorno: '2026-12-25' })).data).toMatchObject({
      chiusaPer: 'Natale',
      stanze: [],
    });
  });

  it('chi c’è: due mezze giornate della stessa persona contano una', async () => {
    const { call } = await setup({ 'GET /locations/10/availability': AVAILABILITY });
    const { data } = await call('chi_ce', { sedeId: 10 });
    expect(data).toMatchObject({ sede: 'Palermo', giorno: '2026-12-16', totalePersone: 1 });
    expect(data.persone).toHaveLength(2);
  });

  it('sede inesistente: errore che dice cosa fare', async () => {
    const { call } = await setup({});
    expect(await call('chi_ce', { sedeId: 99 })).toMatchObject({
      isError: true,
      text: expect.stringContaining('Sede 99 non trovata'),
    });
  });

  it('sale riunioni: capienza e orario; una riunione che finisce quando inizia la mia non blocca', async () => {
    const room = (name: string, capacity: number, start: string, end: string) => ({
      name,
      capacity,
      screens: 1,
      equipment: [],
      notice: null,
      bookings: [
        { start, end, title: 'Riunione', user: { name: 'Zeno', surname: 'Blu' }, mine: false },
      ],
    });
    const { call } = await setup({
      'GET /meeting-rooms': [
        room('Piccola', 4, '08:00', '09:00'),
        room('Occupata', 8, '15:30', '16:30'),
        room('Libera', 8, '14:00', '15:00'),
      ],
    });
    const { data } = await call('sale_riunioni', { persone: 6, dalle: '15:00', alle: '16:00' });
    expect(data.sale.map((s: { sala: string }) => s.sala)).toEqual(['Libera']);
    expect((await call('sale_riunioni', { dalle: '15:00' })).isError).toBe(true);
  });

  it('le mie prenotazioni: chiede sempre solo le proprie e nasconde le annullate', async () => {
    const { call, requests } = await setup({
      'GET /bookings': { items: [BOOKING, { ...BOOKING, id: 78, status: 'CANCELLED' }], total: 2 },
      'GET /users/5/meetings': [],
    });
    const { data } = await call('le_mie_prenotazioni');
    expect(data.posti).toEqual([
      expect.objectContaining({ prenotazioneId: 77, fascia: 'mattina', sede: 'Milano' }),
    ]);
    const bookings = requests().find((r) => r.url.pathname === '/api/bookings');
    expect(bookings?.url.searchParams.get('userId')).toBe('5');
    expect(bookings?.url.searchParams.get('from')).toBe('2026-12-16');
  });

  it('prenota: manda posto, giorno e fascia con il token', async () => {
    const { call, requests } = await setup({ 'POST /bookings': BOOKING });
    const { data } = await call('prenota_posto', {
      postoId: 1,
      giorno: '2026-12-17',
      fascia: 'mattina',
    });
    expect(data).toMatchObject({ esito: 'Posto prenotato', prenotazioneId: 77 });
    const [request] = requests();
    expect(JSON.parse(request?.init?.body as string)).toEqual({
      deskId: 1,
      date: '2026-12-17',
      slot: 'MORNING',
    });
    expect(request?.init?.headers).toMatchObject({ authorization: 'Bearer axl_prova' });
  });

  it('prenota: riporta il motivo del rifiuto di Axolotl', async () => {
    const { call } = await setup({
      'POST /bookings': Response.json({ message: 'Sede chiusa: lavori' }, { status: 400 }),
    });
    expect(await call('prenota_posto', { postoId: 1, giorno: '2026-12-17' })).toMatchObject({
      isError: true,
      text: 'Sede chiusa: lavori',
    });
  });

  it('annulla: solo una prenotazione propria di quel giorno', async () => {
    const { call, requests } = await setup({
      'GET /bookings': { items: [BOOKING], total: 1 },
      'PATCH /bookings/77/status': { ...BOOKING, status: 'CANCELLED' },
    });
    const other = await call('annulla_prenotazione', { prenotazioneId: 5, giorno: '2026-12-17' });
    expect(other.isError).toBe(true);
    expect(requests().some((r) => r.method === 'PATCH')).toBe(false);

    const mine = await call('annulla_prenotazione', { prenotazioneId: 77, giorno: '2026-12-17' });
    expect(mine.data).toMatchObject({ esito: 'Prenotazione annullata', stato: 'annullata' });
  });

  it('argomenti non validi: nessuna chiamata ad Axolotl', async () => {
    const { client, requests } = await setup({});
    await client
      .callTool({ name: 'prenota_posto', arguments: { postoId: 1, giorno: 'domani' } })
      .catch(() => undefined);
    expect(requests()).toHaveLength(0);
  });
});

describe('scadenza per annullare', () => {
  it.each([
    ['2026-12-16T20:00:00.000Z', 'mercoledì 16 dicembre 2026'],
    ['2026-12-15T20:00:00.000Z', 'termine passato'],
  ])('%s → %s', async (cancellableUntil, expected) => {
    const { call } = await setup({ 'POST /bookings': { ...BOOKING, cancellableUntil } });
    const { data } = await call('prenota_posto', { postoId: 1, giorno: '2026-12-17' });
    expect(data.annullabileFinoA).toContain(expected);
  });
});

describe('errori delle API', () => {
  it('token revocato: spiega come rifarlo', async () => {
    const { call } = await setup({ 'GET /locations': Response.json({}, { status: 401 }) });
    expect((await call('sedi')).text).toContain('App collegate');
  });

  it('risposta con un formato diverso: errore chiaro', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { call } = await setup({ 'GET /locations': [{ id: 'x' }] });
    expect((await call('sedi')).text).toContain('va aggiornato');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('configurazione', () => {
  it('toglie lo slash finale e usa localhost se manca l’indirizzo', () => {
    expect(readConfig({ AXOLOTL_TOKEN: 'axl_x', AXOLOTL_URL: 'https://a.it/api/' })).toEqual({
      url: 'https://a.it/api',
      token: 'axl_x',
    });
    expect(readConfig({ AXOLOTL_TOKEN: 'axl_x' }).url).toBe('http://localhost:3000/api');
  });

  it.each([
    [{}, 'mancante'],
    [{ AXOLOTL_TOKEN: 'eyJ' }, 'axl_'],
    [{ AXOLOTL_TOKEN: 'axl_x', AXOLOTL_URL: 'http://axolotl.it/api' }, 'https'],
    [{ AXOLOTL_TOKEN: 'axl_x', AXOLOTL_URL: 'boh' }, 'non valido'],
  ])('rifiuta %o', (env, message) => {
    expect(() => readConfig(env)).toThrow(message);
  });
});
