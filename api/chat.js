const hotels = require('../config/hotels');
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { message, history } = req.body || {};
  if (!message) return res.status(400).json({ error: 'No message' });
  const roomsText = hotels.rooms.map(r => `- ${r.name}: $${r.price}/night - ${r.desc}`).join('\n');
  const historyText = (history || []).slice(-12).map(h => `${h.role === 'user' ? 'Guest' : 'Receptionist'}: ${h.text}`).join('\n');
  const prompt = `You are the receptionist for ${hotels.hotelName}, Harare. Be warm, short, human, not robotic.
Hotel: ${hotels.description}
Address: ${hotels.address} | Phone: ${hotels.phone} | Email: ${hotels.email}
Check-in: ${hotels.checkIn} | Check-out: ${hotels.checkOut}
Rooms:
${roomsText}
Amenities: ${hotels.amenities.join(', ')}
Policies: ${hotels.policies}
Conversation so far:
${historyText}
Guest just said: ${message}
YOUR JOB - BOOKING FLOW:
1. If guest asks info (prices, pool, check-in), answer briefly with REAL info, then ask: "Would you like me to check availability and book for you?"
2. If guest wants to book, collect ONE AT A TIME, remember what you already have from history, NEVER ask again for something already given:
   a) Check-in date + Check-out date (or nights)
   b) Room type
   c) Number of guests
   d) Guest full name
   e) Phone / WhatsApp number
3. When you have ALL 5, calculate: Total = room price x nights. Show:
   BOOKING SUMMARY:
   Name:
   Phone:
   Room:
   Check-in:
   Check-out:
   Nights:
   Guests:
   Total: $XXX (including breakfast)
   Then ask: "Please reply CONFIRM to finish your booking."
4. If guest says CONFIRM / YES CONFIRM and summary is complete, reply EXACTLY with this at start:
   [BOOKING_CONFIRMED]
   Then repeat summary.
5. NEVER invent prices. NEVER repeat same paragraph. Keep replies under 80 words unless showing summary.`;
  const fallback = "Thanks! To book I need: 1) Check-in date 2) Check-out date 3) Room type - Standard $140, Deluxe $180, Family $250 4) Guests 5) Your name + phone. What are your check-in dates?";
  try {
    if (!process.env.GEMINI_API_KEY) return res.status(200).json({ reply: fallback });
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    const data = await response.json();
    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || fallback;
    const bookingConfirmed = reply.includes('[BOOKING_CONFIRMED]');
    return res.status(200).json({ reply: reply.replace('[BOOKING_CONFIRMED]', '').trim(), bookingConfirmed });
  } catch (e) {
    return res.status(200).json({ reply: fallback });
  }
};
