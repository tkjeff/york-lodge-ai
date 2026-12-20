// ============================================================
// HOTEL BOOKING CHATBOT ENGINE
// York Lodge Configuration
//
// Platform: Vercel Serverless Functions
// Runtime: Node.js
// Dependencies: None
// Database: None
// AI API: None
//
// API:
// POST /api/chat
//
// INPUT:
// {
//   "message": "I want to book a room",
//   "history": [
//     {"role": "bot", "text": "Welcome"},
//     {"role": "user", "text": "I want to book a room"}
//   ]
// }
//
// OUTPUT:
// {
//   "reply": "What are your check-in and check-out dates?",
//   "bookingConfirmed": false
// }
//
// IMPORTANT:
// bookingConfirmed means the customer accepted the booking
// request summary. It does NOT mean hotel availability
// has been checked or a reservation has been secured.
// ============================================================


// ============================================================
// 1. HOTEL CONFIGURATION
// ============================================================

const HOTEL = {
  name: "York Lodge",

  currency: "USD",

  timezone: "Africa/Harare",

  contact: {
    phone: "+263 719 411541",
    email: "admin@yorklodge.co.zw"
  },

  checkInTime: "2:00 PM",

  checkOutTime: "10:00 AM",

  breakfastIncluded: true,

  rooms: {
    standard: {
      name: "Standard Double",
      price: 140
    },

    deluxe: {
      name: "Deluxe / Signature Double",
      price: 180
    },

    family: {
      name: "Family Suite",
      price: 250
    }
  }
};


// ============================================================
// 2. CONSTANTS
// ============================================================

const STATE_MARKER = "\u2063YORKSTATE:";

const MAX_HISTORY = 100;

const MAX_MESSAGE_LENGTH = 2000;

const MAX_GUESTS = 30;

const MONTHS = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11
};

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday"
];


// ============================================================
// 3. GENERAL UTILITIES
// ============================================================

function normalise(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}


function cleanMessage(value) {
  return String(value || "")
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH);
}


function money(value) {
  return "$" + Number(value).toLocaleString("en-US");
}


function jsonResponse(res, data) {
  return res.status(200).json(data);
}


function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}


function isValidDate(date) {
  return date instanceof Date &&
    !Number.isNaN(date.getTime());
}


function pad(value) {
  return String(value).padStart(2, "0");
}


// ============================================================
// 4. DATE UTILITIES
// ============================================================

// Dates are stored as YYYY-MM-DD strings.
// This avoids timezone shifts when booking dates are
// reconstructed from browser-supplied conversation history.

function dateToString(date) {
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate())
  );
}


function stringToDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) {
    return null;
  }

  const parts = value.split("-").map(Number);

  const date = new Date(
    parts[0],
    parts[1] - 1,
    parts[2]
  );

  if (
    date.getFullYear() !== parts[0] ||
    date.getMonth() !== parts[1] - 1 ||
    date.getDate() !== parts[2]
  ) {
    return null;
  }

  return date;
}


function getToday() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: HOTEL.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const result = {};

  for (const part of parts) {
    result[part.type] = part.value;
  }

  return new Date(
    Number(result.year),
    Number(result.month) - 1,
    Number(result.day)
  );
}


function addDays(date, amount) {
  const result = new Date(date);

  result.setDate(result.getDate() + amount);

  return result;
}


function addMonths(date, amount) {
  const result = new Date(date);

  const originalDay = result.getDate();

  result.setDate(1);

  result.setMonth(result.getMonth() + amount);

  const lastDay = new Date(
    result.getFullYear(),
    result.getMonth() + 1,
    0
  ).getDate();

  result.setDate(Math.min(originalDay, lastDay));

  return result;
}


function daysBetween(start, end) {
  const a = Date.UTC(
    start.getFullYear(),
    start.getMonth(),
    start.getDate()
  );

  const b = Date.UTC(
    end.getFullYear(),
    end.getMonth(),
    end.getDate()
  );

  return Math.round((b - a) / 86400000);
}


