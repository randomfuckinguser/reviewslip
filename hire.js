'use strict';

/**
 * Hire: people booking the business to come to them. A mobile stage, a band,
 * a DJ, a sound and light crew, a caterer: someone has an event somewhere and
 * wants the business there on the day.
 *
 * They send a request from the business's hire page, its own website (the
 * embed code) or a link: the day or days, the times, where, what the event
 * is, how many people, and a message. The business accepts it, sends a price
 * for them to accept, or declines. A confirmed booking holds its days: the
 * hire page will not take a request for a held day, and the business sees a
 * clash before it accepts one.
 *
 * Statuses: requested (waiting on the business), quoted (waiting on the
 * customer), confirmed, declined, cancelled. Done and Expired are read off the
 * dates, never stored: a confirmed job whose last day is past is done, and a
 * request nobody answered before its day is expired.
 *
 * Days and times are the business's own (its time zone), as for rooms.
 */

const { one, all, query, tx } = require('./db');
const nights = require('./nights');
const market = require('./market');
const customers = require('./customers');
const tariff = require('./tariff');

function fail(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

const STATUSES = ['requested', 'quoted', 'confirmed', 'declined', 'cancelled'];
const ACTIONS = ['accept', 'quote', 'decline', 'cancel'];
/** One booking covers at most this many days: a festival, not a season. */
const MAX_DAYS = 14;
const MAX_PACKAGES = 12;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s()-]{6,24}$/;
/** The most a price can be: a hundred million in the currency's units. */
const MAX_PRICE_MINOR = 100_000_000_00;

/** The business's time zone, and today in it. */
async function clock(subscriberId) {
  const row = await one('SELECT timezone, currency FROM subscribers WHERE id = $1', [subscriberId]);
  const timeZone = row?.timezone || 'Asia/Bangkok';
  return { today: nights.todayAt(timeZone), currency: row?.currency || 'THB' };
}

/* -------------------------------------------------------------- validation */

function text(value, max) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max + 1);
}

