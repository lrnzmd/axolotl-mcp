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
  access: { level: 'USER', adminOf: [] },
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
  it('elenco: 11 di lettura e 4 di scrittura, dichiarati come tali', async () => {
    const { client } = await setup({});
    const { tools } = await client.listTools();
    const writes = tools.filter((tool) => tool.annotations?.readOnlyHint !== true);
    expect(tools).toHaveLength(15);
    expect(writes.map((tool) => tool.name)).toEqual([
      'prenota_posto',
      'annulla_prenotazione',
      'prenota_sala',
      'annulla_sala',
    ]);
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
      id: 1,
      name,
      capacity,
      screens: 1,
      equipment: [],
      notice: null,
      bookings: [
        {
          id: 1,
          start,
          end,
          title: 'Riunione',
          user: { name: 'Zeno', surname: 'Blu' },
          mine: false,
          canCancel: false,
        },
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

  it('annulla il posto di un altro: solo confermando di chi è', async () => {
    const other = { ...BOOKING, user: { id: 8, name: 'Zeno', surname: 'Blu' } };
    const { call, requests } = await setup({
      'GET /bookings': { items: [other], total: 1 },
      'PATCH /bookings/77/status': { ...other, status: 'NO_SHOW' },
    });
    const args = { prenotazioneId: 77, giorno: '2026-12-17' };
    expect(await call('annulla_prenotazione', args)).toMatchObject({
      isError: true,
      text: expect.stringContaining('Zeno Blu'),
    });
    expect(requests().some((r) => r.method === 'PATCH')).toBe(false);

    const { data } = await call('annulla_prenotazione', { ...args, diUnAltro: true });
    expect(data).toMatchObject({
      prenotataDa: 'Zeno Blu',
      stato: 'assenza',
      esito: expect.stringContaining('assenza'),
    });
  });

  it('annulla: solo una prenotazione visibile di quel giorno', async () => {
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

describe('prenotazioni delle sale', () => {
  const MEETING = { id: 31, date: '2026-12-17', start: '15:00', end: '16:00', title: null };
  const MINE = { ...MEETING, room: 'Sala Blu', location: 'Palermo' };
  const roomWith = (canCancel: boolean) => [
    {
      id: 4,
      name: 'Sala Blu',
      capacity: 6,
      screens: 1,
      equipment: [],
      notice: null,
      bookings: [{ ...MEETING, user: { name: 'Zeno', surname: 'Blu' }, mine: false, canCancel }],
    },
  ];
  const DELETE = 'DELETE /meeting-rooms/bookings/31';
  const deleted = () => ({ [DELETE]: new Response(null, { status: 204 }) });
  const args = { prenotazioneSalaId: 31, giorno: '2026-12-17' };

  it('prenota: manda sala, giorno e orario', async () => {
    const { call, requests } = await setup({
      'POST /meeting-rooms/bookings': { ...MEETING, roomId: 4 },
    });
    const { data } = await call('prenota_sala', {
      salaId: 4,
      giorno: '2026-12-17',
      dalle: '15:00',
      alle: '16:00',
    });
    expect(data).toMatchObject({ esito: 'Sala prenotata', prenotazioneSalaId: 31 });
    expect(JSON.parse(requests()[0]?.init?.body as string)).toEqual({
      roomId: 4,
      date: '2026-12-17',
      start: '15:00',
      end: '16:00',
    });
  });

  it('annulla la propria, anche in una sala che non compare più', async () => {
    const { call } = await setup({
      'GET /users/5/meetings': [MINE],
      'GET /meeting-rooms': [],
      ...deleted(),
    });
    const { data } = await call('annulla_sala', args);
    expect(data).toMatchObject({ sala: 'Sala Blu', sede: 'Palermo', prenotataDa: 'te' });
  });

  it('quella di un altro: un amministratore la annulla solo confermando di chi è', async () => {
    const { call, requests } = await setup({
      'GET /users/5/meetings': [],
      'GET /meeting-rooms': roomWith(true),
      ...deleted(),
    });
    expect(await call('annulla_sala', args)).toMatchObject({
      isError: true,
      text: expect.stringContaining('Zeno Blu'),
    });
    expect(requests().some((r) => r.method === 'DELETE')).toBe(false);

    const { data } = await call('annulla_sala', { ...args, diUnAltro: true });
    expect(data).toMatchObject({ prenotataDa: 'Zeno Blu' });
    expect(requests().filter((r) => r.method === 'DELETE')).toHaveLength(1);
  });

  it.each([
    ['di un altro senza permessi', roomWith(false), 'può annullarla solo'],
    ['inesistente', [], 'non trovata'],
  ])('non annulla: %s', async (_name, rooms, message) => {
    const { call, requests } = await setup({
      'GET /users/5/meetings': [],
      'GET /meeting-rooms': rooms,
      ...deleted(),
    });
    const result = await call('annulla_sala', { ...args, diUnAltro: true });
    expect(result).toMatchObject({ isError: true, text: expect.stringContaining(message) });
    expect(requests().some((r) => r.method === 'DELETE')).toBe(false);
  });
});

describe('amministratori', () => {
  const FORBIDDEN = 'Non puoi accedere ai dati di un altro utente';
  const forbidden = () => Response.json({ message: FORBIDDEN }, { status: 403 });
  const ZENO = {
    id: 8,
    name: 'Zeno',
    surname: 'Blu',
    email: 'zeno@example.com',
    gmail: 'zeno.privato@example.com',
    phone: '+391111111',
    jobTitle: 'Dev',
    role: 'ADMIN',
    defaultLocationId: 9,
    adminOf: [10],
  };
  const STATS = {
    from: '2026-12-01',
    to: '2026-12-16',
    totals: {
      daysInOffice: 0,
      bookings: 0,
      noShows: 0,
      cancelled: 0,
      attendanceRate: null,
      averageDaysPerWeek: 0,
      workingDays: 11,
      officeShare: 0,
    },
    streaks: { longest: 0 },
    monthly: [],
  };

  it('cerca utenti: filtri e pagina al server, contatti nella risposta', async () => {
    const { call, requests } = await setup({
      'GET /users': { items: [ZENO], total: 21, pages: 2, overall: 40 },
    });
    const { data, text } = await call('cerca_utenti', {
      testo: 'zeno',
      sedeId: 9,
      ruolo: 'admin',
      pagina: 2,
    });
    expect(data).toMatchObject({ trovati: 21, pagina: 2, pagine: 2 });
    expect(data.utenti).toEqual([
      {
        utenteId: 8,
        nome: 'Zeno Blu',
        email: ZENO.email,
        telefono: ZENO.phone,
        qualifica: 'Dev',
        ruolo: 'admin di sede',
        sede: 'Milano',
        amministra: ['Palermo'],
      },
    ]);
    expect(text).not.toContain(ZENO.gmail);
    const request = requests().find((r) => r.url.pathname === '/api/users');
    expect(Object.fromEntries(request?.url.searchParams ?? [])).toEqual({
      skip: '20',
      take: '20',
      search: 'zeno',
      locationId: '9',
      role: 'ADMIN',
    });
  });

  it('prenotazioni di un utente: chiede quelle del suo id', async () => {
    const { call, requests } = await setup({
      'GET /bookings': { items: [BOOKING], total: 1 },
      'GET /users/8/meetings': [],
    });
    const { data } = await call('prenotazioni_utente', { utenteId: 8 });
    expect(data.posti).toHaveLength(1);
    const bookings = requests().find((r) => r.url.pathname === '/api/bookings');
    expect(bookings?.url.searchParams.get('userId')).toBe('8');
  });

  it('utente normale: rifiuto del server, mai le proprie prenotazioni al posto di quelle altrui', async () => {
    const { call } = await setup({
      // Il server ignora userId per chi non gestisce sedi: risponde con le proprie
      'GET /bookings': { items: [BOOKING], total: 1 },
      'GET /users/8/meetings': forbidden(),
      'GET /users': forbidden(),
      'GET /users/8/stats': forbidden(),
    });
    const refused = { isError: true, text: FORBIDDEN };
    expect(await call('prenotazioni_utente', { utenteId: 8 })).toMatchObject(refused);
    expect(await call('cerca_utenti')).toMatchObject(refused);
    expect(await call('statistiche_utente', { utenteId: 8 })).toMatchObject(refused);
  });

  it('statistiche di un utente senza presenze', async () => {
    const { call } = await setup({ 'GET /users/8/stats': STATS });
    const { data } = await call('statistiche_utente', { utenteId: 8, mesi: 3 });
    expect(data).toMatchObject({ giorniInSede: 0, presenzaSulPrenotato: null });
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