function formatDate(date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(date);
}


// ============================================================
// 5. DATE PARSING
// ============================================================

function makeDate(day, month, year) {
  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year)
  ) {
    return null;
  }

  const date = new Date(year, month, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}


function parseRelativeDate(text, reference) {
  const value = normalise(text);

  if (value === "today") {
    return new Date(reference);
  }

  if (value === "tomorrow") {
    return addDays(reference, 1);
  }

  if (value === "day after tomorrow") {
    return addDays(reference, 2);
  }

  if (value === "next week") {
    return addDays(reference, 7);
  }

  const weekdayMatch = value.match(
    /^(?:(next|this)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/
  );

  if (weekdayMatch) {
    const modifier = weekdayMatch[1] || "";
    const weekday = WEEKDAYS.indexOf(weekdayMatch[2]);

    let difference =
      (weekday - reference.getDay() + 7) % 7;

    if (modifier === "next") {
      difference = difference === 0
        ? 7
        : difference + 7;
    } else if (difference === 0) {
      difference = 0;
    }

    return addDays(reference, difference);
  }

  const relativeMatch = value.match(
    /^in\s+(\d+)\s+(day|days|week|weeks|month|months)$/
  );

  if (relativeMatch) {
    const amount = Number(relativeMatch[1]);
    const unit = relativeMatch[2];

    if (unit.startsWith("day")) {
      return addDays(reference, amount);
    }

    if (unit.startsWith("week")) {
      return addDays(reference, amount * 7);
    }

    return addMonths(reference, amount);
  }

  return null;
}


function parseSingleDate(input, reference = getToday()) {
  let text = normalise(input);

  if (!text) return null;

  // Remove common conversational wording.

  text = text
    .replace(/^(on|from|the|starting|start|check in|check-in)\s+/i, "")
    .replace(/^(date is|date:)\s*/i, "")
    .trim();

  const relative = parseRelativeDate(text, reference);

  if (relative) return relative;

  // Numeric dates use DD/MM convention.
  // Example: 01/06/2027 = 1 June 2027.

  const numeric = text.match(
    /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/
  );

  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]) - 1;

    const explicitYear = Boolean(numeric[3]);

    let year = explicitYear
      ? Number(numeric[3])
      : reference.getFullYear();

    let result = makeDate(day, month, year);

    if (!result) return null;

    if (!explicitYear && result < reference) {
      result = makeDate(day, month, year + 1);
    }

    return result;
  }

  // Remove ordinal endings:
  // 1st June -> 1 June.

  text = text.replace(
    /\b(\d+)(st|nd|rd|th)\b/g,
    "$1"
  );

  const monthPattern =
    "(january|february|march|april|may|june|july|august|september|october|november|december)";

  const first = text.match(
    new RegExp("^" + monthPattern + "\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?$")
  );

  const second = text.match(
    new RegExp("^(\\d{1,2})\\s+" + monthPattern + "(?:\\s+(\\d{4}))?$")
  );

  let day;
  let month;
  let year;
  let explicitYear = false;

  if (first) {
    month = MONTHS[first[1]];
    day = Number(first[2]);

    explicitYear = Boolean(first[3]);

    year = explicitYear
      ? Number(first[3])
      : reference.getFullYear();

  } else if (second) {
    day = Number(second[1]);
    month = MONTHS[second[2]];

    explicitYear = Boolean(second[3]);

    year = explicitYear
      ? Number(second[3])
      : reference.getFullYear();

  } else {
    return null;
  }

  let result = makeDate(day, month, year);

  if (!result) return null;

  if (!explicitYear && result < reference) {
    result = makeDate(day, month, year + 1);
  }

  return result;
}


// ============================================================
// 6. NATURAL DATE EXTRACTION
// ============================================================

