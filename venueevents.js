'use strict';

/**
 * A venue's events: a gig, a quiz night, a cooking class, a New Year party.
 *
 * Each has a day and a start time in the venue's own time, a number of places,
 * and one or more ticket types with their own prices (Early Bird, General, a
 * table for four). Guests book tickets from the venue's page, its own website
 * (the embed code) or a link; the desk sells at the door or over the phone.
 * Every booking has a reference the guest shows at the door, where the desk
 * checks them in.
 *
 * Not review events — those are events.js.
 *
 * The day is stored as a date and the times as times, in the venue's time
 * zone, because that is what an event is: "Friday the 18th at 8 pm" here,
 * whatever the clock says anywhere else. An event is over once its day is.
 *
 * Statuses an owner sets: draft (being set up, not on sale), on_sale, and
 * cancelled. Sold Out and Finished are read off the event, never stored, so
 * they cannot disagree with it.
 */

const { one, all, query, tx } = require('./db');
const nights = require('./nights');
const market = require('./market');
const customers = require('./customers');

function fail(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

const STATUSES = ['draft', 'on_sale', 'cancelled'];
const BOOKING_STATUSES = ['confirmed', 'checked_in', 'cancelled'];
const MAX_TICKET_TYPES = 10;
/** Tickets in one booking: a group, not a block resold elsewhere. */
const MAX_PER_BOOKING = 20;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The venue's own time zone, and today in it. */
async function venueClock(subscriberId) {
  const row = await one('SELECT timezone, currency FROM subscribers WHERE id = $1', [subscriberId]);
  const timeZone = row?.timezone || 'Asia/Bangkok';
  return { timeZone, today: nights.todayAt(timeZone), currency: row?.currency || 'THB' };
}

/* -------------------------------------------------------------- validation */

function text(value, max) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max + 1);
}

/**
 * An event as the owner wrote it. Errors are sentences for the form.
 *
 * @returns {{ok: true, event: object} | {ok: false, error: string}}
 */
function checkEvent(body = {}) {
  const title = text(body.title, 120);
  if (!title) return { ok: false, error: 'Give the event a name.' };
  if (title.length > 120) return { ok: false, error: 'Keep the name under 120 characters.' };

  const day = String(body.day ?? '');
  if (!DATE_RE.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) {
    return { ok: false, error: 'Pick the day it is on.' };
  }
  const startsAt = String(body.startsAt ?? '');
  if (!TIME_RE.test(startsAt)) return { ok: false, error: 'Add the time it starts.' };
  const endsAt = String(body.endsAt ?? '');
  if (endsAt && !TIME_RE.test(endsAt)) return { ok: false, error: 'That end time is not a time.' };

  const description = String(body.description ?? '').trim();
  if (description.length > 4000) return { ok: false, error: 'Keep the description under 4,000 characters.' };

  const capacity = Number(body.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000) {
    return { ok: false, error: 'Places has to be a whole number from 1 up.' };
  }

  const status = String(body.status ?? 'draft');
  if (!STATUSES.includes(status)) return { ok: false, error: 'Choose Draft, On Sale or Cancelled.' };

  const list = Array.isArray(body.tickets) ? body.tickets : [];
  if (list.length === 0) return { ok: false, error: 'Add at least one ticket type, even if it is free.' };
  if (list.length > MAX_TICKET_TYPES) return { ok: false, error: `Up to ${MAX_TICKET_TYPES} ticket types.` };
  const tickets = [];
  for (const raw of list) {
    const name = text(raw?.name, 60);
    if (!name) return { ok: false, error: 'Every ticket type needs a name, like General or Early Bird.' };
    if (name.length > 60) return { ok: false, error: 'Keep ticket names under 60 characters.' };
    const priceMinor = Number(raw?.priceMinor);
    if (!Number.isInteger(priceMinor) || priceMinor < 0 || priceMinor > 100_000_000) {
      return { ok: false, error: `Give ${name} a price, or 0 for free.` };
    }
    const limit = raw?.limit === null || raw?.limit === '' || raw?.limit === undefined ? null : Number(raw.limit);
    if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 100000)) {
      return { ok: false, error: `The limit on ${name} has to be a whole number, or empty for no limit.` };
    }
    const id = Number(raw?.id);
    tickets.push({ id: Number.isSafeInteger(id) && id > 0 ? id : null, name, priceMinor, limit });
  }

  return {
    ok: true,
    event: { title, day, startsAt, endsAt: endsAt || null, description, capacity, status, tickets },
  };
}

