// YORK LODGE - Deterministic Receptionist Engine
// No AI. No DB. Pure JS logic. Vercel Serverless Compatible.
// Booking enquiry engine - NOT a reservation system. Reception must verify availability.

let HOTEL = null;
try { HOTEL = require('../config/hotels'); } catch (e) { HOTEL = null; }

// ---- Approved config (fallback if config/hotels.js missing) ----
const DEFAULT_HOTEL = {
  hotelName: 'York Lodge',
  description: 'York Lodge, Harare - Old World Charm',
  address: 'Harare, Zimbabwe',
  phone: '+263 719 411541',
  email: 'admin@yorklodge.co.zw',
  checkIn: '2:00 PM',
  checkOut: '10:00 AM',
  rooms: [
    { name: 'Standard Double', price: 140, desc: 'Comfortable double room' },
    { name: 'Deluxe / Signature Double', price: 180, desc: 'Deluxe double room' },
    { name: 'Family Suite', price: 250, desc: 'Family suite' }
  ],
  amenities: ['Pool', 'Garden', 'Free WiFi', 'Breakfast included', 'Restaurant', 'Bar', 'Parking'],
  policies: 'Breakfast included. Check-in 2:00 PM, Check-out 10:00 AM.'
};
const H = HOTEL && HOTEL.rooms ? HOTEL : DEFAULT_HOTEL;
const ROOMS = H.rooms;
const CONTACT_LINE = `WhatsApp ${H.phone} or email ${H.email}`;

// ---------- Utils ----------
function safeText(s) {
  if (typeof s !== 'string') return '';
  return s.slice(0, 1000).trim();
}
function cleanHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(-20).filter(h => h && (h.role === 'user' || h.role === 'bot') && typeof h.text === 'string')
    .map(h => ({ role: h.role, text: h.text.slice(0, 1000) }));
}
function formatDate(d) {
  if (!(d instanceof Date) || isNaN(d)) return '';
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}
function formatShort(d) {
  if (!(d instanceof Date) || isNaN(d)) return '';
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

// ---------- Date Engine ----------
const MONTH_MAP = { jan:0, january:0, feb:1, february:1, mar:2, march:2, apr:3, april:3, may:4, jun:5, june:5, jul:6, july:6, aug:7, august:7, sep:8, sept:8, september:8, oct:9, october:9, nov:10, november:10, dec:11, december:11 };
const WEEKDAY_MAP = { sunday:0, monday:1, tuesday:2, wednesday:3, thursday:4, friday:5, saturday:6 };

function harareToday() {
  // Africa/Harare = UTC+2, no DST
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utc + 2 * 3600000);
}
function validateDate(y, m, d) {
  if (m < 0 || m > 11 || d < 1 || d > 31) return false;
  const dt = new Date(y, m, d);
  return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d;
}
function inferYear(month, day, ref) {
  // Most reasonable upcoming date: if month/day already passed this year by >30 days, use next year
  let y = ref.getFullYear();
  let cand = new Date(y, month, day);
  const diffDays = Math.round((cand - ref) / 86400000);
  if (diffDays < -30) y += 1;
  return y;
}
function calculateNights(checkIn, checkOut) {
  if (!checkIn || !checkOut) return null;
  const n = Math.round((checkOut - checkIn) / 86400000);
  if (n <= 0 || n > 90) return null;
  return n;
}