function extractDateExpression(message) {
  let text = normalise(message);

  // Remove common booking phrases.

  text = text
    .replace(/i want to book/g, "")
    .replace(/i would like to book/g, "")
    .replace(/i need a room/g, "")
    .replace(/i want a room/g, "")
    .replace(/check in on/g, "")
    .replace(/check-in on/g, "")
    .replace(/check out on/g, "")
    .replace(/check-out on/g, "")
    .replace(/my dates are/g, "")
    .replace(/from\s+/g, "")
    .trim();

  return text;
}


function parseDateRange(message, reference = getToday()) {
  const text = extractDateExpression(message);

  const separators = [
    /\s+to\s+/i,
    /\s+until\s+/i,
    /\s+through\s+/i,
    /\s+till\s+/i,
    /\s+-\s+/,
    /\s+–\s+/,
    /\s+—\s+/
  ];

  for (const separator of separators) {
    const parts = text.split(separator);

    if (parts.length !== 2) continue;

    const start = parseSingleDate(parts[0], reference);

    if (!start) continue;

    const end = parseSingleDate(parts[1], start);

    if (!end) continue;

    return {
      start,
      end
    };
  }

  return null;
}


function parseDateMessage(message, reference = getToday()) {
  const range = parseDateRange(message, reference);

  if (range) {
    return {
      type: "range",
      start: range.start,
      end: range.end
    };
  }

  const expression = extractDateExpression(message);

  const single = parseSingleDate(expression, reference);

  if (single) {
    return {
      type: "single",
      date: single
    };
  }

  return null;
}


// ============================================================
// 7. ROOM MANAGEMENT
// ============================================================

function detectRoom(message) {
  const text = normalise(message);

  if (
    /\bfamily\b|\bsuite\b/.test(text)
  ) {
    return "family";
  }

  if (
    /\bdeluxe\b|\bsignature\b/.test(text)
  ) {
    return "deluxe";
  }

  if (
    /\bstandard\b/.test(text)
  ) {
    return "standard";
  }

  return null;
}


function getRoom(roomKey) {
  return HOTEL.rooms[roomKey] || null;
}


function roomOptions() {
  return (
    "1. Standard Double — $140 per night\n" +
    "2. Deluxe / Signature Double — $180 per night\n" +
    "3. Family Suite — $250 per night"
  );
}


// ============================================================
// 8. GUEST MANAGEMENT
// ============================================================

function parseGuests(message) {
  const text = normalise(message);

  // Examples:
  // 2
  // 2 guests
  // 2 adults and 1 child
  // 2 adults, 2 children and 1 infant

  const adultsMatch = text.match(/(\d+)\s*adults?/);
  const childrenMatch = text.match(/(\d+)\s*children?/);
  const childMatch = text.match(/(\d+)\s*child\b/);
  const infantsMatch = text.match(/(\d+)\s*infants?/);
  const babyMatch = text.match(/(\d+)\s*babies?/);

  let adults = adultsMatch
    ? Number(adultsMatch[1])
    : null;

  let children = childrenMatch
    ? Number(childrenMatch[1])
    : childMatch
      ? Number(childMatch[1])
      : 0;

  let infants = infantsMatch
    ? Number(infantsMatch[1])
    : babyMatch
      ? Number(babyMatch[1])
      : 0;

  if (adults !== null) {
    const total = adults + children + infants;

    if (
      adults < 0 ||
      total < 1 ||
      total > MAX_GUESTS
    ) {
      return null;
    }

    return {
      adults,
      children,
      infants,
      total
    };
  }

  const simple = text.match(
    /^(\d+)(?:\s*(?:guests?|people|persons?|pax))?$/
  );

  if (simple) {
    const total = Number(simple[1]);

    if (
      total < 1 ||
      total > MAX_GUESTS
    ) {
      return null;
    }

    return {
      adults: total,
      children: 0,
      infants: 0,
      total
    };
  }

  return null;
}


function formatGuests(guests) {
  if (!guests) return "";

  const parts = [];

  if (guests.adults) {
    parts.push(
      guests.adults + " adult" +
      (guests.adults === 1 ? "" : "s")
    );
  }

  if (guests.children) {
    parts.push(
      guests.children + " child" +
      (guests.children === 1 ? "" : "ren")
    );
  }

  if (guests.infants) {
    parts.push(
      guests.infants + " infant" +
      (guests.infants === 1 ? "" : "s")
    );
  }

  return parts.join(", ");
}