/** The guest at the door or on the phone: a name, and the rest if given. */
function checkDeskGuest(body = {}) {
  const name = text(body.name, 120);
  if (!name) return { ok: false, error: 'Add the name the tickets are under.' };
  const email = text(body.email, 254).toLowerCase();
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: 'That email address is not one.' };
  const phone = text(body.phone, 24);
  return { ok: true, guest: { name, email: email || null, phone: phone || null, requests: '' } };
}

/** [{ticketId, qty}], merged and checked. */
function checkLines(list) {
  const by = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    const ticketId = Number(raw?.ticketId);
    const qty = Number(raw?.qty);
    if (!Number.isSafeInteger(ticketId) || !Number.isInteger(qty) || qty < 0) {
      return { ok: false, error: 'Pick how many tickets.' };
    }
    if (qty > 0) by.set(ticketId, (by.get(ticketId) || 0) + qty);
  }
  const lines = [...by].map(([ticketId, qty]) => ({ ticketId, qty }));
  const count = lines.reduce((n, l) => n + l.qty, 0);
  if (count === 0) return { ok: false, error: 'Pick at least one ticket.' };
  if (count > MAX_PER_BOOKING) return { ok: false, error: `Up to ${MAX_PER_BOOKING} tickets in one booking.` };
  return { ok: true, lines };
}

/* ------------------------------------------------------------------ reading */

/** Tickets sold, by event and by ticket type: every booking not cancelled. */
const SOLD = `
  SELECT l.event_id, l.ticket_id, sum(l.qty)::int AS sold, sum(l.qty * l.unit_minor)::bigint AS revenue
    FROM event_booking_lines l
    JOIN event_bookings b ON b.id = l.booking_id
   WHERE b.status <> 'cancelled'
   GROUP BY l.event_id, l.ticket_id`;

function toTime(value) {
  return value ? String(value).slice(0, 5) : null;
}

/** What a list row, the calendar and the public pages say about an event. */
function shape(row, today, ticketRows = []) {
  const sold = Number(row.sold || 0);
  const finished = row.day < today;
  const state =
    row.status === 'cancelled'
      ? 'cancelled'
      : finished
        ? 'finished'
        : row.status === 'draft'
          ? 'draft'
          : sold >= row.capacity
            ? 'sold_out'
            : 'on_sale';
  const tickets = ticketRows.map((t) => ({
    id: t.id,
    name: t.name,
    priceMinor: Number(t.price_minor),
    limit: t.qty_limit,
    sold: Number(t.sold || 0),
    left: Math.max(
      0,
      Math.min(row.capacity - sold, t.qty_limit === null ? Infinity : t.qty_limit - Number(t.sold || 0))
    ),
  }));
  // "From" is the cheapest ticket still on sale: a sold-out Early Bird is not
  // a price anybody can pay any more.
  const onSale = tickets.filter((t) => t.left > 0);
  const fromList = (onSale.length ? onSale : tickets).map((t) => t.priceMinor);
  return {
    id: row.id,
    title: row.title,
    day: row.day,
    startsAt: toTime(row.starts_at),
    endsAt: toTime(row.ends_at),
    description: row.description || '',
    capacity: row.capacity,
    status: row.status,
    state,
    sold,
    left: Math.max(0, row.capacity - sold),
    checkedIn: Number(row.checked_in || 0),
    revenueMinor: Number(row.revenue || 0),
    fromMinor: fromList.length ? Math.min(...fromList) : null,
    tickets,
  };
}