function isDay(value) {
  return DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** A price typed in whole units ("15000", "15,000.50") or given in minor units. */
function priceFrom(body) {
  if (body.priceMinor === null || body.priceMinor === undefined || body.priceMinor === '') return { ok: true, price: null };
  const minor = Number(body.priceMinor);
  if (!Number.isSafeInteger(minor) || minor < 0 || minor > MAX_PRICE_MINOR) {
    return { ok: false, error: 'The price has to be a number, 0 or more.' };
  }
  return { ok: true, price: minor };
}

/**
 * What the event is, when and where: the same for a request from the hire page
 * and a booking the business takes by phone. Errors are sentences for the form.
 *
 * @returns {{ok: true, job: object} | {ok: false, error: string}}
 */
function checkJob(body = {}) {
  const firstDay = String(body.firstDay ?? '');
  if (!isDay(firstDay)) return { ok: false, error: 'Pick the day of the event.' };
  const lastDay = body.lastDay ? String(body.lastDay) : firstDay;
  if (!isDay(lastDay)) return { ok: false, error: 'That last day is not a day.' };
  if (lastDay < firstDay) return { ok: false, error: 'The last day has to be on or after the first.' };
  if (daysBetween(firstDay, lastDay) + 1 > MAX_DAYS) {
    return { ok: false, error: `One booking covers up to ${MAX_DAYS} days. Send a request for each stretch.` };
  }
  const startsAt = String(body.startsAt ?? '');
  if (startsAt && !TIME_RE.test(startsAt)) return { ok: false, error: 'That start time is not a time.' };
  const endsAt = String(body.endsAt ?? '');
  if (endsAt && !TIME_RE.test(endsAt)) return { ok: false, error: 'That end time is not a time.' };

  const occasion = text(body.occasion, 120);
  if (!occasion) return { ok: false, error: 'Say what the event is: a wedding, a festival, a party.' };
  if (occasion.length > 120) return { ok: false, error: 'Keep what the event is under 120 characters.' };
  const place = text(body.place, 200);
  if (!place) return { ok: false, error: 'Say where it is: the venue, or the address.' };
  if (place.length > 200) return { ok: false, error: 'Keep where it is under 200 characters.' };

  let audience = null;
  if (body.audience !== null && body.audience !== undefined && body.audience !== '') {
    audience = Number(body.audience);
    if (!Number.isInteger(audience) || audience < 1 || audience > 1_000_000) {
      return { ok: false, error: 'How many people has to be a whole number from 1 up.' };
    }
  }
  let packageId = null;
  if (body.packageId !== null && body.packageId !== undefined && body.packageId !== '') {
    packageId = Number(body.packageId);
    if (!Number.isSafeInteger(packageId) || packageId < 1) return { ok: false, error: 'That package is not one of ours.' };
  }
  const message = String(body.message ?? '').trim();
  if (message.length > 2000) return { ok: false, error: 'Keep the message under 2,000 characters.' };

  return {
    ok: true,
    job: { firstDay, lastDay, startsAt: startsAt || null, endsAt: endsAt || null, occasion, place, audience, packageId, message },
  };
}

/**
 * Who it is for. From the hire page an email and a phone number are needed,
 * for the reply; the business taking it by phone needs only a name.
 */
function checkContact(body = {}, { strict }) {
  const name = text(body.name, 120);
  if (!name) return { ok: false, error: 'Add your name.' };
  if (name.length > 120) return { ok: false, error: 'That name is too long.' };
  const organisation = text(body.organisation, 120);
  if (organisation.length > 120) return { ok: false, error: 'Keep the organisation under 120 characters.' };
  const email = text(body.email, 254).toLowerCase();
  const phone = text(body.phone, 24);
  if (strict || email) {
    if (!EMAIL_RE.test(email)) return { ok: false, error: 'Add an email address for the reply.' };
  }
  if (strict || phone) {
    if (!PHONE_RE.test(phone)) return { ok: false, error: 'Add a phone number, with the country code.' };
  }
  return { ok: true, contact: { name, organisation: organisation || null, email: email || null, phone: phone || null } };
}

/** The business's hire settings as the owner wrote them. */
function checkSettings(body = {}) {
  const intro = String(body.intro ?? '').trim();
  if (intro.length > 2000) return { ok: false, error: 'Keep the introduction under 2,000 characters.' };
  const list = Array.isArray(body.packages) ? body.packages : [];
  if (list.length > MAX_PACKAGES) return { ok: false, error: `Up to ${MAX_PACKAGES} packages.` };
  const packages = [];
  for (const raw of list) {
    const name = text(raw?.name, 80);
    if (!name) return { ok: false, error: 'Give every package a name, or remove it.' };
    if (name.length > 80) return { ok: false, error: 'Keep package names under 80 characters.' };
    const description = String(raw?.description ?? '').trim();
    if (description.length > 500) return { ok: false, error: `Keep ${name}'s description under 500 characters.` };
    let fromMinor = null;
    if (raw?.fromMinor !== null && raw?.fromMinor !== undefined && raw?.fromMinor !== '') {
      fromMinor = Number(raw.fromMinor);
      if (!Number.isSafeInteger(fromMinor) || fromMinor < 0 || fromMinor > MAX_PRICE_MINOR) {
        return { ok: false, error: `${name}'s price has to be a number, 0 or more.` };
      }
    }
    const id = Number(raw?.id);
    packages.push({ id: Number.isSafeInteger(id) && id > 0 ? id : null, name, description, fromMinor });
  }
  return { ok: true, settings: { enabled: body.enabled === true, intro, packages } };
}

/* ----------------------------------------------------------------- reading */

function toTime(value) {
  return value ? String(value).slice(0, 5) : null;
}

const ROWS = `
  SELECT r.*, to_char(r.first_day, 'YYYY-MM-DD') AS first_day_s, to_char(r.last_day, 'YYYY-MM-DD') AS last_day_s
    FROM hire_requests r`;

/** A request as the dashboard sees it, with its state read off the dates. */
function shape(row, today) {
  const firstDay = row.first_day_s;
  const lastDay = row.last_day_s;
  let state = row.status;
  if (row.status === 'confirmed' && lastDay < today) state = 'done';
  else if ((row.status === 'requested' || row.status === 'quoted') && firstDay < today) state = 'expired';
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    state,
    source: row.source,
    firstDay,
    lastDay,
    startsAt: toTime(row.starts_at),
    endsAt: toTime(row.ends_at),
    occasion: row.occasion,
    place: row.place,
    audience: row.audience,
    packageId: row.package_id,
    packageName: row.package_name,
    message: row.message,
    name: row.name,
    organisation: row.organisation,
    email: row.email,
    phone: row.phone,
    priceMinor: row.price_minor === null ? null : Number(row.price_minor),
    reply: row.reply,
    cancelledBy: row.cancelled_by,
    createdAt: row.created_at,
    repliedAt: row.replied_at,
    confirmedAt: row.confirmed_at,
  };
}

