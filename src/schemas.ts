import { z } from 'zod';

// Solo i campi che servono ai tool: tutto il resto della risposta viene scartato.

const Slot = z.enum(['FULL_DAY', 'MORNING', 'AFTERNOON']);
export type Slot = z.infer<typeof Slot>;
const Role = z.enum(['USER', 'ADMIN', 'SUPER_ADMIN']);
export type Role = z.infer<typeof Role>;
const HalfDay = z.enum(['free', 'booked', 'mine']);

export const Me = z.object({
  id: z.number(),
  name: z.string(),
  surname: z.string(),
  defaultLocationId: z.number(),
  access: z.object({ level: Role, adminOf: z.array(z.number()) }),
});

/** Utenti visti da chi li gestisce: l'unico schema con i dati personali dei colleghi. */
export const UserPage = z.object({
  items: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      surname: z.string(),
      email: z.string(),
      phone: z.string().nullable(),
      jobTitle: z.string().nullable(),
      role: Role,
      defaultLocationId: z.number(),
      adminOf: z.array(z.number()),
    })
  ),
  total: z.number(),
  pages: z.number(),
});

export const Summary = z.object({
  daysInOfficeThisMonth: z.number(),
  checkInStreak: z.number(),
  upcomingBookings: z.number(),
});

export const UsualDesk = z
  .object({
    deskId: z.number(),
    seatNumber: z.number(),
    roomName: z.string(),
    tableName: z.string().nullable(),
    locationId: z.number(),
    slot: Slot,
  })
  .nullable();

export const Locations = z.array(
  z.object({ id: z.number(), name: z.string(), city: z.string().nullable() })
);

export const Availability = z.array(
  z.object({
    name: z.string(),
    notice: z.string().nullable(),
    tables: z.array(z.object({ id: z.number(), name: z.string() })),
    desks: z.array(
      z.object({
        id: z.number(),
        seatNumber: z.number(),
        tableId: z.number().nullable(),
        isActive: z.boolean(),
        morning: HalfDay,
        afternoon: HalfDay,
        bookings: z.array(z.object({ userId: z.number(), userName: z.string(), slot: Slot })),
      })
    ),
  })
);

export const Days = z.object({
  days: z.array(
    z.object({
      date: z.string(),
      totalDesks: z.number(),
      freeDesks: z.number(),
      partialDesks: z.number(),
      occupancy: z.number(),
      mySlot: Slot.nullable(),
    })
  ),
});

export const Holidays = z.array(z.object({ date: z.string(), name: z.string() }));

export const Booking = z.object({
  id: z.number(),
  date: z.string(),
  status: z.enum(['BOOKED', 'CANCELLED', 'CHECKED_IN', 'NO_SHOW']),
  slot: Slot,
  cancellableUntil: z.string(),
  user: z.object({ id: z.number(), name: z.string(), surname: z.string() }),
  desk: z.object({
    seatNumber: z.number(),
    room: z.object({ name: z.string(), locationId: z.number() }),
    table: z.object({ name: z.string() }).nullable(),
  }),
});

export const BookingPage = z.object({ items: z.array(Booking), total: z.number() });

export const Meetings = z.array(
  z.object({
    id: z.number(),
    date: z.string(),
    start: z.string(),
    end: z.string(),
    title: z.string().nullable(),
    room: z.string(),
    location: z.string(),
  })
);

export const MeetingBooking = z.object({
  id: z.number(),
  roomId: z.number(),
  date: z.string(),
  start: z.string(),
  end: z.string(),
  title: z.string().nullable(),
});

/** Risposta 204, senza contenuto. */
export const Empty = z.undefined();

export const MeetingRooms = z.array(
  z.object({
    id: z.number(),
    name: z.string(),
    capacity: z.number(),
    screens: z.number(),
    equipment: z.array(z.string()),
    notice: z.string().nullable(),
    bookings: z.array(
      z.object({
        id: z.number(),
        start: z.string(),
        end: z.string(),
        title: z.string().nullable(),
        user: z.object({ name: z.string(), surname: z.string() }),
        mine: z.boolean(),
        canCancel: z.boolean(),
      })
    ),
  })
);

export const Stats = z.object({
  from: z.string(),
  to: z.string(),
  totals: z.object({
    daysInOffice: z.number(),
    bookings: z.number(),
    noShows: z.number(),
    cancelled: z.number(),
    /** `null` senza check-in né assenze nel periodo. */
    attendanceRate: z.number().nullable(),
    averageDaysPerWeek: z.number(),
    workingDays: z.number(),
    officeShare: z.number(),
  }),
  streaks: z.object({ longest: z.number() }),
  monthly: z.array(
    z.object({
      month: z.string(),
      fullDays: z.number(),
      halfDays: z.number(),
      noShows: z.number(),
    })
  ),
});
