const hotels = require('../config/hotels');
const MONTHS = { jan:0, january:0, feb:1, february:1, mar:2, march:2, apr:3, april:3, may:4, jun:5, june:5, jul:6, july:6, aug:7, august:7, sep:8, september:8, oct:9, october:9, nov:10, november:10, dec:11, december:11 };

function parseDates(text){
  const re = /(\d{1,2})\s*(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)/gi;
  const m = [...text.matchAll(re)];
  if(m.length < 2) return null;
  const d1 = { day: parseInt(m[0][1]), mon: MONTHS[m[0][2].toLowerCase()] };
  const d2 = { day: parseInt(m[1][1]), mon: MONTHS[m[1][2].toLowerCase()] };
  let y1 = 2026, y2 = 2026;
  if(d2.mon < d1.mon) y2 = 2027; // Dec -> Jan crosses year
  const date1 = new Date(y1, d1.mon, d1.day);
  const date2 = new Date(y2, d2.mon, d2.day);
  const nights = Math.round((date2 - date1) / 86400000);
  if(nights <= 0 || nights > 60) return null;
  return { checkIn: m[0][0], checkOut: m[1][0], nights };
}
function parseRoom(text){
  const t = text.toLowerCase();
  if(t.includes('family') || t.includes('suite')) return hotels.rooms.find(r=>/family/i.test(r.name)) || hotels.rooms[2];
  if(t.includes('deluxe') || t.includes('signature')) return hotels.rooms.find(r=>/deluxe|signature/i.test(r.name)) || hotels.rooms[1];
  if(t.includes('standard')) return hotels.rooms.find(r=>/standard/i.test(r.name)) || hotels.rooms[0];
  return null;
}

module.exports = async function handler(req,res){
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  if(req.method==='OPTIONS') return res.status(200).end();
  if(req.method!=='POST') return res.status(405).json({error:'Method not allowed'});
  const { message, history } = req.body || {};
  const msg = (message||'').trim();
  const low = msg.toLowerCase();
  if(!msg) return res.status(200).json({reply:'Welcome to York Lodge! What dates are you looking at?'});

  // STATE: rebuild ONLY from USER messages, in order. NEVER read bot messages.
  const userMsgs = [...(history||[]).filter(h=>h.role==='user').map(h=>h.text), msg];
  const state = {};
  let lastBotAsked = '';
  const botMsgs = (history||[]).filter(h=>h.role==='bot');
  if(botMsgs.length) lastBotAsked = botMsgs[botMsgs.length-1].text || '';

  // Was summary already shown? If yes, YES = CONFIRM
  const summaryShown = botMsgs.some(b=>/BOOKING SUMMARY/i.test(b.text||''));
  if(summaryShown && (low==='yes' || low.includes('confirm') || low==='yes confirm')){
    // rebuild summary from last summary bot message
    const lastSummary = [...botMsgs].reverse().find(b=>/BOOKING SUMMARY/i.test(b.text||''));
    return res.status(200).json({reply:(lastSummary.text||'') + '\n\nYour booking is ready! Tap below to send it to Reception on WhatsApp or Email.', bookingConfirmed:true});
  }

  for(const um of userMsgs){
    const u = um.toLowerCase();
    const d = parseDates(um);
    if(d) { state.checkIn=d.checkIn; state.checkOut=d.checkOut; state.nights=d.nights; }
    const nm = um.match(/(\d+)\s*night/i);
    if(nm) state.nights = parseInt(nm[1]);
    const r = parseRoom(um);
    if(r) state.room = r;
    // Guests: ONLY if message has guest word, OR bot just asked guests and message is just a number
    const gm = um.match(/(\d+)\s*(guest|person|people|adult|pax)/i);
    if(gm) state.guests = gm[1];
    else if(/how many guests/i.test(lastBotAsked) && /^\d+$/.test(um.trim()) && !state.guests) state.guests = um.trim();
    // Phone: ONLY if it looks like a phone
    const ph = um.match(/(\+?263|0)\s?\d{2,3}[\s-]?\d{3}[\s-]?\d{4}/);
    if(ph) state.phone = ph[0];
    // Name: ONLY if bot just asked name, and message is letters only, 2+ words
    if(/what is your (full )?name/i.test(lastBotAsked) && /^[a-z ]+$/i.test(um.trim()) && um.trim().split(' ').length>=2 && um.length>3 && um.length<40 && !/price|book|room|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/i.test(um)){
      state.name = um.trim();
    }
    const nm2 = um.match(/my name is ([a-z ]+)/i);
    if(nm2) state.name = nm2[1].trim();
  }
  // If current msg is name (bot asked name in last turn), capture it directly
  if(/what is your (full )?name/i.test(lastBotAsked) && /^[a-z ]+$/i.test(msg) && msg.split(' ').length>=2){
    state.name = msg.trim();
  }

  // FAQ - real values
  if(low.includes('price') || low.includes('cost') || low.includes('how much') || low.includes('rate')){
    return res.status(200).json({reply:`Our rooms:\n• Standard Double - $140/night\n• Deluxe / Signature - $180/night\n• Family Suite - $250/night\nAll including breakfast. Check-in 2:00 PM, Check-out 10:00 AM.\n\nWould you like to book? Tell me your check-in date.`});
  }
  if(low.includes('pool') || low.includes('breakfast') || low.includes('wifi')){
    return res.status(200).json({reply:`Yes! Pool, garden, free WiFi, breakfast included. Restaurant and bar on site.\n\nWant to book? What dates are you looking at?`});
  }
  if(low.includes('book') || low.includes('want a room') || low.includes('reserve')){
    if(!state.nights) return res.status(200).json({reply:`Perfect, let's book you in! 🌿\n\nWhat are your check-in and check-out dates? Example: 10 Jan to 12 Jan`});
  }

  // BOOKING FLOW - ask ONLY next missing, in order
  if(!state.nights) return res.status(200).json({reply:`Great! What are your check-in and check-out dates? Example: 30 Dec to 14 Jan`});
  if(!state.room) return res.status(200).json({reply:`For ${state.nights} night(s) (${state.checkIn} to ${state.checkOut}), which room?\n• Standard Double - $140/night\n• Deluxe / Signature - $180/night\n• Family Suite - $250/night\n\nReply: Standard, Deluxe, or Family`});
  if(!state.guests) return res.status(200).json({reply:`Nice choice - ${state.room.name} at $${state.room.price}/night.\n\nHow many guests? Example: 2 guests`});
  if(!state.name) return res.status(200).json({reply:`Perfect - ${state.room.name}, ${state.nights} night(s), ${state.guests} guest(s).\n\nWhat is your full name?`});
  if(!state.phone) return res.status(200).json({reply:`Thanks ${state.name}!\n\nWhat is your phone / WhatsApp number so reception can confirm?`});

  const total = state.room.price * state.nights;
  const summary = `BOOKING SUMMARY:\nName: ${state.name}\nPhone: ${state.phone}\nRoom: ${state.room.name} - $${state.room.price}/night\nCheck-in: ${state.checkIn}\nCheck-out: ${state.checkOut}\nNights: ${state.nights}\nGuests: ${state.guests}\nTotal: $${total} (including breakfast)\nCheck-in: 2:00 PM | Check-out: 10:00 AM`;
  return res.status(200).json({reply: summary + '\n\nReply CONFIRM to finish your booking.'});
};