const EVENT_ROWS = `
  SELECT e.*, to_char(e.day, 'YYYY-MM-DD') AS day,
         coalesce(s.sold, 0) AS sold, coalesce(s.revenue, 0) AS revenue,
         coalesce(c.checked_in, 0) AS checked_in
    FROM venue_events e
    LEFT JOIN (SELECT event_id, sum(sold)::int AS sold, sum(revenue)::bigint AS revenue
                 FROM (${SOLD}) x GROUP BY event_id) s ON s.event_id = e.id
    LEFT JOIN (SELECT b.event_id, sum(l.qty)::int AS checked_in
                 FROM event_bookings b JOIN event_booking_lines l ON l.booking_id = b.id
                WHERE b.status = 'checked_in' GROUP BY b.event_id) c ON c.event_id = e.id`;

async function ticketsOf(eventIds) {
  if (eventIds.length === 0) return new Map();
  const rows = await all(
    `SELECT t.*, coalesce(s.sold, 0) AS sold
       FROM event_tickets t
       LEFT JOIN (${SOLD}) s ON s.ticket_id = t.id
      WHERE t.event_id = ANY($1::int[])
      ORDER BY t.sort, t.id`,
    [eventIds]
  );
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.event_id)) by.set(r.event_id, []);
    by.get(r.event_id).push(r);
  }
  return by;
}

/**
 * The venue's events for its dashboard: upcoming first (soonest first), then
 * past ones (latest first), or only those between two days for the calendar
 * and Today.
 */
async function list(subscriberId, { from = null, to = null, when = 'all' } = {}) {
  const { today, currency } = await venueClock(subscriberId);
  const where = ['e.subscriber_id = $1'];
  const params = [subscriberId];
  if (from) {
    params.push(from);
    where.push(`e.day >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    where.push(`e.day <= $${params.length}::date`);
  }
  if (when === 'upcoming') {
    params.push(today);
    where.push(`e.day >= $${params.length}::date`);
  } else if (when === 'past') {
    params.push(today);
    where.push(`e.day < $${params.length}::date`);
  }
  const rows = await all(
    `${EVENT_ROWS} WHERE ${where.join(' AND ')}
      ORDER BY (e.day < $${params.push(today)}::date),
               CASE WHEN e.day >= $${params.length}::date THEN e.day END ASC,
               CASE WHEN e.day < $${params.length}::date THEN e.day END DESC,
               e.starts_at`,
    params
  );
  const tickets = await ticketsOf(rows.map((r) => r.id));
  return { today, currency, events: rows.map((r) => shape(r, today, tickets.get(r.id) || [])) };
}

/** One event, its ticket types and everyone booked on it. */
async function get(subscriberId, id) {
  const { today, currency } = await venueClock(subscriberId);
  const row = await one(`${EVENT_ROWS} WHERE e.subscriber_id = $1 AND e.id = $2`, [subscriberId, id]);
  if (!row) return null;
  const tickets = await ticketsOf([row.id]);
  const bookings = await all(
    `SELECT b.id, b.reference, b.guest_name, b.guest_email, b.guest_phone, b.status, b.source,
            b.total_minor, b.notes, b.created_at, b.checked_in_at,
            json_agg(json_build_object('ticketId', l.ticket_id, 'name', t.name, 'qty', l.qty,
                                       'unitMinor', l.unit_minor) ORDER BY t.sort, t.id) AS lines
       FROM event_bookings b
       JOIN event_booking_lines l ON l.booking_id = b.id
       JOIN event_tickets t ON t.id = l.ticket_id
      WHERE b.event_id = $1
      GROUP BY b.id
      ORDER BY (b.status = 'cancelled'), b.guest_name`,
    [row.id]
  );
  return {
    today,
    currency,
    event: shape(row, today, tickets.get(row.id) || []),
    bookings: bookings.map((b) => ({
      id: b.id,
      reference: b.reference,
      name: b.guest_name,
      email: b.guest_email,
      phone: b.guest_phone,
      status: b.status,
      source: b.source,
      totalMinor: Number(b.total_minor),
      notes: b.notes || '',
      tickets: b.lines.reduce((n, l) => n + l.qty, 0),
      lines: b.lines,
      createdAt: b.created_at,
      checkedInAt: b.checked_in_at,
    })),
  };
}

/* ------------------------------------------------------------------ writing */

/** Ticket types as the form left them: kept, changed, added, removed. */
async function writeTickets(client, { subscriberId, eventId, tickets, capacity }) {
  const had = (
    await client.query(
      `SELECT t.id, t.name, coalesce(s.sold, 0) AS sold
         FROM event_tickets t LEFT JOIN (${SOLD}) s ON s.ticket_id = t.id
        WHERE t.event_id = $1`,
      [eventId]
    )
  ).rows;
  const keep = new Set(tickets.filter((t) => t.id).map((t) => t.id));
  for (const gone of had.filter((t) => !keep.has(t.id))) {
    const anyBooked = await client.query('SELECT 1 FROM event_booking_lines WHERE ticket_id = $1 LIMIT 1', [gone.id]);
    if (anyBooked.rows[0]) {
      throw fail(409, `${gone.name} has been booked, so it stays. Set a limit on it to stop selling it.`);
    }
    await client.query('DELETE FROM event_tickets WHERE id = $1', [gone.id]);
  }
  let sort = 0;
  for (const t of tickets) {
    sort += 1;
    if (t.id && had.some((h) => h.id === t.id)) {
      const sold = Number(had.find((h) => h.id === t.id).sold);
      if (t.limit !== null && t.limit < sold) {
        throw fail(409, `${sold} ${t.name} tickets are sold already, so its limit cannot be under ${sold}.`);
      }
      await client.query(
        'UPDATE event_tickets SET name = $2, price_minor = $3, qty_limit = $4, sort = $5 WHERE id = $1',
        [t.id, t.name, t.priceMinor, t.limit, sort]
      );
    } else {
      await client.query(
        `INSERT INTO event_tickets (subscriber_id, event_id, name, price_minor, qty_limit, sort)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [subscriberId, eventId, t.name, t.priceMinor, t.limit, sort]
      );
    }
  }
  const sold = (await client.query(`SELECT coalesce(sum(sold), 0)::int AS n FROM (${SOLD}) s WHERE s.event_id = $1`, [eventId]))
    .rows[0].n;
  if (capacity < sold) throw fail(409, `${sold} tickets are sold already, so places cannot be under ${sold}.`);
}