/**
 * The Hire screen, Today and the calendar. With from and to (YYYY-MM-DD), the
 * open and confirmed jobs that touch those days; without, everything from the
 * last year on, soonest first.
 */
async function list(subscriberId, { from = null, to = null } = {}) {
  const { today, currency } = await clock(subscriberId);
  const rows =
    from && to
      ? await all(
          `${ROWS} WHERE r.subscriber_id = $1 AND r.status IN ('requested', 'quoted', 'confirmed')
              AND r.last_day >= $2::date AND r.first_day <= $3::date
            ORDER BY r.first_day, r.starts_at NULLS FIRST, r.id`,
          [subscriberId, from, to]
        )
      : await all(
          `${ROWS} WHERE r.subscriber_id = $1 AND r.last_day >= ($2::date - 365)
            ORDER BY r.first_day, r.starts_at NULLS FIRST, r.id LIMIT 500`,
          [subscriberId, today]
        );
  return { today, currency, requests: rows.map((r) => shape(r, today)) };
}

/** Confirmed jobs on any of these days, other than this one. */
async function clashesWith(db, subscriberId, { firstDay, lastDay, exceptId = null }) {
  const rows = (
    await db.query(
      `${ROWS} WHERE r.subscriber_id = $1 AND r.status = 'confirmed'
          AND r.last_day >= $2::date AND r.first_day <= $3::date AND r.id <> coalesce($4, 0)
        ORDER BY r.first_day`,
      [subscriberId, firstDay, lastDay, exceptId]
    )
  ).rows;
  return rows;
}

async function packagesOf(subscriberId) {
  const rows = await all(
    'SELECT id, name, description, from_minor FROM hire_packages WHERE subscriber_id = $1 ORDER BY sort, id',
    [subscriberId]
  );
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    fromMinor: p.from_minor === null ? null : Number(p.from_minor),
  }));
}

/** One request, the confirmed jobs it clashes with, and the packages to pick from. */
async function get(subscriberId, id) {
  const { today, currency } = await clock(subscriberId);
  const row = await one(`${ROWS} WHERE r.subscriber_id = $1 AND r.id = $2`, [subscriberId, id]);
  if (!row) return null;
  const request = shape(row, today);
  const clashes = (
    await clashesWith({ query }, subscriberId, {
      firstDay: request.firstDay,
      lastDay: request.lastDay,
      exceptId: request.id,
    })
  ).map((r) => shape(r, today));
  return { today, currency, request, clashes, packages: await packagesOf(subscriberId) };
}

/* ----------------------------------------------------------------- writing */

