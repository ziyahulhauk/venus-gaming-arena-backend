// Every price and club rule lives here. Edit the numbers, restart the server.
export const PRICING = {
  timeZone: "Asia/Kolkata",
  utcOffset: "+05:30",
  // null = one flat rate all day. To bring back a cheaper window, use { startHour: 11, endHour: 17 }
  // and give each snooker type a lower offPeak rate below.
  offPeak: null,
  minMinutes: 1, // billed per minute, no minimum charge
  types: {
    // Snooker: one price for the table per hour, split between players.
    Medium:   { category: "snooker", mode: "table", peak: 200, offPeak: 200, maxPlayers: 8 },
    Standard: { category: "snooker", mode: "table", peak: 250, offPeak: 250, maxPlayers: 8 },

    // PlayStation: price per person per hour. multiRate applies when 2+ play.
    PS2: { category: "playstation", mode: "person", rate: 50,  multiRate: 30,  maxPlayers: 4 },
    PS3: { category: "playstation", mode: "person", rate: 60,  multiRate: 60,  maxPlayers: 4 }, // PLACEHOLDER: set your real PS3 rate
    PS4: { category: "playstation", mode: "person", rate: 80,  multiRate: 80,  maxPlayers: 4 },
    PS5: { category: "playstation", mode: "person", rate: 100, multiRate: 100, maxPlayers: 4 }
  }
};

// Add-ons the admin can put on a session bill. Prices are examples: edit them.
export const EXTRAS = [
  { name: "Cold drink", price: 20 },
  { name: "Tea / Coffee", price: 15 },
  { name: "Water bottle", price: 10 },
  { name: "Snacks", price: 30 },
  { name: "Cue chalk", price: 10 }
];

export const TYPE_NAMES = Object.keys(PRICING.types);

const hourFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "numeric", hourCycle: "h23", timeZone: PRICING.timeZone
});

export const isOffPeak = date => {
  if (!PRICING.offPeak) return false;
  const hour = Number(hourFormat.format(date));
  return hour >= PRICING.offPeak.startHour && hour < PRICING.offPeak.endHour;
};

// Hourly rate stored on the table record itself.
export const tableRates = type => {
  const t = PRICING.types[type];
  return t.mode === "table"
    ? { hourlyRate: t.peak, offPeakRate: t.offPeak }
    : { hourlyRate: t.rate, offPeakRate: t.rate };
};

// Rates frozen onto a booking, so later price changes never alter old bills.
export const ratesFor = (type, players = 1) => {
  const t = PRICING.types[type];
  if (t.mode === "table") {
    return { hourlyRate: t.peak, offPeakRate: t.offPeak, ratePerPerson: undefined };
  }
  const perPerson = players >= 2 ? t.multiRate : t.rate;
  return {
    hourlyRate: perPerson * players,
    offPeakRate: perPerson * players,
    ratePerPerson: perPerson
  };
};

// "Today" and "this month" in the club's time zone, not the server's.
const ymd = date =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: PRICING.timeZone, year: "numeric", month: "2-digit", day: "2-digit"
  }).format(date);

export const dayStart = (date = new Date()) =>
  new Date(`${ymd(date)}T00:00:00${PRICING.utcOffset}`);

export const monthStart = (date = new Date()) =>
  new Date(`${ymd(date).slice(0, 7)}-01T00:00:00${PRICING.utcOffset}`);