// ============================================================
// 9. CUSTOMER INFORMATION VALIDATION
// ============================================================

function validName(value) {
  const name = String(value || "").trim();

  if (name.length < 3 || name.length > 100) {
    return false;
  }

  if (/\d/.test(name)) return false;

  const words = name.split(/\s+/);

  if (words.length < 2) return false;

  return /^[a-zA-ZÀ-ÿ' -]+$/.test(name);
}


function validPhone(value) {
  const phone = String(value || "").trim();

  const digits = phone.replace(/\D/g, "");

  return (
    digits.length >= 7 &&
    digits.length <= 15 &&
    /^[+\d\s().-]+$/.test(phone)
  );
}


// ============================================================
// 10. BOOKING STATE
// ============================================================

function emptyState() {
  return {
    active: false,

    stage: "idle",

    checkIn: null,
    checkOut: null,

    room: null,

    guests: null,

    name: null,

    phone: null,

    awaiting: null,

    confirmed: false,

    requestReference: null
  };
}


function encodeState(state) {
  const data = Buffer
    .from(JSON.stringify(state))
    .toString("base64url");

  return STATE_MARKER + data;
}


function decodeState(text) {
  if (!text) return null;

  const index = text.lastIndexOf(STATE_MARKER);

  if (index === -1) return null;

  const encoded = text
    .slice(index + STATE_MARKER.length)
    .split(/\s/)[0];

  try {
    const decoded = Buffer
      .from(encoded, "base64url")
      .toString("utf8");

    const state = JSON.parse(decoded);

    if (
      !state ||
      typeof state !== "object" ||
      !Array.isArray(state) &&
      typeof state.active !== "boolean"
    ) {
      return null;
    }

    return state;

  } catch (_) {
    return null;
  }
}


function recoverState(history) {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role !== "bot") continue;

    const state = decodeState(history[i].text);

    if (state) {
      return {
        ...emptyState(),
        ...state
      };
    }
  }

  return emptyState();
}


// ============================================================
// 11. RESPONSE BUILDER
// ============================================================

function respond(reply, state, bookingConfirmed = false) {
  return {
    reply:
      reply +
      "\n\n" +
      encodeState(state),

    bookingConfirmed
  };
}


// ============================================================
// 12. BOOKING VALIDATION
// ============================================================

function validateBooking(state) {
  if (!state.checkIn) return "dates";

  if (!state.checkOut) return "checkout";

  const checkIn = stringToDate(state.checkIn);

  const checkOut = stringToDate(state.checkOut);

  if (!checkIn || !checkOut) {
    return "dates";
  }

  if (daysBetween(checkIn, checkOut) <= 0) {
    return "invalid_dates";
  }

  if (!state.room || !getRoom(state.room)) {
    return "room";
  }

  if (
    !state.guests ||
    !state.guests.total ||
    state.guests.total > MAX_GUESTS
  ) {
    return "guests";
  }

  if (!validName(state.name)) {
    return "name";
  }

  if (!validPhone(state.phone)) {
    return "phone";
  }

  return null;
}


// ============================================================
// 13. BOOKING SUMMARY
// ============================================================