async function packageName(client, subscriberId, packageId) {
  if (!packageId) return null;
  const row = (
    await client.query('SELECT name FROM hire_packages WHERE id = $1 AND subscriber_id = $2', [packageId, subscriberId])
  ).rows[0];
  if (!row) throw fail(400, 'That package is not one of ours.');
  return row.name;
}

/**
 * A request from the hire page. Refused for a day already past or already
 * booked; the customer is linked to the business's customer list.
 *
 * @returns {Promise<{id: number, reference: string, key: string|null}>}
 */
async function request({ subscriberId, job, contact, source }) {
  const { today } = await clock(subscriberId);
  if (job.firstDay < today) throw fail(400, 'That day is past. Pick a day from today on.');
  const reference = market.makeReference();
  const id = await tx(async (client) => {
    // One request at a time per business, so two cannot race for a free day.
    await client.query('SELECT id FROM subscribers WHERE id = $1 FOR UPDATE', [subscriberId]);
    const held = await clashesWith(client, subscriberId, job);
    if (held.length) {
      const day = held[0].first_day_s < job.firstDay ? job.firstDay : held[0].first_day_s;
      throw Object.assign(fail(409, `Already booked on ${day}. Pick another day.`), { day });
    }
    const name = await packageName(client, subscriberId, job.packageId);
    const customerId = await customers.attach(client, { subscriberId, ...contact });
    return insert(client, { subscriberId, reference, job, contact, packageName: name, customerId, status: 'requested', source });
  });
  return { id, reference, key: market.accessKeyFor(reference) };
}

async function insert(client, { subscriberId, reference, job, contact, packageName: pkg, customerId, status, source, priceMinor = null, reply = '' }) {
  const row = (
    await client.query(
      `INSERT INTO hire_requests
         (subscriber_id, reference, status, source, first_day, last_day, starts_at, ends_at, occasion, place,
          audience, package_id, package_name, message, name, organisation, email, phone, customer_id,
          price_minor, reply, confirmed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,
               CASE WHEN $3 = 'confirmed' THEN now() END)
       RETURNING id`,
      [
        subscriberId, reference, status, source, job.firstDay, job.lastDay, job.startsAt, job.endsAt, job.occasion,
        job.place, job.audience, job.packageId, pkg, job.message, contact.name, contact.organisation, contact.email,
        contact.phone, customerId, priceMinor, reply,
      ]
    )
  ).rows[0];
  return row.id;
}

/**
 * A job the business took itself, by phone or in person: confirmed at once,
 * with the price agreed if there is one. A clash is the business's call; the
 * page shows it.
 */
async function createConfirmed({ subscriberId, job, contact, priceMinor }) {
  const reference = market.makeReference();
  return tx(async (client) => {
    const name = await packageName(client, subscriberId, job.packageId);
    const customerId = await customers.attach(client, { subscriberId, ...contact });
    return insert(client, {
      subscriberId, reference, job, contact, packageName: name, customerId, status: 'confirmed', source: 'desk', priceMinor,
    });
  });
}

/** The details changed after a call: the day, the place, who to reach. */
async function update(subscriberId, id, { job, contact }) {
  await tx(async (client) => {
    const row = (
      await client.query('SELECT status FROM hire_requests WHERE id = $1 AND subscriber_id = $2 FOR UPDATE', [id, subscriberId])
    ).rows[0];
    if (!row) throw fail(404, 'No such request.');
    if (row.status === 'declined' || row.status === 'cancelled') throw fail(409, 'This request is closed.');
    const name = await packageName(client, subscriberId, job.packageId);
    await client.query(
      `UPDATE hire_requests SET first_day = $3, last_day = $4, starts_at = $5, ends_at = $6, occasion = $7, place = $8,
              audience = $9, package_id = $10, package_name = $11, message = $12, name = $13, organisation = $14,
              email = $15, phone = $16, updated_at = now()
        WHERE id = $1 AND subscriber_id = $2`,
      [
        id, subscriberId, job.firstDay, job.lastDay, job.startsAt, job.endsAt, job.occasion, job.place, job.audience,
        job.packageId, name, job.message, contact.name, contact.organisation, contact.email, contact.phone,
      ]
    );
  });
}