// parseDate(text, ref, preferYear) -> Date|null - single date
function parseDate(text, ref, preferYear) {
  if (!text) return null;
  const t = text.toLowerCase().trim();
  const today = ref || harareToday();

  // Relative
  if (/\btomorrow\b/.test(t)) { const d = new Date(today); d.setDate(d.getDate()+1); d.setHours(0,0,0,0); return d; }
  if (/\btoday\b/.test(t)) { const d = new Date(today); d.setHours(0,0,0,0); return d; }
  if (/\bnext week\b/.test(t)) { const d = new Date(today); d.setDate(d.getDate()+7); d.setHours(0,0,0,0); return d; }
  const relWeek = t.match(/\b(this|next)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (relWeek) {
    const target = WEEKDAY_MAP[relWeek[2]];
    const d = new Date(today); d.setHours(0,0,0,0);
    let add = (target - d.getDay() + 7) % 7;
    if (relWeek[1] === 'next') add += 7;
    if (relWeek[1] === 'this' && add === 0) add = 7;
    d.setDate(d.getDate() + add);
    return d;
  }

  // ISO: 2026-06-01
  let m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const y=+m[1], mo=+m[2]-1, d=+m[3];
    if (!validateDate(y,mo,d)) return null;
    return new Date(y,mo,d);
  }
  // Numeric DD/MM/YYYY or DD/MM or DD-MM
  m = t.match(/(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{4}|\d{2}))?/);
  if (m) {
    const d=+m[1], mo=+m[2]-1;
    let y = m[3] ? parseInt(m[3]) : null;
    if (y && y < 100) y += 2000;
    if (!y) y = preferYear || inferYear(mo, d, today);
    if (!validateDate(y,mo,d)) return null;
    return new Date(y,mo,d);
  }
  // Month-name: 1 June, 1st June, June 1, June 1st, 1 June 2026
  m = t.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s*,?\s*(\d{4}))?/);
  if (m) {
    const d=+m[1], mo=MONTH_MAP[m[2]];
    let y = m[3] ? parseInt(m[3]) : (preferYear || inferYear(mo, d, today));
    if (!validateDate(y,mo,d)) return null;
    return new Date(y,mo,d);
  }
  m = t.match(/(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/);
  if (m) {
    const mo=MONTH_MAP[m[1]], d=+m[2];
    let y = m[3] ? parseInt(m[3]) : (preferYear || inferYear(mo, d, today));
    if (!validateDate(y,mo,d)) return null;
    return new Date(y,mo,d);
  }
  return null;
}

// parseDateRange(text, ref) -> {checkIn, checkOut, nights, single} | {invalid, reason}
function parseDateRange(text, ref) {
  const today = ref || harareToday();
  const t = (text||'').toLowerCase();
  // Split on range separators: "to", "-", "–", "until"
  // First try to find 2 date-like chunks
  const parts = t.split(/\s+(?:to|until)\s+|\s+-\s+|\s+–\s+/);
  if (parts.length >= 2) {
    const d1 = parseDate(parts[0], today);
    if (d1) {
      // Second date: if year omitted and month < first month, crossover to next year
      let d2 = parseDate(parts[1], today, d1.getFullYear());
      if (d2) {
        // If d2 month < d1 month and no explicit year in parts[1], push to next year
        if (!/\d{4}/.test(parts[1]) && d2.getMonth() < d1.getMonth()) {
          d2 = new Date(d1.getFullYear()+1, d2.getMonth(), d2.getDate());
        }
        // If d2 <= d1 and no year given, try next year for d2
        if (d2 <= d1 && !/\d{4}/.test(parts[1])) {
          const alt = new Date(d1.getFullYear()+1, d2.getMonth(), d2.getDate());
          if (alt > d1) d2 = alt;
        }
        if (d2 <= d1) return { invalid: true, reason: 'checkout_before_checkin' };
        const nights = calculateNights(d1, d2);
        if (!nights) return { invalid: true, reason: 'invalid_nights' };
        return { checkIn: d1, checkOut: d2, nights };
      }
    }
  }
  // Single date
  const single = parseDate(t, today);
  if (single) return { single, checkIn: single };
  // Invalid calendar date like 30 Feb - detect pattern but invalid
  if (/30\s*(feb|february)/.test(t) || /31\s*(feb|apr|jun|sep|nov)/.test(t) || /32\s/.test(t)) {
    return { invalid: true, reason: 'invalid_calendar' };
  }
  return { none: true };
}