function buildSummary(state) {
  const room = getRoom(state.room);

  const checkIn = stringToDate(state.checkIn);

  const checkOut = stringToDate(state.checkOut);

  const nights = daysBetween(checkIn, checkOut);

  const total = room.price * nights;

  return (
    "Please review your booking request:\n\n" +

    "HOTEL\n" +
    HOTEL.name + "\n\n" +

    "STAY DETAILS\n" +
    "Check-in: " + formatDate(checkIn) + "\n" +
    "Check-out: " + formatDate(checkOut) + "\n" +
    "Duration: " + nights + " nights\n\n" +

    "ROOM DETAILS\n" +
    "Room: " + room.name + "\n" +
    "Rate: " + money(room.price) + " per night\n" +
    "Guests: " + formatGuests(state.guests) + "\n\n" +

    "CUSTOMER DETAILS\n" +
    "Name: " + state.name + "\n" +
    "Phone/WhatsApp: " + state.phone + "\n\n" +

    "PRICE SUMMARY\n" +
    money(room.price) + " × " + nights + " nights\n" +
    "TOTAL: " + money(total) + "\n\n" +

    "Breakfast: Included\n" +
    "Check-in time: " + HOTEL.checkInTime + "\n" +
    "Check-out time: " + HOTEL.checkOutTime + "\n\n" +

    "Would you like to submit this booking request?\n\n" +

    "Please reply YES to proceed or NO to make changes."
  );
}


// ============================================================
// 14. CONVERSATION PROMPTS
// ============================================================

function askDates(state) {
  state.stage = "dates";
  state.awaiting = "dates";

  return respond(
    "Welcome to " + HOTEL.name + "!\n\n" +
    "I'd be happy to assist you with your accommodation booking.\n\n" +
    "What are your check-in and check-out dates?\n\n" +
    "Example: 1 June to 5 June.",
    state
  );
}


function askCheckout(state) {
  state.stage = "checkout";
  state.awaiting = "checkout";

  return respond(
    "Thank you. What is your check-out date?",
    state
  );
}


function askRoom(state) {
  state.stage = "room";
  state.awaiting = "room";

  return respond(
    "Which room would you prefer?\n\n" +
    roomOptions() +
    "\n\nBreakfast is included in all room rates.",
    state
  );
}


function askGuests(state) {
  state.stage = "guests";
  state.awaiting = "guests";

  return respond(
    "How many guests will be staying?\n\n" +
    "You can specify adults, children and infants.\n\n" +
    "Example: 2 adults and 1 child.",
    state
  );
}


function askName(state) {
  state.stage = "name";
  state.awaiting = "name";

  return respond(
    "May I have the full name of the person making the booking?",
    state
  );
}


function askPhone(state) {
  state.stage = "phone";
  state.awaiting = "phone";

  return respond(
    "Please provide your phone number or WhatsApp number.",
    state
  );
}


function askCorrection(state) {
  state.stage = "correction";
  state.awaiting = "correction";

  return respond(
    "Certainly. Which information would you like to change?\n\n" +
    "1. Dates\n" +
    "2. Room\n" +
    "3. Number of guests\n" +
    "4. Full name\n" +
    "5. Phone number",
    state
  );
}


// ============================================================
// 15. DATE HANDLING
// ============================================================

function handleDates(message, state) {
  const result = parseDateMessage(message);

  if (!result) {
    return respond(
      "I couldn't understand those dates.\n\n" +
      "Please enter dates in a format such as:\n" +
      "1 June to 5 June\n" +
      "01/06/2027 to 05/06/2027\n" +
      "Tomorrow to Friday.",
      state
    );
  }

  if (result.type === "single") {
    const checkIn = result.date;

    if (checkIn < getToday()) {
      return respond(
        "That check-in date is in the past. Please provide a future date.",
        state
      );
    }

    state.checkIn = dateToString(checkIn);

    state.checkOut = null;

    state.confirmed = false;

    return askCheckout(state);
  }

  const checkIn = result.start;

  const checkOut = result.end;

  if (checkIn < getToday()) {
    return respond(
      "Your check-in date is in the past. Please provide future dates.",
      state
    );
  }

  const nights = daysBetween(checkIn, checkOut);

  if (nights <= 0) {
    return respond(
      "Your check-out date must be after your check-in date. Please try again.",
      state
    );
  }

  if (nights > 365) {
    return respond(
      "The requested stay is longer than 365 nights. Please contact reception for assistance.",
      state
    );
  }

  state.checkIn = dateToString(checkIn);

  state.checkOut = dateToString(checkOut);

  state.confirmed = false;

  return askRoom(state);
}