/**
 * The business's answer: accept (with the price, if one was agreed), send a
 * price for the customer to accept, decline, or cancel a confirmed job.
 * Accepting a confirmed job again saves a changed price or note.
 *
 * @returns {Promise<{from: string, to: string}>} the status before and after,
 *   so the caller knows whether to tell the customer.
 */
async function reply(subscriberId, id, { action, priceMinor = null, note = '' }) {
  if (!ACTIONS.includes(action)) throw fail(400, 'Accept, send a price, decline or cancel.');
  const words = String(note ?? '').trim();
  if (words.length > 2000) throw fail(400, 'Keep the note under 2,000 characters.');
  return tx(async (client) => {
    const row = (
      await client.query(
        `SELECT status, price_minor FROM hire_requests WHERE id = $1 AND subscriber_id = $2 FOR UPDATE`,
        [id, subscriberId]
      )
    ).rows[0];
    if (!row) throw fail(404, 'No such request.');
    const from = row.status;
    const open = from === 'requested' || from === 'quoted';
    let to;
    if (action === 'accept') {
      if (!open && from !== 'confirmed') throw fail(409, 'This request is closed.');
      to = 'confirmed';
    } else if (action === 'quote') {
      if (!open) throw fail(409, from === 'confirmed' ? 'This job is booked already.' : 'This request is closed.');
      if (priceMinor === null) throw fail(400, 'Add the price to send.');
      to = 'quoted';
    } else if (action === 'decline') {
      if (!open) throw fail(409, from === 'confirmed' ? 'This job is booked: cancel it instead.' : 'This request is closed.');
      to = 'declined';
    } else {
      if (from === 'declined' || from === 'cancelled') throw fail(409, 'This request is closed already.');
      to = 'cancelled';
    }
    await client.query(
      `UPDATE hire_requests
          SET status = $3,
              price_minor = CASE WHEN $4::bigint IS NULL THEN price_minor ELSE $4 END,
              reply = $5,
              replied_at = now(),
              confirmed_at = CASE WHEN $3 = 'confirmed' THEN coalesce(confirmed_at, now()) ELSE confirmed_at END,
              cancelled_by = CASE WHEN $3 = 'cancelled' THEN 'business' ELSE cancelled_by END,
              updated_at = now()
        WHERE id = $1 AND subscriber_id = $2`,
      [id, subscriberId, to, priceMinor, words]
    );
    return { from, to };
  });
}

/**
 * The customer's answer, from their request's page: accept the price sent
 * (the price they saw comes with it, so a price changed meanwhile is refused
 * with the new one), or cancel.
 */