// ---------- Room / Guests / Name / Phone ----------
function detectRoomType(text) {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/\bfamily\b|\bsuite\b/.test(t)) return ROOMS.find(r=>/family/i.test(r.name)) || null;
  if (/\bdeluxe\b|\bsignature\b/.test(t)) return ROOMS.find(r=>/deluxe|signature/i.test(r.name)) || null;
  if (/\bstandard\b/.test(t)) return ROOMS.find(r=>/standard/i.test(r.name)) || null;
  return null;
}
function extractGuestCount(text, lastBotAsked) {
  if (!text) return null;
  const t = text.toLowerCase();
  const m = t.match(/(\d+)\s*(guest|person|people|adult|pax|visitor)/);
  if (m) { const n=+m[1]; if (n>=1 && n<=20) return n; }
  if (/how many guests/i.test(lastBotAsked||'') && /^\d+$/.test(t.trim())) {
    const n=+t.trim(); if (n>=1 && n<=20) return n;
  }
  // "for 5" in booking context
  const m2 = t.match(/\bfor\s+(\d+)\b/);
  if (m2 && /guest|person|people/.test(t)) { const n=+m2[1]; if (n>=1 && n<=20) return n; }
  return null;
}
function extractPhoneNumber(text) {
  if (!text) return null;
  const m = text.match(/(\+?263[\s-]?\d{2,3}[\s-]?\d{3}[\s-]?\d{4}|0\d{2,3}[\s-]?\d{3}[\s-]?\d{4})/);
  if (m) return m[1].replace(/\s+/g,' ').trim();
  return null;
}
function extractCustomerName(text, lastBotAsked) {
  if (!text) return null;
  const t = text.trim();
  const nm = t.match(/my name is\s+([a-z][a-z ]{2,40})/i);
  if (nm) return nm[1].trim().replace(/\b\w/g,c=>c.toUpperCase());
  if (/what is your (full )?name/i.test(lastBotAsked||'')) {
    if (/^[a-z][a-z ]{2,40}$/i.test(t) && t.split(/\s+/).length >= 2 && !/\d/.test(t) && !/price|book|room|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|guest|phone|confirm|yes|no/i.test(t)) {
      return t.replace(/\b\w/g,c=>c.toUpperCase());
    }
  }
  return null;
}

// ---------- Pricing / Summary ----------
function calculateBookingTotal(room, nights) {
  if (!room || !nights || nights <= 0) return null;
  return room.price * nights;
}
function buildBookingSummary(s) {
  const total = calculateBookingTotal(s.room, s.nights);
  return `YORK LODGE\nBOOKING ENQUIRY SUMMARY\n\nName: ${s.name}\nPhone: ${s.phone}\nRoom: ${s.room.name}\nCheck-in: ${formatDate(s.checkIn)} (${H.checkIn})\nCheck-out: ${formatDate(s.checkOut)} (${H.checkOut})\nNights: ${s.nights}\nGuests: ${s.guests}\nRate: $${s.room.price} per night\nTOTAL: $${total}\nBreakfast: Included`;
}

// ---------- FAQ ----------
function generateFAQResponse(msg) {
  const low = msg.toLowerCase();
  if (/standard.*(price|cost|how much|rate)|how much.*standard/.test(low)) return `Standard Double is $140 per night, breakfast included. Would you like to book?`;
  if (/deluxe|signature.*(price|cost|how much|rate)|how much.*deluxe/.test(low)) return `Deluxe / Signature Double is $180 per night, breakfast included. Would you like to book?`;
  if (/family.*(price|cost|how much|rate)|how much.*family/.test(low)) return `Family Suite is $250 per night, breakfast included. Would you like to book?`;
  if (/price|cost|how much|rate|rates/.test(low)) return `Our rooms: Standard Double $140/night, Deluxe / Signature $180/night, Family Suite $250/night. All include breakfast. Would you like to book?`;
  if (/check-in|check in/.test(low)) return `Check-in is ${H.checkIn}.`;
  if (/check-out|check out/.test(low)) return `Check-out is ${H.checkOut}.`;
  if (/breakfast/.test(low)) return `Yes, breakfast is included in all room rates.`;
  if (/pool|swimming/.test(low)) return `Yes, we have a swimming pool and garden.`;
  if (/wifi|internet/.test(low)) return `Yes, we have free WiFi.`;
  if (/parking/.test(low)) return `Yes, we offer parking on site.`;
  if (/where|location|address/.test(low)) return `We are York Lodge in Harare. ${H.address}. Contact us on ${CONTACT_LINE}.`;
  if (/contact|phone|email|whatsapp|speak to|human|someone/.test(low)) return `You can reach reception on ${CONTACT_LINE}.`;
  return null;
}
function detectConversationIntent(msg, state) {
  const low = msg.toLowerCase().trim();
  if (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/.test(low)) return 'greeting';
  if (/cancel|stop/.test(low)) return 'cancel';
  if (/(speak|talk) to|human|reception|call me/.test(low) && !/book/.test(low)) return 'contact';
  if (/book|reserve|want a room|need a room/.test(low)) return 'booking';
  if (/price|cost|how much|check-in|check-out|pool|breakfast|wifi|parking|where|location/.test(low)) return 'faq';
  if (state && state.summaryShown) return 'confirmation_check';
  return 'general';
}