function handleCheckout(message, state) {
  const checkIn = stringToDate(state.checkIn);

  if (!checkIn) {
    return askDates(state);
  }

  const result = parseDateMessage(message, checkIn);

  if (!result) {
    return respond(
      "I couldn't understand your check-out date. Please enter it again.",
      state
    );
  }

  const checkOut = result.type === "range"
    ? result.end
    : result.date;

  if (daysBetween(checkIn, checkOut) <= 0) {
    return respond(
      "Your check-out date must be after your check-in date. Please try again.",
      state
    );
  }

  if (daysBetween(checkIn, checkOut) > 365) {
    return respond(
      "The requested stay is longer than 365 nights. Please contact reception.",
      state
    );
  }

  state.checkOut = dateToString(checkOut);

  return askRoom(state);
}


// ============================================================
// 16. FAQ SYSTEM
// ============================================================

function answerFAQ(message) {
  const text = normalise(message);

  if (
    /\b(price|prices|rate|rates|cost|costs)\b/.test(text)
  ) {
    return (
      "Our room rates are:\n\n" +
      "Standard Double: $140 per night\n" +
      "Deluxe / Signature Double: $180 per night\n" +
      "Family Suite: $250 per night\n\n" +
      "Breakfast is included in all rates."
    );
  }

  if (text.includes("breakfast")) {
    return (
      "Yes. Breakfast is included in all our room rates."
    );
  }

  if (
    text.includes("check-in") ||
    text.includes("check in")
  ) {
    return (
      "Our check-in time is " + HOTEL.checkInTime + "."
    );
  }

  if (
    text.includes("check-out") ||
    text.includes("check out")
  ) {
    return (
      "Our check-out time is " + HOTEL.checkOutTime + "."
    );
  }

  if (
    /\b(phone|telephone|contact|number)\b/.test(text)
  ) {
    return (
      "You can contact " + HOTEL.name + " on:\n\n" +
      "Phone: " + HOTEL.contact.phone + "\n" +
      "Email: " + HOTEL.contact.email
    );
  }

  if (text.includes("email")) {
    return (
      "Our email address is " + HOTEL.contact.email + "."
    );
  }

  if (
    /\b(pool|swimming|wifi|wi-fi|parking|address|location|airport|restaurant)\b/.test(text)
  ) {
    return (
      "I don't currently have verified information about that.\n\n" +
      "Please contact our reception team:\n" +
      HOTEL.contact.phone + "\n" +
      HOTEL.contact.email
    );
  }

  return null;
}


// ============================================================
// 17. INTENT DETECTION
// ============================================================

function isGreeting(message) {
  return /^(hi|hello|hey|good morning|good afternoon|good evening)\b/i
    .test(normalise(message));
}


function isBookingIntent(message) {
  return /\b(book|booking|reserve|reservation|accommodation|stay|room)\b/i
    .test(normalise(message));
}


function isYes(message) {
  return /^(yes|yeah|yep|correct|confirm|confirmed|proceed|go ahead|submit|okay|ok)$/i
    .test(normalise(message));
}


function isNo(message) {
  return /^(no|nope|not correct|change|edit|modify)$/i
    .test(normalise(message));
}


// ============================================================
// 18. BOOKING CORRECTIONS
// ============================================================

function correctionField(message) {
  const text = normalise(message);

  if (
    /\b(date|dates|check-in|check out|check-out)\b/.test(text) ||
    text === "1"
  ) {
    return "dates";
  }

  if (
    /\b(room|suite|standard|deluxe|signature)\b/.test(text) ||
    text === "2"
  ) {
    return "room";
  }

  if (
    /\b(guest|guests|people|adult|adults|child|children|infant)\b/.test(text) ||
    text === "3"
  ) {
    return "guests";
  }

  if (
    /\b(name)\b/.test(text) ||
    text === "4"
  ) {
    return "name";
  }

  if (
    /\b(phone|number|whatsapp|contact)\b/.test(text) ||
    text === "5"
  ) {
    return "phone";
  }

  return null;
}