async function answer(reference, { action, expectPriceMinor = null }) {
  if (action !== 'accept' && action !== 'cancel') throw fail(400, 'Accept the price or cancel.');
  return tx(async (client) => {
    const row = (
      await client.query(
        `SELECT r.*, to_char(r.first_day, 'YYYY-MM-DD') AS first_day_s, to_char(r.last_day, 'YYYY-MM-DD') AS last_day_s,
                s.timezone
           FROM hire_requests r JOIN subscribers s ON s.id = r.subscriber_id
          WHERE r.reference = $1 FOR UPDATE OF r`,
        [reference]
      )
    ).rows[0];
    if (!row) throw fail(404, 'No such request.');
    const today = nights.todayAt(row.timezone || 'Asia/Bangkok');
    if (row.last_day_s < today) throw fail(409, 'This day is past.');
    if (action === 'accept') {
      if (row.status !== 'quoted') throw fail(409, row.status === 'confirmed' ? 'This is booked already.' : 'There is no price to accept.');
      if (expectPriceMinor !== null && Number(expectPriceMinor) !== Number(row.price_minor)) {
        throw Object.assign(fail(409, 'The price changed. Check the new one.'), { priceMinor: Number(row.price_minor) });
      }
      await client.query('SELECT id FROM subscribers WHERE id = $1 FOR UPDATE', [row.subscriber_id]);
      const held = await clashesWith(client, row.subscriber_id, {
        firstDay: row.first_day_s,
        lastDay: row.last_day_s,
        exceptId: row.id,
      });
      if (held.length) throw fail(409, 'Someone else booked that day in the meantime. Contact the business to find another.');
    } else if (row.status === 'declined' || row.status === 'cancelled') {
      throw fail(409, 'This request is closed already.');
    }
    const to = action === 'accept' ? 'confirmed' : 'cancelled';
    await client.query(
      `UPDATE hire_requests
          SET status = $2,
              confirmed_at = CASE WHEN $2 = 'confirmed' THEN now() ELSE confirmed_at END,
              cancelled_by = CASE WHEN $2 = 'cancelled' THEN 'customer' ELSE cancelled_by END,
              updated_at = now()
        WHERE id = $1`,
      [row.id, to]
    );
    return { from: row.status, to, id: row.id, subscriberId: row.subscriber_id };
  });
}

/* ---------------------------------------------------------------- settings */

async function settings(subscriberId) {
  const row = await one('SELECT hire_enabled, hire_intro, currency FROM subscribers WHERE id = $1', [subscriberId]);
  return {
    enabled: row?.hire_enabled === true,
    intro: row?.hire_intro || '',
    currency: row?.currency || 'THB',
    packages: await packagesOf(subscriberId),
  };
}

/** Save the settings; a package taken away leaves its name on past requests. */
async function saveSettings(subscriberId, { enabled, intro, packages }) {
  await tx(async (client) => {
    await client.query('UPDATE subscribers SET hire_enabled = $2, hire_intro = $3, updated_at = now() WHERE id = $1', [
      subscriberId,
      enabled,
      intro,
    ]);
    const kept = packages.filter((p) => p.id).map((p) => p.id);
    await client.query('DELETE FROM hire_packages WHERE subscriber_id = $1 AND NOT (id = ANY($2::int[]))', [
      subscriberId,
      kept,
    ]);
    let sort = 0;
    for (const p of packages) {
      sort += 1;
      if (p.id) {
        const done = await client.query(
          `UPDATE hire_packages SET name = $3, description = $4, from_minor = $5, sort = $6
            WHERE id = $1 AND subscriber_id = $2`,
          [p.id, subscriberId, p.name, p.description, p.fromMinor, sort]
        );
        if (done.rowCount) continue;
      }
      await client.query(
        `INSERT INTO hire_packages (subscriber_id, name, description, from_minor, sort) VALUES ($1, $2, $3, $4, $5)`,
        [subscriberId, p.name, p.description, p.fromMinor, sort]
      );
    }
  });
}

/* ------------------------------------------------------------------ public */

/** A business that takes hire requests, by its slug. */
async function hireable(slug) {
  return one(`SELECT * FROM subscribers WHERE slug = $1 AND hire_enabled AND status = 'active'`, [
    String(slug ?? '').toLowerCase(),
  ]);
}

/**
 * The hire page: who the business is, what it offers, and the days already
 * booked, so the form can say so before anyone types. Nothing about who
 * booked them.
 */
