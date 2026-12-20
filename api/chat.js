// ============================================================
// YORK LODGE CHATBOT
// Vercel Serverless Function
// Pure JavaScript | No AI | No Database | No Dependencies
// ============================================================

"use strict";

const HOTEL = {
    name: "York Lodge",
    phone: "+263 719 411541",
    email: "admin@yorklodge.co.zw",
    checkInTime: "2:00 PM",
    checkOutTime: "10:00 AM",
    timezone: "Africa/Harare",
    rooms: {
        standard: { name: "Standard Double", price: 140 },
        deluxe: { name: "Deluxe / Signature Double", price: 180 },
        family: { name: "Family Suite", price: 250 }
    }
};

const MAX_MESSAGE_LENGTH = 2000;

const EMPTY_STATE = {
    checkIn: null,
    checkOut: null,
    room: null,
    guests: null,
    name: null,
    phone: null,
    stage: "checkIn",
    requestSubmitted: false,
    _summaryShown: false
};

// ============================================================
// GENERAL UTILITIES
// ============================================================

function cleanText(value) {
    return String(value || "").trim().replace(/\s+/g, " ");
}
function normalize(value) { return cleanText(value).toLowerCase(); }
function validString(value, maxLength = 150) {
    return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}
function cloneEmptyState() { return { ...EMPTY_STATE }; }
function validISODate(value) {
    if (typeof value !== "string") return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function toISODate(date) {
    return [date.getUTCFullYear(), String(date.getUTCMonth() + 1).padStart(2, "0"), String(date.getUTCDate()).padStart(2, "0")].join("-");
}
function fromISODate(value) {
    if (!validISODate(value)) return null;
    const [year, month, day] = value.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day));
}
function addDays(date, amount) { const r = new Date(date); r.setUTCDate(r.getUTCDate() + amount); return r; }
function daysBetween(start, end) {
    const a = fromISODate(start); const b = fromISODate(end);
    if (!a || !b) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
}
function formatDate(value) {
    const date = fromISODate(value);
    if (!date) return value;
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
function getHarareToday() {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: HOTEL.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const values = {};
    for (const part of parts) values[part.type] = part.value;
    return `${values.year}-${values.month}-${values.day}`;
}
function formatMoney(amount) {
    return "$" + Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ============================================================
// BOOKING STATE VALIDATION
// ============================================================

function sanitizeState(input) {
    const state = cloneEmptyState();
    if (!input || typeof input !== "object" || Array.isArray(input)) return state;
    if (validISODate(input.checkIn)) state.checkIn = input.checkIn;
    if (validISODate(input.checkOut)) state.checkOut = input.checkOut;
    if (["standard", "deluxe", "family"].includes(input.room)) state.room = input.room;
    if (Number.isInteger(input.guests) && input.guests >= 1 && input.guests <= 30) state.guests = input.guests;
    if (validString(input.name, 100)) state.name = cleanText(input.name);
    if (typeof input.phone === "string" && input.phone.length <= 30 && /^[+\d\s().-]{7,30}$/.test(input.phone)) state.phone = cleanText(input.phone);
    if (["checkIn", "checkOut", "room", "guests", "name", "phone", "confirmation", "complete"].includes(input.stage)) state.stage = input.stage;
    state.requestSubmitted = input.requestSubmitted === true;
    state._summaryShown = input._summaryShown === true;
    return state;
}

// ============================================================
// DATE PARSING
// ============================================================

const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
function makeDate(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date;
}
function parseDateCandidates(message) {
    const text = normalize(message);
    const results = [];
    function add(index, date, hasYear) {
        if (!date) return;
        results.push({ index, date: toISODate(date), hasYear });
    }
    const isoRegex = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
    let match;
    while ((match = isoRegex.exec(text)) !== null) {
        add(match.index, makeDate(Number(match[1]), Number(match[2]), Number(match[3])), true);
    }
    const numericRegex = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/g;
    while ((match = numericRegex.exec(text)) !== null) {
        let year = match[3] ? Number(match[3]) : null;
        if (year !== null && year < 100) year += year >= 50 ? 1900 : 2000;
        // FIX 1a: numeric date without year in past -> next year
        if (year === null) {
            year = Number(getHarareToday().slice(0, 4));
            const cand = `${year}-${String(Number(match[2])).padStart(2, "0")}-${String(Number(match[1])).padStart(2, "0")}`;
            if (cand < getHarareToday()) year += 1;
        }
        add(match.index, makeDate(year, Number(match[2]), Number(match[1])), match[3] !== undefined);
    }
    const monthNames = Object.keys(MONTHS).join("|");
    const dayMonthRegex = new RegExp("\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(" + monthNames + ")(?:\\s+(\\d{4}))?\\b", "gi");
    while ((match = dayMonthRegex.exec(text)) !== null) {
        const month = MONTHS[match[2].toLowerCase()];
        // FIX 1b: 1 June in Dec 2026 must become 1 June 2027, not past
        let year = match[3] ? Number(match[3]) : Number(getHarareToday().slice(0, 4));
        if (!match[3]) {
            const cand = `${year}-${String(month).padStart(2, "0")}-${String(Number(match[1])).padStart(2, "0")}`;
            if (cand < getHarareToday()) year += 1;
        }
        add(match.index, makeDate(year, month, Number(match[1])), Boolean(match[3]));
    }
    const monthDayRegex = new RegExp("\\b(" + monthNames + ")\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b", "gi");
    while ((match = monthDayRegex.exec(text)) !== null) {
        const month = MONTHS[match[1].toLowerCase()];
        // FIX 1c: June 1 same fix
        let year = match[3] ? Number(match[3]) : Number(getHarareToday().slice(0, 4));
        if (!match[3]) {
            const cand = `${year}-${String(month).padStart(2, "0")}-${String(Number(match[2])).padStart(2, "0")}`;
            if (cand < getHarareToday()) year += 1;
        }
        add(match.index, makeDate(year, month, Number(match[2])), Boolean(match[3]));
    }
    const today = fromISODate(getHarareToday());
    if (/\btomorrow\b/.test(text)) add(text.indexOf("tomorrow"), addDays(today, 1), true);
    if (/\btoday\b/.test(text)) add(text.indexOf("today"), today, true);
    const weekdayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    for (let i = 0; i < weekdayNames.length; i++) {
        const weekday = weekdayNames[i];
        const regex = new RegExp("\\bnext\\s+" + weekday + "\\b", "i");
        const wm = regex.exec(text);
        if (wm) {
            const diff = (i - today.getUTCDay() + 7) % 7 || 7;
            add(wm.index, addDays(today, diff), true);
        }
    }
    results.sort((a, b) => a.index - b.index);
    return results.filter((item, index, array) => index === 0 || item.date !== array[index - 1].date);
}
function parseDates(message, state) {
    const candidates = parseDateCandidates(message);
    if (candidates.length === 0) return { found: false, error: null };
    let checkIn = state.checkIn;
    let checkOut = state.checkOut;
    if (candidates.length >= 2) {
        checkIn = candidates[0].date;
        checkOut = candidates[1].date;
        if (!candidates[1].hasYear && checkOut <= checkIn) {
            const cd = fromISODate(checkOut);
            const ny = makeDate(cd.getUTCFullYear() + 1, cd.getUTCMonth() + 1, cd.getUTCDate());
            if (ny) checkOut = toISODate(ny);
        }
    } else {
        const newDate = candidates[0].date;
        if (!checkIn) checkIn = newDate;
        else if (!checkOut) checkOut = newDate;
        else if (state.stage === "checkIn") checkIn = newDate;
        else checkOut = newDate;
    }
    const today = getHarareToday();
    if (checkIn && checkIn < today) {
        return { found: true, error: "Your check-in date is in the past. Please provide a future date." };
    }
    if (checkIn && checkOut) {
        const nights = daysBetween(checkIn, checkOut);
        if (nights <= 0) return { found: true, error: "Your check-out date must be after your check-in date." };
        if (nights > 365) return { found: true, error: "Please contact reception for stays longer than 365 nights." };
    }
    return { found: true, error: null, checkIn, checkOut };
}

// ============================================================
// ROOM PARSING
// ============================================================
function parseRoom(message) {
    const text = normalize(message);
    if (/\b(family suite|family room|family)\b/.test(text)) return "family";
    if (/\b(deluxe|signature|signature double)\b/.test(text)) return "deluxe";
    if (/\b(standard|standard double)\b/.test(text)) return "standard";
    return null;
}

// ============================================================
// GUEST COUNT - FIX 2: never steal numbers from dates/phones
// ============================================================
function parseGuests(message) {
    const text = normalize(message);
    const match = text.match(/\b(\d{1,2})\s*(guests?|people|persons?|adults?|pax)\b/);
    if (match) {
        const n = Number(match[1]);
        if (n >= 1 && n <= 30) return n;
    }
    return null;
}

// ============================================================
// NAME / PHONE
// ============================================================
function parseName(message) {
    let name = cleanText(message);
    name = name.replace(/^(my name is|i am|i'm|this is|name is)\s+/i, "");
    if (name.length < 2 || name.length > 100) return null;
    if (/\d/.test(name) || /[@#$%^*_=<>]/.test(name)) return null;
    if (/^(yes|no|ok|okay|confirm|cancel)$/i.test(name)) return null;
    return name;
}
function parsePhone(message) {
    const text = cleanText(message);
    const digits = text.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) return null;
    if (!/^[+\d\s().-]+$/.test(text)) return null;
    return text;
}

// ============================================================
// INTENT
// ============================================================
function isAffirmative(message) {
    return /^(yes|yes please|confirm|confirmed|correct|that's correct|that is correct|go ahead|proceed|okay|ok)$/i.test(normalize(message));
}
function isNegative(message) {
    return /^(no|no thanks|cancel|stop|not now)$/i.test(normalize(message));
}
function isGreeting(message) {
    return /^(hi|hello|hey|good morning|good afternoon|good evening)$/i.test(normalize(message));
}
function isBookingIntent(message) {
    return /\b(book|booking|reserve|reservation|room|stay|accommodation)\b/i.test(message);
}
function detectCorrection(message) {
    return /\b(change|correct|update|replace|instead|actually)\b/.test(normalize(message));
}

// ============================================================
// FAQ
// ============================================================
function answerFAQ(message) {
    const text = normalize(message);
    if (/\b(price|prices|rate|rates|cost|how much)\b/.test(text)) {
        return "Here are our room rates per night:\n\n• Standard Double: $140\n• Deluxe / Signature Double: $180\n• Family Suite: $250\n\nBreakfast is included in all room rates.";
    }
    if (/\b(breakfast|food|meal)\b/.test(text)) return "Breakfast is included in all our room rates.";
    if (/\b(check.?in|arrival time)\b/.test(text)) return `Our check-in time is ${HOTEL.checkInTime}.`;
    if (/\b(check.?out|departure time)\b/.test(text)) return `Our check-out time is ${HOTEL.checkOutTime}.`;
    if (/\b(phone|telephone|call|contact number|whatsapp)\b/.test(text)) return `You can contact York Lodge on ${HOTEL.phone}.`;
    if (/\b(email|e-mail)\b/.test(text)) return `Our email address is ${HOTEL.email}.`;
    if (/\b(location|address|where are you|directions)\b/.test(text)) return "For the lodge's exact location and directions, please contact our reception team on " + HOTEL.phone + ".";
    if (/\b(pool|swimming|wifi|wi-fi|parking|restaurant|airport|shuttle|amenities)\b/.test(text)) return "For the latest information about that facility or service, please contact York Lodge reception on " + HOTEL.phone + ".";
    return null;
}

// ============================================================
// CALCULATIONS / SUMMARY
// ============================================================
function getBookingTotal(state) {
    if (!state.room || !state.checkIn || !state.checkOut) return null;
    const room = HOTEL.rooms[state.room];
    if (!room) return null;
    const nights = daysBetween(state.checkIn, state.checkOut);
    if (nights <= 0) return null;
    return { nights, rate: room.price, total: nights * room.price, roomName: room.name };
}
function getMissingField(state) {
    if (!state.checkIn) return "checkIn";
    if (!state.checkOut) return "checkOut";
    if (!state.room) return "room";
    if (!state.guests) return "guests";
    if (!state.name) return "name";
    if (!state.phone) return "phone";
    return null;
}
function getQuestion(field) {
    switch (field) {
        case "checkIn": return "What date would you like to check in?";
        case "checkOut": return "What date would you like to check out?";
        case "room": return "Which room would you prefer?\n\n1. Standard Double — $140 per night\n2. Deluxe / Signature Double — $180 per night\n3. Family Suite — $250 per night\n\nBreakfast is included.";
        case "guests": return "How many guests will be staying?";
        case "name": return "May I have your full name for the booking request?";
        case "phone": return "What is your phone or WhatsApp number?";
        default: return "How can I help you with your stay at York Lodge?";
    }
}
function buildSummary(state) {
    const details = getBookingTotal(state);
    if (!details) return "I still need some booking information before preparing your summary.";
    return "Please review your booking request:\n\n" +
        `Guest name: ${state.name}\n` +
        `Contact number: ${state.phone}\n` +
        `Room: ${details.roomName}\n` +
        `Guests: ${state.guests}\n` +
        `Check-in: ${formatDate(state.checkIn)}\n` +
        `Check-out: ${formatDate(state.checkOut)}\n` +
        `Duration: ${details.nights} night(s)\n` +
        `Rate: ${formatMoney(details.rate)} per night\n` +
        `Breakfast: Included\n` +
        `Estimated total: ${formatMoney(details.total)}\n\n` +
        "Would you like me to submit this booking request to York Lodge?\n\n" +
        "Please reply YES to proceed or NO to cancel.";
}

// ============================================================
// MAIN ENGINE
// ============================================================
function processMessage(message, incomingState) {
    const text = cleanText(message);
    let state = sanitizeState(incomingState);
    if (!text) return { reply: "Please type a message so I can assist you.", state };
    if (text.length > MAX_MESSAGE_LENGTH) return { reply: "Your message is too long. Please shorten it and try again.", state };
    const normalized = normalize(text);

    if (/\b(start over|restart|new booking|clear booking)\b/i.test(normalized)) {
        state = cloneEmptyState();
        return { reply: "Certainly. Let's start a new booking request.\n\n" + getQuestion("checkIn"), state };
    }
    if (isNegative(text) && state.stage !== "confirmation") {
        return { reply: "No problem. Your current booking request has not been submitted. You can continue whenever you're ready.", state };
    }
    if (isGreeting(text) && !isBookingIntent(text)) {
        return { reply: `Hello and welcome to ${HOTEL.name}!\n\nI can help you with room rates, booking requests, check-in times and general information.\n\nHow may I assist you today?`, state };
    }
    const faq = answerFAQ(text);
    if (faq && !isBookingIntent(text)) return { reply: faq, state };
    if (isBookingIntent(text) && !state.checkIn) state.stage = "checkIn";
    if (state.requestSubmitted) {
        if (/\b(new booking|another booking|start over)\b/i.test(text)) {
            state = cloneEmptyState();
            return { reply: "Let's start another booking request.\n\n" + getQuestion("checkIn"), state };
        }
        return { reply: "Your booking request has already been submitted in this conversation. Please contact York Lodge directly on " + HOTEL.phone + " for changes or confirmation of availability.", state };
    }

    const correction = detectCorrection(text);
    if (correction) {
        const room = parseRoom(text);
        if (room) state.room = room;
        const dates = parseDates(text, state);
        if (dates.error) return { reply: dates.error, state };
        if (dates.found) { state.checkIn = dates.checkIn; state.checkOut = dates.checkOut; }
        const guests = parseGuests(text);
        if (guests !== null) state.guests = guests;
        const phone = parsePhone(text);
        if (/\b(phone|number|contact)\b/i.test(text) && phone) state.phone = phone;
        if (/\b(name)\b/i.test(text)) {
            const name = parseName(text.replace(/\b(change|correct|update|my|name|to)\b/gi, ""));
            if (name) state.name = name;
        }
        state.stage = getMissingField(state) || "confirmation";
        if (state.stage === "confirmation") return { reply: buildSummary(state), state };
        return { reply: "I've updated the information you provided.\n\n" + getQuestion(state.stage), state };
    }

    const dates = parseDates(text, state);
    if (dates.error) return { reply: dates.error, state };
    if (dates.found) { state.checkIn = dates.checkIn; state.checkOut = dates.checkOut; }
    const room = parseRoom(text);
    if (room) state.room = room;

    // FIX 2b: bare number only counts as guests when we asked for guests
    let guests = parseGuests(text);
    if (guests === null && state.stage === "guests" && /^\d{1,2}$/.test(text.trim())) guests = Number(text.trim());
    if (guests !== null) state.guests = guests;

    if (state.stage === "name" && !state.name) {
        const name = parseName(text);
        if (name) state.name = name;
    }
    if (state.stage === "phone" && !state.phone) {
        const phone = parsePhone(text);
        if (phone) state.phone = phone;
    }
    if (/\b(phone|whatsapp|contact number)\b/i.test(text)) {
        const phone = parsePhone(text);
        if (phone) state.phone = phone;
    }

    // FIX 3: confirmation MUST be checked before returning summary again
    const missing = getMissingField(state);
    if (!missing) {
        if (state.stage === "confirmation" || state._summaryShown) {
            if (isAffirmative(text)) {
                state.requestSubmitted = true;
                state.stage = "complete";
                return {
                    reply: "Thank you, " + state.name + ".\n\nYour booking request has been recorded in this conversation.\n\nPlease note: this is a booking request, not a confirmed reservation. York Lodge must verify room availability and confirm your reservation.\n\nPlease contact reception on " + HOTEL.phone + " or email " + HOTEL.email + " for confirmation.\n\nThank you for choosing York Lodge!",
                    state
                };
            }
            if (isNegative(text)) {
                return { reply: "No problem. Your booking request has not been submitted. Tell me which detail you'd like to change.", state };
            }
        }
        state.stage = "confirmation";
        state._summaryShown = true;
        return { reply: buildSummary(state), state };
    }
    state.stage = missing;
    return { reply: getQuestion(missing), state };
}

// ============================================================
// VERCEL HANDLER - FIX 4: accept history + return bookingConfirmed
// ============================================================
module.exports = function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") return res.status(200).end();
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({ error: "Method not allowed. Use POST." });
    }
    try {
        const body = req.body || {};
        if (typeof body.message !== "string" || !body.message.trim()) {
            return res.status(200).json({ reply: "Please type a message so I can assist you.", bookingConfirmed: false, requestSubmitted: false, bookingState: cloneEmptyState() });
        }
        // FIX 4: widget.js sends {message, history} - rebuild state from history (user msgs only)
        let incomingState = body.bookingState;
        if (!incomingState && Array.isArray(body.history)) {
            incomingState = cloneEmptyState();
            const userOnly = body.history.filter(h => h && h.role === "user").map(h => h.text);
            for (const um of userOnly) {
                // Replay all history user messages except current (current will be processed below)
                // If history already includes current message, skip last one to avoid double
                if (um === body.message && userOnly.indexOf(um) === userOnly.length - 1) continue;
                const r = processMessage(um, incomingState);
                incomingState = r.state;
            }
        }
        const result = processMessage(body.message, incomingState);
        return res.status(200).json({
            reply: result.reply,
            bookingConfirmed: result.state.requestSubmitted,
            requestSubmitted: result.state.requestSubmitted,
            reservationConfirmed: false,
            bookingState: result.state
        });
    } catch (error) {
        console.error("York Lodge chatbot error:", error);
        return res.status(200).json({
            reply: "I'm sorry, something went wrong. Please try again or contact York Lodge on " + HOTEL.phone + ".",
            bookingConfirmed: false,
            requestSubmitted: false,
            bookingState: cloneEmptyState()
        });
    }
};