function handleCorrection(message, state) {
  const field = correctionField(message);

  if (!field) {
    return respond(
      "Please choose dates, room, guests, name or phone number.",
      state
    );
  }

  state.confirmed = false;

  state.requestReference = null;

  if (field === "dates") {
    state.checkIn = null;
    state.checkOut = null;

    return askDates(state);
  }

  if (field === "room") {
    state.room = null;

    return askRoom(state);
  }

  if (field === "guests") {
    state.guests = null;

    return askGuests(state);
  }

  if (field === "name") {
    state.name = null;

    return askName(state);
  }

  if (field === "phone") {
    state.phone = null;

    return askPhone(state);
  }
}


// ============================================================
// 19. MAIN CHAT ENGINE
// ============================================================

function handleChat(message, history) {
  const text = cleanMessage(message);

  if (!text) {
    const state = recoverState(history);

    return respond(
      "Please enter a message so I can assist you.",
      state
    );
  }

  const state = recoverState(history);

  const input = normalise(text);

  // ----------------------------------------------------------
  // RESET / START NEW BOOKING
  // ----------------------------------------------------------

  if (
    input === "start over" ||
    input === "new booking" ||
    input === "restart"
  ) {
    return askDates(emptyState());
  }

  // ----------------------------------------------------------
  // GREETING
  // ----------------------------------------------------------

  if (isGreeting(text) && !state.active) {
    return respond(
      "Hello and welcome to " + HOTEL.name + "!\n\n" +
      "How may I assist you today?\n\n" +
      "I can help you with:\n" +
      "• Room rates\n" +
      "• Accommodation bookings\n" +
      "• Check-in and check-out times\n" +
      "• General hotel enquiries",
      state
    );
  }

  // ----------------------------------------------------------
  // CONFIRMATION
  // ----------------------------------------------------------

  if (state.awaiting === "confirmation") {
    if (isYes(text)) {
      state.confirmed = true;

      state.awaiting = null;

      state.stage = "request_submitted";

      return respond(
        "Thank you! Your booking request has been submitted.\n\n" +

        "IMPORTANT:\n" +
        "This is a booking request, not a confirmed reservation.\n\n" +

        "Room availability and final reservation details must " +
        "still be verified by York Lodge reception.\n\n" +

        "Please contact us if you require immediate assistance:\n\n" +

        "Phone: " + HOTEL.contact.phone + "\n" +
        "Email: " + HOTEL.contact.email,
        state,
        true
      );
    }

    if (isNo(text)) {
      return askCorrection(state);
    }

    return respond(
      "Would you like to submit this booking request?\n\n" +
      "Please reply YES to proceed or NO to make changes.",
      state
    );
  }

  // ----------------------------------------------------------
  // CORRECTIONS
  // ----------------------------------------------------------

  if (state.awaiting === "correction") {
    return handleCorrection(text, state);
  }

  // ----------------------------------------------------------
  // ACTIVE BOOKING: DATES
  // ----------------------------------------------------------

  if (state.awaiting === "dates") {
    return handleDates(text, state);
  }

  // ----------------------------------------------------------
  // ACTIVE BOOKING: CHECKOUT
  // ----------------------------------------------------------

  if (state.awaiting === "checkout") {
    return handleCheckout(text, state);
  }

  // ----------------------------------------------------------
  // ACTIVE BOOKING: ROOM
  // ----------------------------------------------------------

  if (state.awaiting === "room") {
    const room = detectRoom(text);

    if (!room) {
      return respond(
        "Please select one of the following rooms:\n\n" +
        roomOptions(),
        state
      );
    }

    state.room = room;

    return askGuests(state);
  }

  // ----------------------------------------------------------
  // ACTIVE BOOKING: GUESTS
  // ----------------------------------------------------------

  if (state.awaiting === "guests") {
    const guests = parseGuests(text);

    if (!guests) {
      return respond(
        "Please enter the number of guests.\n\n" +
        "For example:\n" +
        "2 guests\n" +
        "2 adults and 1 child.",
        state
      );
    }

    state.guests = guests;

    return askName(state);
  }

  // ----------------------------------------------------------
  // ACTIVE BOOKING: NAME
  // ----------------------------------------------------------

  if (state.awaiting === "name") {
    if (!validName(text)) {
      return respond(
        "Please enter the guest's full name using at least a first and last name.",
        state
      );
    }

    state.name = text;

    return askPhone(state);
  }

  // ----------------------------------------------------------
  // ACTIVE BOOKING: PHONE
  // ----------------------------------------------------------

  if (state.awaiting === "phone") {
    if (!validPhone(text)) {
      return respond(
        "Please enter a valid phone or WhatsApp number.",
        state
      );
    }

    state.phone = text;

    const missing = validateBooking(state);

    if (missing) {
      return askForMissingInformation(state, missing);
    }

    state.stage = "confirmation";

    state.awaiting = "confirmation";

    return respond(
      buildSummary(state),
      state
    );
  }

  // ----------------------------------------------------------
  // FAQ
  // ----------------------------------------------------------

  const faqAnswer = answerFAQ(text);

  if (faqAnswer) {
    return respond(faqAnswer, state);
  }

  // ----------------------------------------------------------
  // NEW BOOKING
  // ----------------------------------------------------------

  if (isBookingIntent(text)) {
    const newState = emptyState();

    newState.active = true;

    // Allow a date range in the initial booking message.
    const dates = parseDateMessage(text);

    if (dates) {
      return handleDates(text, newState);
    }

    return askDates(newState);
  }

  // ----------------------------------------------------------
  // GENERAL FALLBACK
  // ----------------------------------------------------------

  return respond(
    "Thank you for contacting " + HOTEL.name + ".\n\n" +
    "I can help you with room rates, accommodation bookings, " +
    "breakfast information and check-in/check-out times.\n\n" +
    "For direct assistance:\n" +
    HOTEL.contact.phone,
    state
  );
}


