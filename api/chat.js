const hotels = require('../config/hotels');

function findRoom(text) {
  const t = text.toLowerCase();
  if (t.includes('family') || t.includes('suite')) return hotels.rooms.find(r => r.name.toLowerCase().includes('family')) || hotels.rooms[2];
  if (t.includes('deluxe') || t.includes('signature')) return hotels.rooms.find(r => r.name.toLowerCase().includes('deluxe')) || hotels.rooms[1];
  if (t.includes('standard')) return hotels.rooms.find(r => r.name.toLowerCase().includes('standard')) || hotels.rooms[0];
  return null;
}
function findDates(text) {
  // matches 10 Jan, 10/01, 10-01-2026, Jan 10, 10 January
  const m = text.match(/(\d{1,2})\s*[\/\-\s]\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|[a-z]+)?\s*[\/\-\s]?\s*(\d{1,2})?\s*[\/\-\s]?\s*(20\d{2})?/i);
  return m ? m[0].trim() : null;
}
function findGuests(text) {
  const m = text.toLowerCase().match(/(\d+)\s*(guest|person|people|adult|pax)/);
  if (m) return m[1];
  // "2 guests" or just "2" when asked guests - handled by state
  return null;
}
function findPhone(text) {
  const m = text.match(/(\+?263|0)\s?\d{2,3}[\s-]?\d{3}[\s-]?\d{4}/);
  return m ? m[0] : null;
}
function findNights(text) {
  const m = text.toLowerCase().match(/(\d+)\s*night/);
  return m ? parseInt(m[1]) : null;
}
function nightsBetween(checkIn, checkOut) {
  const d1 = new Date(checkIn); const d2 = new Date(checkOut);
  if (isNaN(d1) || isNaN(d2)) return null;
  const n = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
  return n > 0 ? n : null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { message, history } = req.body || {};
  const msg = (message || '').trim();
  const low = msg.toLowerCase();
  if (!msg) return res.status(200).json({ reply: 'Welcome to York Lodge! What dates are you looking at?' });

  // Build state from full history + current message
  const allText = [...(history || []).map(h => h.text), msg].join(' | ');
  const state = {};
  // Room
  const room = findRoom(allText);
  if (room) state.room = room;
  // Guests
  const g = findGuests(allText);
  if (g) state.guests = g;
  // Phone
  const ph = findPhone(allText);
  if (ph) state.phone = ph;
  // Nights
  const n = findNights(allText);
  if (n) state.nights = n;
  // Name: if message looks like a name after bot asked name, and no digits
  const lastBot = [...(history || [])].reverse().find(h => h.role === 'bot');
  if (lastBot && /name/i.test(lastBot.text) && !/\d/.test(msg) && msg.split(' ').length >= 2 && msg.length > 3 && msg.length < 40) {
    state.name = msg;
  }
  // Also detect "my name is X"
  const nameMatch = msg.match(/my name is ([a-z ]+)/i);
  if (nameMatch) state.name = nameMatch[1].trim();

  // CONFIRM handling
  if (low.includes('confirm') || low === 'yes' || low.includes('yes confirm')) {
    // Need state from history - if missing, ask for missing
    if (state.room && state.guests && state.name && state.phone && state.nights) {
      const total = state.room.price * state.nights;
      const summary = `BOOKING SUMMARY:\nName: ${state.name}\nPhone: ${state.phone}\nRoom: ${state.room.name} - $${state.room.price}/night\nNights: ${state.nights}\nGuests: ${state.guests}\nTotal: $${total} (including breakfast)\nCheck-in: 2:00 PM | Check-out: 10:00 AM`;
      return res.status(200).json({ reply: summary + '\n\nYour booking is ready! Tap below to send it to Reception on WhatsApp or Email.', bookingConfirmed: true });
    }
  }

  // FAQ - answer with REAL values, then push to booking
  if (low.includes('price') || low.includes('cost') || low.includes('how much') || low.includes('rate')) {
    return res.status(200).json({ reply: `Our rooms:\n• Standard Double - $140/night\n• Deluxe / Signature - $180/night\n• Family Suite - $250/night\nAll including breakfast. Check-in 2:00 PM, Check-out 10:00 AM.\n\nWould you like to book? Tell me your check-in date.` });
  }
  if (low.includes('pool') || low.includes('breakfast') || low.includes('wifi') || low.includes('amenit')) {
    return res.status(200).json({ reply: `Yes! We have a pool, garden, free WiFi, and breakfast included in all rooms. Restaurant and bar on site.\n\nWant to book? What dates are you looking at?` });
  }
  if (low.includes('check-in') || low.includes('check in') || low.includes('check-out') || low.includes('check out')) {
    return res.status(200).json({ reply: `Check-in is 2:00 PM, Check-out is 10:00 AM.\n\nWant to book? What are your check-in and check-out dates?` });
  }
  if (low.includes('book') || low.includes('want a room') || low.includes('reserve')) {
    return res.status(200).json({ reply: `Perfect, let's book you in! 🌿\n\nWhat are your check-in and check-out dates? Example: 10 Jan to 12 Jan` });
  }

  // BOOKING FLOW - ask ONLY next missing thing, in order
  // 1. Dates / Nights - we use nights for calculation. If guest gave dates like "10 Jan to 12 Jan", try parse 2 dates
  const dateMatches = [...msg.matchAll(/(\d{1,2}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)/gi)].map(m => m[0]);
  if (dateMatches.length >= 2) {
    const nn = nightsBetween(dateMatches[0] + ' 2026', dateMatches[1] + ' 2026');
    if (nn) state.nights = nn;
    state.checkIn = dateMatches[0]; state.checkOut = dateMatches[1];
  }
  if (!state.nights && !dateMatches.length) {
    // If we are in booking flow, ask dates
    if (low.includes('jan') || low.includes('feb') || low.includes('mar') || low.includes('apr') || low.includes('may') || low.includes('jun') || low.includes('jul') || low.includes('aug') || low.includes('sep') || low.includes('oct') || low.includes('nov') || low.includes('dec') || /\d/.test(msg)) {
      // Guest tried to give date but we couldn't parse - ask clearly
      return res.status(200).json({ reply: `Got it. How many nights will you stay? Example: 2 nights` });
    }
    return res.status(200).json({ reply: `Great! What are your check-in and check-out dates? Example: 10 Jan to 12 Jan` });
  }
  if (!state.room) return res.status(200).json({ reply: `For ${state.nights || ''} night(s), which room?\n• Standard Double - $140/night\n• Deluxe / Signature - $180/night\n• Family Suite - $250/night\n\nReply: Standard, Deluxe, or Family` });
  if (!state.guests) return res.status(200).json({ reply: `Nice choice - ${state.room.name} at $${state.room.price}/night.\n\nHow many guests? Example: 2 guests` });
  if (!state.name) return res.status(200).json({ reply: `Perfect - ${state.room.name}, ${state.nights} night(s), ${state.guests} guest(s).\n\nWhat is your full name?` });
  if (!state.phone) return res.status(200).json({ reply: `Thanks ${state.name}!\n\nWhat is your phone / WhatsApp number so reception can confirm?` });

  // ALL collected - show summary + ask CONFIRM
  const total = state.room.price * state.nights;
  const summary = `BOOKING SUMMARY:\nName: ${state.name}\nPhone: ${state.phone}\nRoom: ${state.room.name} - $${state.room.price}/night\nNights: ${state.nights}\nGuests: ${state.guests}\nTotal: $${total} (including breakfast)\nCheck-in: 2:00 PM | Check-out: 10:00 AM`;
  return res.status(200).json({ reply: summary + '\n\nReply CONFIRM to finish your booking.' });
};