// ---------- State Reconstruction - ONLY from USER messages ----------
function reconstructBookingState(userMsgs, botMsgs) {
  const state = { checkIn:null, checkOut:null, nights:null, room:null, guests:null, name:null, phone:null, summaryShown:false, confirmed:false };
  const lastBot = botMsgs.length ? botMsgs[botMsgs.length-1].text : '';
  // Summary shown? Only via bot marker - check last bot messages for summary header
  state.summaryShown = botMsgs.some(b=>/BOOKING ENQUIRY SUMMARY|BOOKING SUMMARY/i.test(b.text||''));

  for (let i=0; i<userMsgs.length; i++) {
    const um = userMsgs[i];
    // Correction handling: if user says "change X" we still re-parse, but need to allow overwrite for dates/guests
    // Dates - parse range or single
    const dr = parseDateRange(um, harareToday());
    if (dr && dr.checkIn && dr.checkOut) {
      state.checkIn = dr.checkIn; state.checkOut = dr.checkOut; state.nights = dr.nights;
    } else if (dr && dr.single) {
      // Single date: if we already have checkIn and no checkOut, treat as checkOut, else as checkIn
      if (state.checkIn && !state.checkOut) {
        // If single > checkIn, it's checkOut
        if (dr.single > state.checkIn) { state.checkOut = dr.single; state.nights = calculateNights(state.checkIn, state.checkOut); }
        else { state.checkIn = dr.single; }
      } else if (!state.checkIn) {
        state.checkIn = dr.single;
      }
    }
    // Nights explicit: "2 nights" - only if no dates yet or as fallback
    const nm = um.toLowerCase().match(/(\d+)\s*night/);
    if (nm && !state.nights) state.nights = parseInt(nm[1]);

    const room = detectRoomType(um);
    if (room) state.room = room;

    const guests = extractGuestCount(um, lastBot);
    if (guests) state.guests = guests;

    const phone = extractPhoneNumber(um);
    if (phone) state.phone = phone;

    const name = extractCustomerName(um, lastBot);
    if (name) state.name = name;
    // Also: if last bot asked name in previous turn, current logic uses lastBot for all - acceptable for this stateless design
  }
  // Re-derive nights if both dates present
  if (state.checkIn && state.checkOut) {
    const n = calculateNights(state.checkIn, state.checkOut);
    if (n) state.nights = n;
  }
  return state;
}
function getNextMissingField(state) {
  if (!state.checkIn || !state.checkOut || !state.nights) return 'dates';
  if (!state.room) return 'room';
  if (!state.guests) return 'guests';
  if (!state.name) return 'name';
  if (!state.phone) return 'phone';
  return null;
}
function handleBookingConfirmation(msg, state) {
  const low = msg.toLowerCase().trim();
  const yesRe = /^(yes|yeah|yep|confirm|yes confirm|correct|that'?s right|yes please)\.?$/;
  const noRe = /^(no|not correct|change|wrong)\b/;
  if (yesRe.test(low)) return 'yes';
  if (noRe.test(low)) return 'no';
  if (/\bconfirm\b/.test(low) && state.summaryShown) return 'yes';
  return null;
}

// ---------- Main Handler ----------
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(200).json({ reply: 'Please send a POST request.', bookingConfirmed: false });

  try {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    if (!body || typeof body !== 'object') body = {};
    const message = safeText(body.message || '');
    const history = cleanHistory(body.history || []);
    const userMsgs = history.filter(h=>h.role==='user').map(h=>h.text);
    const botMsgs = history.filter(h=>h.role==='bot');
    if (message) userMsgs.push(message);

    if (!message) return res.status(200).json({ reply: 'Welcome to York Lodge! How can I help you today? Ask about prices or say "I want to book".', bookingConfirmed: false });

    const state = reconstructBookingState(userMsgs, botMsgs);
    const lastBotText = botMsgs.length ? botMsgs[botMsgs.length-1].text : '';
    const intent = detectConversationIntent(message, state);
    const low = message.toLowerCase().trim();

    // 1. Confirmation handling - ONLY if summary was shown
    if (state.summaryShown) {
      const conf = handleBookingConfirmation(message, state);
      if (conf === 'yes') {
        // Verify all fields still present
        if (state.checkIn && state.checkOut && state.room && state.guests && state.name && state.phone) {
          return res.status(200).json({ reply: `Thank you! Your booking enquiry has been confirmed. York Lodge reception will need to verify room availability and finalise your reservation. Please contact us on ${CONTACT_LINE}.`, bookingConfirmed: true });
        }
      }
      if (conf === 'no') {
        return res.status(200).json({ reply: `No problem. Which detail would you like to correct? Dates, room, guests, name, or phone? I will keep the rest the same.`, bookingConfirmed: false });
      }
      // If user sent a correction after summary, fall through to re-collect and re-show summary
      if (/change|actually|correct|not |wrong|instead/.test(low) || getNextMissingField(state)) {
        // fall through
      } else if (state.checkIn && state.checkOut && state.room && state.guests && state.name && state.phone) {
        // User typed something else after summary that is not a correction - re-show summary
        return res.status(200).json({ reply: buildBookingSummary(state) + `\n\nPlease confirm that these details are correct so I can forward your booking enquiry to reception.`, bookingConfirmed: false });
      }
    } else {
      // YES before summary must NOT confirm
      if (/^(yes|confirm)$/.test(low)) {
        // treat as general, continue flow
      }
    }

    // 2. Greeting
    if (intent === 'greeting' && userMsgs.length <= 2 && !/book/.test(low)) {
      return res.status(200).json({ reply: `Hello and welcome to York Lodge, Harare! 🌿 How can I help? Ask about room prices, or say "I want to book" to start a booking.`, bookingConfirmed: false });
    }
    // 3. Contact request
    if (intent === 'contact') {
      return res.status(200).json({ reply: `Of course. You can reach York Lodge reception on ${CONTACT_LINE}. Would you like to continue booking here as well?`, bookingConfirmed: false });
    }

    // 4. Date validation errors - if user tried to give dates but invalid
    const drNow = parseDateRange(message, harareToday());
    if (drNow && drNow.invalid) {
      if (drNow.reason === 'invalid_calendar') return res.status(200).json({ reply: `That date doesn't exist on the calendar - for example there is no 30 February. Could you give me a valid check-in and check-out date? Example: 1 June to 5 June`, bookingConfirmed: false });
      if (drNow.reason === 'checkout_before_checkin') return res.status(200).json({ reply: `Your check-out date is before your check-in date, so I can't calculate nights. Could you confirm? Example: 1 June to 5 June (4 nights).`, bookingConfirmed: false });
      if (drNow.reason === 'invalid_nights') return res.status(200).json({ reply: `That stay looks too short or too long. Check-out must be after check-in. What are your check-in and check-out dates?`, bookingConfirmed: false });
    }

    // 5. If user gave a SINGLE date in this message and we are in date stage
    if (drNow && drNow.single && !drNow.checkOut) {
      // If we already had a checkIn from history and this is a new single date, reconstruct already handled it as checkOut
      // Here: if still missing checkOut, ask for it
      if (!state.checkOut) {
        return res.status(200).json({ reply: `Got ${formatShort(drNow.single)} as your check-in date. What is your check-out date?`, bookingConfirmed: false });
      }
    }

    // 6. If user gave two dates, confirm them
    if (drNow && drNow.checkIn && drNow.checkOut && /to|-|–|until/.test(low)) {
      // Only confirm if this is the first time we see these dates (avoid loop) - if next missing is room, move on
      // If room missing, we will ask room next, but first echo dates once
      const justGaveDates = userMsgs.length === 1 || true;
      if (justGaveDates && !state.room) {
        // Echo + ask room in same message is allowed (one step forward)
        return res.status(200).json({ reply: `So that's ${formatShort(state.checkIn)} to ${formatShort(state.checkOut)}, a total of ${state.nights} night(s). Is that correct? If yes, which room would you like?\n• Standard Double - $140/night\n• Deluxe / Signature - $180/night\n• Family Suite - $250/night`, bookingConfirmed: false });
      }
    }

    // 7. FAQ - only if not in middle of booking flow with missing fields and message is FAQ
    if (intent === 'faq') {
      const faq = generateFAQResponse(message);
      if (faq) {
        // If booking already started, keep FAQ short then return to flow
        const missing = getNextMissingField(state);
        if (missing && (state.checkIn || state.room || state.guests)) {
          return res.status(200).json({ reply: faq, bookingConfirmed: false });
        }
        return res.status(200).json({ reply: faq, bookingConfirmed: false });
      }
    }

    // 8. Booking flow - ask next missing
    if (intent === 'booking' && !state.checkIn) {
      return res.status(200).json({ reply: `Perfect, let's book you in! 🌿\n\nWhat are your check-in and check-out dates? Example: 1 June to 5 June`, bookingConfirmed: false });
    }

    const missing = getNextMissingField(state);
    if (missing === 'dates') {
      if (state.checkIn && !state.checkOut) return res.status(200).json({ reply: `Got ${formatShort(state.checkIn)} as your check-in date. What is your check-out date?`, bookingConfirmed: false });
      if (!state.checkIn) return res.status(200).json({ reply: `Great! What are your check-in and check-out dates? Example: 1 June to 5 June`, bookingConfirmed: false });
    }
    if (missing === 'room') {
      return res.status(200).json({ reply: `For ${state.nights} night(s) (${formatShort(state.checkIn)} to ${formatShort(state.checkOut)}), which room?\n• Standard Double - $140/night\n• Deluxe / Signature - $180/night\n• Family Suite - $250/night\n\nReply: Standard, Deluxe, or Family`, bookingConfirmed: false });
    }
    if (missing === 'guests') {
      return res.status(200).json({ reply: `Nice choice - ${state.room.name} at $${state.room.price}/night.\n\nHow many guests? Example: 2 guests`, bookingConfirmed: false });
    }
    if (missing === 'name') {
      return res.status(200).json({ reply: `Perfect - ${state.room.name}, ${state.nights} night(s), ${state.guests} guest(s).\n\nWhat is your full name?`, bookingConfirmed: false });
    }
    if (missing === 'phone') {
      return res.status(200).json({ reply: `Thanks ${state.name}!\n\nWhat is your phone / WhatsApp number so reception can confirm?`, bookingConfirmed: false });
    }

    // 9. All collected - show summary
    if (!missing) {
      return res.status(200).json({ reply: buildBookingSummary(state) + `\n\nPlease confirm that these details are correct so I can forward your booking enquiry to reception.`, bookingConfirmed: false });
    }

    // 10. Fallback - never loop same question
    return res.status(200).json({ reply: `Welcome to York Lodge! I can help with prices or booking. Say "I want to book" and tell me your dates, or ask "What are your prices?"`, bookingConfirmed: false });

  } catch (e) {
    console.error('York Lodge chat error:', e);
    return res.status(200).json({ reply: `Sorry, something went wrong on my side. Please contact reception on ${CONTACT_LINE} and they will help you.`, bookingConfirmed: false });
  }
};