// ============================================================
// 20. MISSING INFORMATION HANDLER
// ============================================================

function askForMissingInformation(state, missing) {
  switch (missing) {
    case "dates":
      return askDates(state);

    case "checkout":
      return askCheckout(state);

    case "invalid_dates":
      return respond(
        "Please provide a valid check-out date after your check-in date.",
        state
      );

    case "room":
      return askRoom(state);

    case "guests":
      return askGuests(state);

    case "name":
      return askName(state);

    case "phone":
      return askPhone(state);

    default:
      return askDates(state);
  }
}


// ============================================================
// 21. HISTORY VALIDATION
// ============================================================

function sanitiseHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  return history
    .slice(-MAX_HISTORY)
    .filter(item =>
      item &&
      typeof item.text === "string" &&
      ["user", "bot"].includes(item.role)
    )
    .map(item => ({
      role: item.role,
      text: item.text.slice(0, MAX_MESSAGE_LENGTH + 10000)
    }));
}


// ============================================================
// 22. VERCEL SERVERLESS HANDLER
// ============================================================

module.exports = async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      return jsonResponse(res, {
        reply: "Method not supported. Please use POST.",
        bookingConfirmed: false
      });
    }

    const body = req.body || {};

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return jsonResponse(res, {
        reply: "Invalid request.",
        bookingConfirmed: false
      });
    }

    if (typeof body.message !== "string") {
      return jsonResponse(res, {
        reply: "Please provide a valid message.",
        bookingConfirmed: false
      });
    }

    const history = sanitiseHistory(body.history);

    const result = handleChat(
      body.message,
      history
    );

    return jsonResponse(res, result);

  } catch (error) {
    console.error("York Lodge chatbot error:", error);

    return jsonResponse(res, {
      reply:
        "I'm sorry, something went wrong. " +
        "Please try again or contact York Lodge reception on " +
        HOTEL.contact.phone + ".",

      bookingConfirmed: false
    });
  }
};


// ============================================================
// END OF YORK LODGE CHATBOT
// ============================================================