async function publicPage(subscriber) {
  const today = nights.todayAt(subscriber.timezone || 'Asia/Bangkok');
  const busy = await all(
    `SELECT to_char(first_day, 'YYYY-MM-DD') AS first_day, to_char(last_day, 'YYYY-MM-DD') AS last_day
       FROM hire_requests
      WHERE subscriber_id = $1 AND status = 'confirmed' AND last_day >= $2::date
      ORDER BY first_day LIMIT 500`,
    [subscriber.id, today]
  );
  const profile = market.parseProfile(subscriber.market_profile);
  return {
    business: {
      slug: subscriber.slug,
      name: subscriber.name,
      place: subscriber.place || '',
      listed: subscriber.market_listed === true,
    },
    today,
    currency: subscriber.currency || 'THB',
    intro: subscriber.hire_intro || '',
    about: profile.description || '',
    packages: (await packagesOf(subscriber.id)).map(({ id, name, description, fromMinor }) => ({
      id,
      name,
      description,
      fromMinor,
    })),
    busy: busy.map((b) => ({ firstDay: b.first_day, lastDay: b.last_day })),
  };
}

/** A request again, by reference, for the customer. The key is checked by the caller. */
async function view(reference) {
  const row = await one(
    `SELECT r.*, to_char(r.first_day, 'YYYY-MM-DD') AS first_day_s, to_char(r.last_day, 'YYYY-MM-DD') AS last_day_s,
            s.slug, s.name AS business_name, s.currency, s.market_profile, s.timezone
       FROM hire_requests r JOIN subscribers s ON s.id = r.subscriber_id
      WHERE r.reference = $1`,
    [reference]
  );
  if (!row) return null;
  const today = nights.todayAt(row.timezone || 'Asia/Bangkok');
  const r = shape(row, today);
  const profile = market.parseProfile(row.market_profile);
  return {
    reference: r.reference,
    status: r.status,
    state: r.state,
    firstDay: r.firstDay,
    lastDay: r.lastDay,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    occasion: r.occasion,
    place: r.place,
    audience: r.audience,
    packageName: r.packageName,
    message: r.message,
    name: r.name,
    priceMinor: r.priceMinor,
    reply: r.reply,
    cancelledBy: r.cancelledBy,
    currency: row.currency || 'THB',
    business: { slug: row.slug, name: row.business_name, contact: profile.contact },
  };
}

/** "2026-12-23, 18:00–23:00" or "2026-12-23 to 2026-12-25", for emails. */
function whenText(r) {
  const days = r.lastDay && r.lastDay !== r.firstDay ? `${r.firstDay} to ${r.lastDay}` : r.firstDay;
  const times = r.startsAt ? `, ${r.startsAt}${r.endsAt ? `–${r.endsAt}` : ''}` : '';
  return `${days}${times}`;
}

function priceText(currency, minor) {
  return `${currency} ${tariff.formatAmount(minor)}`;
}

/**
 * The job as rows for an email: what, when, where, how many, the price, and
 * (for the business) who to reach.
 */
function emailRows(r, currency, { contact = false } = {}) {
  return [
    ['Reference', r.reference],
    ['What', r.packageName ? `${r.occasion} · ${r.packageName}` : r.occasion],
    ['When', whenText(r)],
    ['Where', r.place],
    ...(r.audience ? [['People', String(r.audience)]] : []),
    ...(r.priceMinor !== null && r.priceMinor !== undefined ? [['Price', priceText(currency, r.priceMinor)]] : []),
    ...(contact ? [['Contact', [r.name, r.organisation, r.email, r.phone].filter(Boolean).join(' · ')]] : []),
  ];
}

/** The customer's message for the status a reply moved the request to, if any. */
function replyKind({ from, to }) {
  if (to === 'quoted') return 'quoted';
  if (to === 'confirmed' && from !== 'confirmed') return 'confirmed';
  if (to === 'declined') return 'declined';
  if (to === 'cancelled') return 'cancelled';
  return null;
}

module.exports = {
  priceText,
  emailRows,
  replyKind,
  STATUSES,
  ACTIONS,
  checkJob,
  checkContact,
  checkSettings,
  priceFrom,
  list,
  get,
  request,
  createConfirmed,
  update,
  reply,
  answer,
  settings,
  saveSettings,
  hireable,
  publicPage,
  view,
  whenText,
};