async function create(subscriberId, event) {
  return tx(async (client) => {
    const row = (
      await client.query(
        `INSERT INTO venue_events (subscriber_id, title, day, starts_at, ends_at, description, capacity, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [subscriberId, event.title, event.day, event.startsAt, event.endsAt, event.description, event.capacity, event.status]
      )
    ).rows[0];
    await writeTickets(client, { subscriberId, eventId: row.id, tickets: event.tickets, capacity: event.capacity });
    return row.id;
  });
}

async function update(subscriberId, id, event) {
  await tx(async (client) => {
    const found = await client.query('SELECT id FROM venue_events WHERE id = $1 AND subscriber_id = $2 FOR UPDATE', [
      id,
      subscriberId,
    ]);
    if (!found.rows[0]) throw fail(404, 'No such event.');
    await client.query(
      `UPDATE venue_events SET title = $3, day = $4, starts_at = $5, ends_at = $6, description = $7,
              capacity = $8, status = $9, updated_at = now()
        WHERE id = $1 AND subscriber_id = $2`,
      [id, subscriberId, event.title, event.day, event.startsAt, event.endsAt, event.description, event.capacity, event.status]
    );
    await writeTickets(client, { subscriberId, eventId: id, tickets: event.tickets, capacity: event.capacity });
  });
}

/** Only an event nobody has booked: once anyone has, it is cancelled instead. */
async function remove(subscriberId, id) {
  const booked = await one('SELECT 1 FROM event_bookings WHERE event_id = $1 LIMIT 1', [id]);
  if (booked) throw fail(409, 'People have booked this event. Set it to Cancelled instead, so their bookings are kept.');
  const result = await query('DELETE FROM venue_events WHERE id = $1 AND subscriber_id = $2', [id, subscriberId]);
  if (!result.rowCount) throw fail(404, 'No such event.');
}

/**
 * Book tickets.
 *
 * Inside one transaction holding the event's row, so two guests racing for the
 * last places cannot both have them. The total the guest saw comes with the
 * request; a price changed in between refuses the booking with the new one.
 *
 * `source` is where it came from: 'website' (the venue's own site), 'marketplace'
 * (reviewslip.com) or 'desk' (sold at the door or on the phone). Only the desk
 * may sell for an event that is not on sale yet.
 *
 * @returns {Promise<{reference: string, key: string|null, id: number, totalMinor: number}>}
 */
async function book({ subscriberId, eventId, lines, guest, expectTotalMinor = null, source }) {
  const { today } = await venueClock(subscriberId);
  const reference = market.makeReference();
  const result = await tx(async (client) => {
    const event = (
      await client.query(
        `SELECT id, title, capacity, status, to_char(day, 'YYYY-MM-DD') AS day
           FROM venue_events WHERE id = $1 AND subscriber_id = $2 FOR UPDATE`,
        [eventId, subscriberId]
      )
    ).rows[0];
    if (!event) throw fail(404, 'No such event.');
    if (event.status === 'cancelled') throw fail(409, 'This event is cancelled.');
    if (event.day < today) throw fail(409, 'This event is over.');
    if (source !== 'desk' && event.status !== 'on_sale') throw fail(409, 'Tickets for this event are not on sale.');

    const tickets = (
      await client.query(
        `SELECT t.id, t.name, t.price_minor, t.qty_limit, coalesce(s.sold, 0) AS sold
           FROM event_tickets t LEFT JOIN (${SOLD}) s ON s.ticket_id = t.id
          WHERE t.event_id = $1`,
        [eventId]
      )
    ).rows;
    const soldAll = tickets.reduce((n, t) => n + Number(t.sold), 0);
    const wanted = lines.reduce((n, l) => n + l.qty, 0);
    if (soldAll + wanted > event.capacity) {
      const left = Math.max(0, event.capacity - soldAll);
      throw fail(409, left === 0 ? 'Sold out.' : `Only ${left} place${left === 1 ? '' : 's'} left.`);
    }
    let totalMinor = 0;
    const priced = [];
    for (const line of lines) {
      const t = tickets.find((x) => x.id === line.ticketId);
      if (!t) throw fail(404, 'That ticket type is not on this event.');
      if (t.qty_limit !== null && Number(t.sold) + line.qty > t.qty_limit) {
        const left = Math.max(0, t.qty_limit - Number(t.sold));
        throw fail(409, left === 0 ? `${t.name} is sold out.` : `Only ${left} ${t.name} left.`);
      }
      totalMinor += Number(t.price_minor) * line.qty;
      priced.push({ ...line, unitMinor: Number(t.price_minor), name: t.name });
    }
    if (expectTotalMinor !== null && Number(expectTotalMinor) !== totalMinor) {
      throw Object.assign(fail(409, 'The price changed while you were booking. Check the new total.'), { totalMinor });
    }

    const customerId = await customers.attach(client, {
      subscriberId,
      name: guest.name,
      email: guest.email,
      phone: guest.phone,
    });
    const booking = (
      await client.query(
        `INSERT INTO event_bookings
           (subscriber_id, event_id, reference, guest_name, guest_email, guest_phone, notes,
            status, source, total_minor, customer_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'confirmed',$8,$9,$10) RETURNING id`,
        [subscriberId, eventId, reference, guest.name, guest.email, guest.phone, guest.requests || null, source, totalMinor, customerId]
      )
    ).rows[0];
    for (const line of priced) {
      await client.query(
        `INSERT INTO event_booking_lines (booking_id, event_id, ticket_id, qty, unit_minor)
         VALUES ($1, $2, $3, $4, $5)`,
        [booking.id, eventId, line.ticketId, line.qty, line.unitMinor]
      );
    }
    return { id: booking.id, totalMinor, event, priced };
  });
  return { reference, key: market.accessKeyFor(reference), ...result };
}

/** Check in at the door, undo it, or cancel. Cancelling gives the places back. */
async function setBookingStatus(subscriberId, bookingId, status) {
  if (!BOOKING_STATUSES.includes(status)) throw fail(400, 'Choose Booked, Checked In or Cancelled.');
  const result = await query(
    `UPDATE event_bookings
        SET status = $3,
            checked_in_at = CASE WHEN $3 = 'checked_in' THEN coalesce(checked_in_at, now()) ELSE NULL END,
            updated_at = now()
      WHERE id = $1 AND subscriber_id = $2
      RETURNING id`,
    [bookingId, subscriberId, status]
  );
  if (!result.rowCount) throw fail(404, 'No such booking.');
}

/** A booking by its reference, for the desk's search box. */
async function byReference(subscriberId, reference) {
  return one(
    `SELECT id, event_id FROM event_bookings WHERE subscriber_id = $1 AND reference = $2`,
    [subscriberId, String(reference ?? '').trim().toUpperCase()]
  );
}

/* ------------------------------------------------------------------- public */

/** What is on: the venue's events on sale or sold out, from today. */
async function upcoming(subscriberId) {
  const { today, currency } = await venueClock(subscriberId);
  const rows = await all(
    `${EVENT_ROWS} WHERE e.subscriber_id = $1 AND e.status = 'on_sale' AND e.day >= $2::date
      ORDER BY e.day, e.starts_at LIMIT 50`,
    [subscriberId, today]
  );
  const tickets = await ticketsOf(rows.map((r) => r.id));
  return { currency, events: rows.map((r) => publicShape(shape(r, today, tickets.get(r.id) || []))) };
}

/** One event for its public page: nothing about who booked it. */
async function publicEvent(subscriberId, id) {
  const { today, currency } = await venueClock(subscriberId);
  const row = await one(`${EVENT_ROWS} WHERE e.subscriber_id = $1 AND e.id = $2 AND e.status <> 'draft'`, [
    subscriberId,
    id,
  ]);
  if (!row) return null;
  const tickets = await ticketsOf([row.id]);
  return { currency, event: publicShape(shape(row, today, tickets.get(row.id) || [])) };
}

function publicShape(e) {
  return {
    id: e.id,
    title: e.title,
    day: e.day,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    description: e.description,
    state: e.state,
    left: e.left,
    fromMinor: e.fromMinor,
    tickets: e.tickets.map((t) => ({ id: t.id, name: t.name, priceMinor: t.priceMinor, left: t.left })),
  };
}

/** A guest's booking again, by reference. The key is checked by the caller. */
async function view(reference) {
  const row = await one(
    `SELECT b.*, e.title, to_char(e.day, 'YYYY-MM-DD') AS day, e.starts_at, e.ends_at,
            e.status AS event_status, s.slug, s.name AS venue_name, s.currency, s.market_profile
       FROM event_bookings b
       JOIN venue_events e ON e.id = b.event_id
       JOIN subscribers s ON s.id = b.subscriber_id
      WHERE b.reference = $1`,
    [reference]
  );
  if (!row) return null;
  const lines = await all(
    `SELECT t.name, l.qty, l.unit_minor FROM event_booking_lines l JOIN event_tickets t ON t.id = l.ticket_id
      WHERE l.booking_id = $1 ORDER BY t.sort, t.id`,
    [row.id]
  );
  const profile = market.parseProfile(row.market_profile);
  return {
    reference: row.reference,
    status: row.status,
    guestName: row.guest_name,
    totalMinor: Number(row.total_minor),
    currency: row.currency || 'THB',
    lines: lines.map((l) => ({ name: l.name, qty: l.qty, unitMinor: Number(l.unit_minor) })),
    event: {
      id: row.event_id,
      title: row.title,
      day: row.day,
      startsAt: toTime(row.starts_at),
      endsAt: toTime(row.ends_at),
      cancelled: row.event_status === 'cancelled',
    },
    venue: { slug: row.slug, name: row.venue_name, contact: profile.contact },
  };
}

module.exports = {
  STATUSES,
  BOOKING_STATUSES,
  checkEvent,
  checkDeskGuest,
  checkLines,
  list,
  get,
  create,
  update,
  remove,
  book,
  setBookingStatus,
  byReference,
  upcoming,
  publicEvent,
  view,
};
