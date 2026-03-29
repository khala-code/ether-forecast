const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");
const { spawn } = require("child_process");
const Astronomy = require("astronomy-engine");
const { Origin, Horoscope } = require("circular-natal-horoscope-js");

const PORT = Number(process.env.PORT) || 3021;
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

const PLANETS = ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"];

const SIGNS = [
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
  "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"
];

/* ── Birth Data Parsing ──────────────────────── */

function parseBirthParams(url) {
  const p = url.searchParams;
  if (!p.has("birthDate")) return null;
  const [year, month, day] = p.get("birthDate").split("-").map(Number);
  const [hour, minute] = (p.get("birthTime") || "12:00").split(":").map(Number);
  return {
    year, month, date: day,
    hour: hour || 12, minute: minute || 0,
    latitude: Number(p.get("lat")) || 0,
    longitude: Number(p.get("lng")) || 0,
    city: p.get("city") || "Unknown",
    houseSystem: "placidus", zodiac: "tropical"
  };
}

function configFromBody(profile) {
  if (!profile || !profile.birthDate) return null;
  const [y, m, d] = profile.birthDate.split("-").map(Number);
  const [hr, mn] = (profile.birthTime || "12:00").split(":").map(Number);
  return {
    year: y, month: m, date: d,
    hour: hr || 12, minute: mn || 0,
    latitude: Number(profile.lat) || 0,
    longitude: Number(profile.lng) || 0,
    city: profile.city || "Unknown",
    houseSystem: "placidus", zodiac: "tropical"
  };
}

function getConfig(url) {
  return parseBirthParams(url);
}

function requireConfig(res, config) {
  if (!config) {
    sendJson(res, 200, { error: "no_profile", message: "Set up your birth data first." });
    return false;
  }
  return true;
}

/* ── Numerology ──────────────────────────────── */

function reduceToSingleDigit(n) {
  while (n > 9 && n !== 11 && n !== 22 && n !== 33) {
    n = String(n).split("").reduce((s, d) => s + Number(d), 0);
  }
  return n;
}

const NUMEROLOGY_MEANINGS = {
  1: { theme: "New Beginnings", energy: "Initiative, independence, leadership. Start something. Take the first step. Trust the instinct to move.", good: "Starting projects, solo decisions, courage" },
  2: { theme: "Partnership", energy: "Patience, diplomacy, sensitivity. Listen more than you speak. Collaborate. Let things develop at their own pace.", good: "Collaboration, nurturing, details" },
  3: { theme: "Expression", energy: "Creativity, joy, social connection. Your voice carries today. Write, share, make something. Don't overthink it.", good: "Writing, art, socializing, play" },
  4: { theme: "Foundation", energy: "Structure, discipline, practical work. Build the container. Organize. Show up for the necessary.", good: "Planning, organizing, physical work, routines" },
  5: { theme: "Change", energy: "Movement, freedom, the unexpected. Flexibility wins today. Something better might show up if you don't cling to the plan.", good: "Travel, new experiences, adaptability" },
  6: { theme: "Nurture", energy: "Home, responsibility, care. Tend to what matters. Heal something. Be of service without losing yourself.", good: "Home, family, healing, aesthetics" },
  7: { theme: "Reflection", energy: "Solitude, analysis, inner work. Go inward. Research. Meditate. Your best insights come alone today.", good: "Research, meditation, study, spiritual practice" },
  8: { theme: "Power", energy: "Authority, abundance, manifestation. Think bigger. Make the decision. Step into your authority.", good: "Business, money moves, strategy, ambition" },
  9: { theme: "Completion", energy: "Release, wisdom, generosity. Let something go. Finish what's lingering. Compassion over control.", good: "Endings, forgiveness, big-picture thinking" },
  11: { theme: "Illumination", energy: "Spiritual insight, heightened intuition, visionary thinking. Pay attention to what flashes through your mind uninvited.", good: "Intuitive work, teaching, channeling" },
  22: { theme: "Master Builder", energy: "Large-scale creation, turning vision into structure. Dream practically. Build something that outlasts the mood.", good: "Big projects, infrastructure, manifesting" },
  33: { theme: "Master Teacher", energy: "Healing through compassion, uplifting others, selfless service. The highest vibration of care.", good: "Teaching, healing, creative devotion" }
};

function getDailyNumerology(config) {
  const now = new Date();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const y = now.getFullYear();

  const universalDay = reduceToSingleDigit(m + d + reduceToSingleDigit(y));
  const birthMonth = config.month;
  const birthDay = config.date;
  const personalYear = reduceToSingleDigit(reduceToSingleDigit(birthMonth) + reduceToSingleDigit(birthDay) + reduceToSingleDigit(y));
  const personalDay = reduceToSingleDigit(personalYear + m + d);

  return {
    personalDay, personalYear, universalDay,
    personalDayMeaning: NUMEROLOGY_MEANINGS[personalDay] || NUMEROLOGY_MEANINGS[reduceToSingleDigit(personalDay)],
    universalDayMeaning: NUMEROLOGY_MEANINGS[universalDay] || NUMEROLOGY_MEANINGS[reduceToSingleDigit(universalDay)]
  };
}

/* ── Destiny Matrix Calculation ──────────────── */

function reduceTo22(n) {
  if (n <= 0) return 1;
  if (n <= 22) return n;
  // Sum digits until <= 22
  while (n > 22) {
    n = String(n).split("").reduce((s, d) => s + Number(d), 0);
  }
  return n || 1;
}

function calculateDestinyMatrix(birthDate) {
  const [year, month, day] = birthDate.split("-").map(Number);

  const A = reduceTo22(day);               // Top - Talents / Conscious
  const B = reduceTo22(month);             // Right - Purpose
  const C = reduceTo22(                     // Bottom - Karmic Tail
    String(year).split("").reduce((s, d) => s + Number(d), 0)
  );
  const D = reduceTo22(A + B + C);         // Left - Outer Self
  const center = reduceTo22(A + B + C + D); // Center - Core

  // Corners (diagonals between cardinal points)
  const TL = reduceTo22(A + D);  // top-left
  const TR = reduceTo22(A + B);  // top-right
  const BL = reduceTo22(C + D);  // bottom-left
  const BR = reduceTo22(B + C);  // bottom-right

  // Edge midpoints
  const topLeft = reduceTo22(A + TL);
  const topRight = reduceTo22(A + TR);
  const rightTop = reduceTo22(B + TR);
  const rightBottom = reduceTo22(B + BR);
  const leftTop = reduceTo22(D + TL);
  const leftBottom = reduceTo22(D + BL);
  const bottomRight = reduceTo22(C + BR);
  const bottomLeft = reduceTo22(C + BL);

  // Inner ring (between center and cardinal)
  const innerTop = reduceTo22(center + A);
  const innerRight = reduceTo22(center + B);
  const innerBottom = reduceTo22(center + C);
  const innerLeft = reduceTo22(center + D);

  // Life path
  const lifePath = reduceToSingleDigit(
    String(year).split("").reduce((s, d) => s + Number(d), 0) + month + day
  );

  // Current age cycle (personal year arcana)
  const age = new Date().getFullYear() - year;
  const currentCycleArcana = reduceTo22(age);

  return {
    center, A, B, C, D,
    TL, TR, BL, BR,
    edges: { topLeft, topRight, rightTop, rightBottom, leftTop, leftBottom, bottomRight, bottomLeft },
    inner: { top: innerTop, right: innerRight, bottom: innerBottom, left: innerLeft },
    lifePath, currentCycleArcana, currentAge: age,
    birthDate
  };
}

/* ── Aspect Calculation ──────────────────────── */

function angleDifference(a, b) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

const TRANSIT_ENERGY = {
  Sun: "identity and conscious direction",
  Moon: "emotional currents and instinctive needs",
  Mercury: "thinking, communication, and mental clarity",
  Venus: "love, beauty, pleasure, and connection",
  Mars: "drive, desire, and physical energy",
  Jupiter: "growth, faith, and expansion",
  Saturn: "discipline, structure, and accountability",
  Uranus: "sudden insight, disruption, and liberation",
  Neptune: "dreams, intuition, and spiritual openness",
  Pluto: "deep transformation and power"
};

const NATAL_THEME = {
  Sun: "your core identity and life force",
  Moon: "your emotional body and deepest comfort needs",
  Mercury: "your mind and how you process the world",
  Venus: "your heart, aesthetics, and sense of pleasure",
  Mars: "your drive, courage, and physical vitality",
  Jupiter: "your sense of meaning and where you seek growth",
  Saturn: "your structures, boundaries, and long-term commitments",
  Uranus: "your need for freedom and unconventional expression",
  Neptune: "your imagination, spiritual life, and idealism",
  Pluto: "your relationship with power, depth, and regeneration"
};

const ASPECT_DYNAMICS = {
  Conjunction: { verb: "activating", tone: "intense and focused", feel: "This amplifies the energy like a spotlight — concentrated, undeniable." },
  Opposition: { verb: "opposing", tone: "tense but illuminating", feel: "Something asks to be seen from the other side. The tension itself is the teacher." },
  Trine: { verb: "harmonizing with", tone: "easy and flowing", feel: "A green light. The energy moves without friction — use it before it passes." },
  Square: { verb: "challenging", tone: "frictional and demanding", feel: "Something needs to shift. The discomfort is pointing somewhere real." },
  Sextile: { verb: "gently supporting", tone: "an open door", feel: "The opportunity is there if you reach for it." }
};

function generateAspectReading(transitBody, transitSign, natalBody, natalSign, aspect, orb) {
  const tEnergy = TRANSIT_ENERGY[transitBody] || transitBody;
  const nTheme = NATAL_THEME[natalBody] || natalBody;
  const dynamics = ASPECT_DYNAMICS[aspect];
  const tight = orb < 2;
  let reading = `Transit ${transitBody} in ${transitSign} is ${dynamics.verb} your natal ${natalBody} in ${natalSign}. `;
  reading += `The energy around ${tEnergy} meets ${nTheme} — ${dynamics.tone}. `;
  if (tight) reading += `This one is tight at ${orb}°, so you'll feel it. `;
  reading += dynamics.feel;
  return reading;
}

/* ── Sky Events ──────────────────────────────── */

const METEOR_SHOWERS = [
  { name: "Quadrantids", peak: "01-03", end: "01-04", rate: "up to 120/hr" },
  { name: "Lyrids", peak: "04-22", end: "04-23", rate: "up to 18/hr" },
  { name: "Eta Aquariids", peak: "05-06", end: "05-07", rate: "up to 50/hr" },
  { name: "Delta Aquariids", peak: "07-30", end: "07-31", rate: "up to 25/hr" },
  { name: "Perseids", peak: "08-12", end: "08-13", rate: "up to 100/hr" },
  { name: "Draconids", peak: "10-08", end: "10-09", rate: "up to 10/hr" },
  { name: "Orionids", peak: "10-21", end: "10-22", rate: "up to 20/hr" },
  { name: "Leonids", peak: "11-17", end: "11-18", rate: "up to 15/hr" },
  { name: "Geminids", peak: "12-14", end: "12-15", rate: "up to 150/hr" },
  { name: "Ursids", peak: "12-22", end: "12-23", rate: "up to 10/hr" }
];

function getSkyEvents(now) {
  const events = [];
  const year = now.getFullYear();
  const today = now.toISOString().slice(5, 10); // MM-DD
  const msPerDay = 86400000;

  // Eclipses (next 365 days)
  try {
    const le = Astronomy.SearchLunarEclipse(now);
    if (le && le.peak.date - now < 365 * msPerDay) {
      const daysAway = Math.ceil((le.peak.date - now) / msPerDay);
      const kindLabel = le.kind === "total" ? "Total Lunar Eclipse" : le.kind === "partial" ? "Partial Lunar Eclipse" : "Penumbral Lunar Eclipse";
      events.push({ type: "eclipse", name: kindLabel, date: le.peak.date.toISOString().slice(0, 10), daysAway });
    }
  } catch {}

  try {
    const se = Astronomy.SearchGlobalSolarEclipse(now);
    if (se && se.peak.date - now < 365 * msPerDay) {
      const daysAway = Math.ceil((se.peak.date - now) / msPerDay);
      const kindLabel = se.kind === "total" ? "Total Solar Eclipse" : se.kind === "annular" ? "Annular Solar Eclipse" : "Partial Solar Eclipse";
      events.push({ type: "eclipse", name: kindLabel, date: se.peak.date.toISOString().slice(0, 10), daysAway });
    }
  } catch {}

  // Meteor showers — show if within 30 days
  for (const shower of METEOR_SHOWERS) {
    const peakDate = new Date(`${year}-${shower.peak}T00:00:00`);
    // If peak is past, check next year
    if (peakDate < now) peakDate.setFullYear(year + 1);
    const daysAway = Math.ceil((peakDate - now) / msPerDay);
    if (daysAway <= 30) {
      events.push({ type: "meteor", name: `${shower.name} meteor shower`, date: peakDate.toISOString().slice(0, 10), daysAway, note: shower.rate });
    }
  }

  // Solstices & Equinoxes (next occurrence)
  try {
    const seasons = Astronomy.Seasons(year);
    const seasonEvents = [
      { name: "Vernal Equinox", date: seasons.mar_equinox.date },
      { name: "Summer Solstice", date: seasons.jun_solstice.date },
      { name: "Autumnal Equinox", date: seasons.sep_equinox.date },
      { name: "Winter Solstice", date: seasons.dec_solstice.date }
    ];
    // Also check next year's vernal equinox
    const nextSeasons = Astronomy.Seasons(year + 1);
    seasonEvents.push({ name: "Vernal Equinox", date: nextSeasons.mar_equinox.date });

    for (const s of seasonEvents) {
      const daysAway = Math.ceil((s.date - now) / msPerDay);
      if (daysAway > 0 && daysAway <= 45) {
        events.push({ type: "season", name: s.name, date: s.date.toISOString().slice(0, 10), daysAway });
      }
    }
  } catch {}

  events.sort((a, b) => a.daysAway - b.daysAway);
  return events;
}

/* ── Retrograde Detection ────────────────────── */

function getRetrogrades(now) {
  const retrogrades = [];
  const later = new Date(now.getTime() + 86400000);
  const RETRO_PLANETS = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"];
  const obs = new Astronomy.Observer(0, 0, 0);

  for (const body of RETRO_PLANETS) {
    // Must use GEOCENTRIC longitude (apparent from Earth) not heliocentric
    const eq1 = Astronomy.Equator(body, now, obs, true, true);
    const ec1 = Astronomy.Ecliptic(eq1.vec);
    const eq2 = Astronomy.Equator(body, later, obs, true, true);
    const ec2 = Astronomy.Ecliptic(eq2.vec);

    let diff = ec2.elon - ec1.elon;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;

    if (diff < 0) {
      const { sign, degree } = zodiacFromLongitude(ec1.elon);
      retrogrades.push({ body, sign, degree });
    }
  }
  return retrogrades;
}

/* ── Transit Snapshot ────────────────────────── */

function zodiacFromLongitude(longitude) {
  const normalized = ((longitude % 360) + 360) % 360;
  const signIndex = Math.floor(normalized / 30);
  return { sign: SIGNS[signIndex], degree: Number((normalized % 30).toFixed(1)), longitude: Number(normalized.toFixed(2)) };
}

function getPlanetLongitude(body, date) {
  // Sun's geocentric ecliptic longitude
  if (body === "Sun") return Astronomy.SunPosition(date).elon;
  // All other planets: use GEOCENTRIC ecliptic longitude (apparent from Earth)
  // EclipticLongitude() returns heliocentric which is wrong for astrology
  const obs = new Astronomy.Observer(0, 0, 0);
  const eq = Astronomy.Equator(body, date, obs, true, true);
  const ec = Astronomy.Ecliptic(eq.vec);
  return ec.elon;
}

function getTransitSnapshot() {
  const now = new Date();
  const transits = PLANETS.map((body) => ({ body, ...zodiacFromLongitude(getPlanetLongitude(body, now)) }));
  const moonPhaseDegrees = Astronomy.MoonPhase(now);
  const moonPhaseLabel =
    moonPhaseDegrees < 45 ? "New Moon" :
    moonPhaseDegrees < 90 ? "Waxing Crescent" :
    moonPhaseDegrees < 135 ? "First Quarter" :
    moonPhaseDegrees < 180 ? "Waxing Gibbous" :
    moonPhaseDegrees < 225 ? "Full Moon" :
    moonPhaseDegrees < 270 ? "Waning Gibbous" :
    moonPhaseDegrees < 315 ? "Last Quarter" : "Waning Crescent";
  // Next full & new moon
  const nextFull = Astronomy.SearchMoonPhase(180, now, 40);
  const nextNew = Astronomy.SearchMoonPhase(0, now, 40);
  const daysToFull = Math.ceil((nextFull.date - now) / (1000 * 60 * 60 * 24));
  const daysToNew = Math.ceil((nextNew.date - now) / (1000 * 60 * 60 * 24));

  // Full moon name based on month
  const fullMoonMonth = nextFull.date.getMonth();
  const MOON_NAMES = [
    "Wolf Moon", "Snow Moon", "Worm Moon", "Pink Moon", "Flower Moon", "Strawberry Moon",
    "Buck Moon", "Sturgeon Moon", "Harvest Moon", "Hunter's Moon", "Beaver Moon", "Cold Moon"
  ];

  // Supermoon check: full moon within 2 days of perigee, and perigee < 360,000 km
  let isSupermoon = false;
  let supermoonNote = null;
  try {
    let apsis = Astronomy.SearchLunarApsis(new Date(nextFull.date.getTime() - 15 * 86400000));
    for (let i = 0; i < 4; i++) {
      if (apsis.kind === 0 && apsis.dist_km < 360000) {
        const daysBetween = Math.abs((apsis.time.date - nextFull.date) / 86400000);
        if (daysBetween < 2) { isSupermoon = true; break; }
      }
      apsis = Astronomy.NextLunarApsis(apsis);
    }
  } catch {}
  if (isSupermoon) supermoonNote = "Supermoon";

  // Micro moon check: full moon near apogee > 404,000 km
  let isMicromoon = false;
  try {
    let apsis = Astronomy.SearchLunarApsis(new Date(nextFull.date.getTime() - 15 * 86400000));
    for (let i = 0; i < 4; i++) {
      if (apsis.kind === 1 && apsis.dist_km > 404000) {
        const daysBetween = Math.abs((apsis.time.date - nextFull.date) / 86400000);
        if (daysBetween < 2) { isMicromoon = true; break; }
      }
      apsis = Astronomy.NextLunarApsis(apsis);
    }
  } catch {}
  if (isMicromoon && !isSupermoon) supermoonNote = "Micro Moon";

  return {
    updatedAt: now.toISOString(), moonPhase: moonPhaseLabel, transits,
    nextFullMoon: {
      date: nextFull.date.toISOString().slice(0, 10),
      daysAway: daysToFull,
      name: MOON_NAMES[fullMoonMonth],
      note: supermoonNote
    },
    nextNewMoon: { date: nextNew.date.toISOString().slice(0, 10), daysAway: daysToNew },
    skyEvents: getSkyEvents(now),
    retrogrades: getRetrogrades(now)
  };
}

/* ── Natal Chart Snapshot ────────────────────── */

function formatArc(arc) {
  // Convert to sign-relative degree (0-29° within the sign)
  const totalDegrees = arc.degrees;
  const signDegree = totalDegrees % 30;
  return `${signDegree}° ${arc.minutes}'`;
}

function getNatalChartSnapshot(config) {
  const origin = new Origin({
    year: config.year, month: config.month - 1, date: config.date,
    hour: config.hour, minute: config.minute,
    latitude: config.latitude, longitude: config.longitude
  });
  const chart = new Horoscope({
    origin, houseSystem: config.houseSystem || "placidus",
    zodiac: config.zodiac || "tropical",
    aspectPoints: ["bodies", "points", "angles"],
    aspectWithPoints: ["bodies", "points", "angles"],
    aspectTypes: ["major"], language: "en"
  });

  const majorBodies = chart.CelestialBodies.all.map((body) => ({
    key: body.key, label: body.label, sign: body.Sign.label,
    house: body.House ? body.House.id : null, degree: formatArc(body.ChartPosition.Ecliptic.ArcDegrees)
  }));

  const chartPoints = [
    { label: "Ascendant", sign: chart.Ascendant.Sign.label, degree: formatArc(chart.Ascendant.ChartPosition.Ecliptic.ArcDegrees) },
    { label: "Midheaven", sign: chart.Midheaven.Sign.label, degree: formatArc(chart.Midheaven.ChartPosition.Ecliptic.ArcDegrees) }
  ];

  const aspects = chart.Aspects.all
    .filter((a) => a.aspectLevel === "major")
    .sort((a, b) => a.orb - b.orb)
    .slice(0, 8)
    .map((a) => ({ from: a.point1Label, type: a.label, to: a.point2Label, orb: Number(a.orb.toFixed(2)) }));

  const wheelPlanets = chart.CelestialBodies.all.map((body) => ({
    label: body.label, angle: body.ChartPosition.Ecliptic.DecimalDegrees
  }));

  const houseCusps = chart.Houses.map((house) => ({
    id: house.id, angle: house.ChartPosition.StartPosition.Ecliptic.DecimalDegrees
  }));

  const birthDisplay = new Date(config.year, config.month - 1, config.date)
    .toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const timeDisplay = `${config.hour % 12 || 12}:${String(config.minute).padStart(2, "0")} ${config.hour >= 12 ? "PM" : "AM"}`;

  return {
    birth: { date: birthDisplay, time: timeDisplay, place: config.city },
    bigThree: {
      sun: majorBodies.find((b) => b.key === "sun"),
      moon: majorBodies.find((b) => b.key === "moon"),
      rising: { label: "Ascendant", sign: chart.Ascendant.Sign.label, house: 1, degree: formatArc(chart.Ascendant.ChartPosition.Ecliptic.ArcDegrees) }
    },
    points: chartPoints, bodies: majorBodies, aspects,
    wheel: { planets: wheelPlanets, houses: houseCusps },
    // These are generated by Claude on demand, not hardcoded
    chartReading: null,
    deepDives: null
  };
}

/* ── Vedic Chart ─────────────────────────────── */

function getVedicChartSnapshot(config) {
  const origin = new Origin({
    year: config.year, month: config.month - 1, date: config.date,
    hour: config.hour, minute: config.minute,
    latitude: config.latitude, longitude: config.longitude
  });
  const chart = new Horoscope({
    origin, houseSystem: config.houseSystem || "placidus", zodiac: "sidereal",
    aspectPoints: ["bodies", "angles"], aspectWithPoints: ["bodies", "angles"],
    aspectTypes: ["major"], language: "en"
  });
  const bodies = chart.CelestialBodies.all.map((body) => ({
    label: body.label, sign: body.Sign.label, house: body.House ? body.House.id : null,
    degree: formatArc(body.ChartPosition.Ecliptic.ArcDegrees)
  }));
  return {
    zodiac: "Sidereal",
    bigThree: {
      sun: bodies.find((b) => b.label === "Sun"),
      moon: bodies.find((b) => b.label === "Moon"),
      rising: { label: "Ascendant", sign: chart.Ascendant.Sign.label, house: 1, degree: formatArc(chart.Ascendant.ChartPosition.Ecliptic.ArcDegrees) }
    },
    bodies: bodies.slice(0, 10)
  };
}

/* ── Galactic Center & Star Systems ───────────── */

// Individual fixed stars for the galactic connection table
const FIXED_STARS = [
  // Constellation groupings with primary star longitudes
  { constellation: "Andromeda", stars: [{ name: "Mirach", longitude: 30.4 }, { name: "Almach", longitude: 44.0 }] },
  { constellation: "Bootes", stars: [{ name: "Arcturus", longitude: 204.2 }] },
  { constellation: "Canis Minor", stars: [{ name: "Procyon", longitude: 115.7 }] },
  { constellation: "Canis Major", stars: [{ name: "Sirius", longitude: 104.1 }] },
  { constellation: "Centaurus", stars: [{ name: "Alpha Centauri", longitude: 239.7 }, { name: "Hadar", longitude: 233.8 }] },
  { constellation: "Galactic", stars: [{ name: "Galactic Center", longitude: 266.4 }] },
  { constellation: "Lyra", stars: [{ name: "Vega", longitude: 285.3 }] },
  { constellation: "Orion", stars: [{ name: "Betelgeuse", longitude: 88.8 }, { name: "Rigel", longitude: 77.0 }, { name: "Bellatrix", longitude: 81.0 }] },
  { constellation: "Pleiades", stars: [{ name: "Alcyone", longitude: 60.0 }] },
  { constellation: "Virgo", stars: [{ name: "Spica", longitude: 203.8 }, { name: "Vindemiatrix", longitude: 190.0 }] },
  { constellation: "Piscis Austrinus", stars: [{ name: "Fomalhaut", longitude: 334.0 }] },
  { constellation: "Leo", stars: [{ name: "Regulus", longitude: 150.0 }] },
  { constellation: "Scorpius", stars: [{ name: "Antares", longitude: 249.8 }] },
  { constellation: "Taurus", stars: [{ name: "Aldebaran", longitude: 69.8 }] },
  { constellation: "Aquila", stars: [{ name: "Altair", longitude: 301.8 }] },
  { constellation: "Cygnus", stars: [{ name: "Deneb", longitude: 335.3 }] },
  { constellation: "Ursa Major", stars: [{ name: "Dubhe", longitude: 135.2 }] },
  { constellation: "Draco", stars: [{ name: "Thuban", longitude: 127.5 }] },
  { constellation: "Cassiopeia", stars: [{ name: "Schedar", longitude: 37.5 }] },
  { constellation: "Perseus", stars: [{ name: "Algol", longitude: 56.2 }] }
];

const CONSTELLATION_LORE = {
  "Andromeda": "Freedom, sovereignty, creative vision, multidimensional artistry.",
  "Bootes": "The Guardian. Future technology, healing architecture, bridge-building.",
  "Canis Minor": "The Loyal Companion. Devotion, service, emotional intelligence.",
  "Canis Major": "Sirius lineage. Ancient Egypt, Isis mysteries, advanced technology, water codes.",
  "Centaurus": "The Centaur. Grounded cosmic wisdom, bridge between worlds, practical spirituality.",
  "Galactic": "Galactic Center. Source signal, cosmic downloads, connection to central sun consciousness.",
  "Lyra": "The Harp. Original humanoid seed. Music, frequency, ancient memory, the first home.",
  "Orion": "The Hunter. Duality, warrior energy, light/dark integration, cosmic battle scars.",
  "Pleiades": "The Seven Sisters. Healing, compassion, sensitivity, emotional telepathy.",
  "Virgo": "The Priestess. Sacred service, harvest wisdom, earth-body connection.",
  "Piscis Austrinus": "The Southern Fish. Mysticism, idealism, dreams made manifest. Royal star Fomalhaut.",
  "Leo": "The Lion. Royal star Regulus. Leadership, courage, karmic tests of power.",
  "Scorpius": "The Scorpion. Antares, rival of Mars. Raw power, transformation through fire.",
  "Taurus": "The Bull. Aldebaran, Eye of the Bull. Integrity, truth-telling, moral courage.",
  "Aquila": "The Eagle. Ascension, vision from above, spiritual flight.",
  "Cygnus": "The Swan. Cosmic gateway, higher consciousness, transmutation.",
  "Ursa Major": "The Great Bear. Protection, shamanic power, ancestral guidance.",
  "Draco": "The Dragon. Ancient knowledge, kundalini, guardian of cosmic secrets.",
  "Cassiopeia": "The Queen. Sovereignty, divine feminine power, star throne.",
  "Perseus": "The Hero. Algol — the demon star. Shadow integration, fierce protection."
};

const ORB_CONJUNCT = 5;
const ORB_OPPOSITE = 5;

function getGalacticSnapshot(config) {
  const natal = getNatalChartSnapshot(config);

  // Build the table: for each planet, find conjunct and opposite constellation connections
  const planetTable = natal.bodies.filter(b => b.label !== "Sirius").map(body => {
    const planetAngle = natal.wheel.planets.find(p => p.label === body.label)?.angle;
    if (planetAngle === undefined) return null;

    const conjunct = [];
    const opposite = [];

    for (const group of FIXED_STARS) {
      for (const star of group.stars) {
        const diff = angleDifference(planetAngle, star.longitude);
        if (diff <= ORB_CONJUNCT) {
          conjunct.push({ constellation: group.constellation, star: star.name, orb: Number(diff.toFixed(1)) });
        }
        if (Math.abs(diff - 180) <= ORB_OPPOSITE) {
          opposite.push({ constellation: group.constellation, star: star.name, orb: Number(Math.abs(diff - 180).toFixed(1)) });
        }
      }
    }

    // Deduplicate by constellation (keep tightest orb)
    const dedup = (arr) => {
      const map = {};
      for (const c of arr) {
        if (!map[c.constellation] || c.orb < map[c.constellation].orb) map[c.constellation] = c;
      }
      return Object.values(map).sort((a, b) => a.orb - b.orb);
    };

    return {
      planet: body.label,
      sign: body.sign,
      degree: body.degree,
      house: body.house,
      conjunct: dedup(conjunct),
      opposite: dedup(opposite)
    };
  }).filter(Boolean);

  // Summary: which constellations appear most across all connections
  const constellationCount = {};
  for (const row of planetTable) {
    for (const c of [...row.conjunct, ...row.opposite]) {
      constellationCount[c.constellation] = (constellationCount[c.constellation] || 0) + 1;
    }
  }
  const topConstellations = Object.entries(constellationCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count, lore: CONSTELLATION_LORE[name] || "" }));

  return {
    galacticCenter: { sign: "Sagittarius", degree: "26° 24'" },
    planetTable,
    topConstellations,
    interpretation: null
  };
}

/* ── Daily Reading ───────────────────────────── */

async function getDailyReadingSnapshot(config) {
  const now = new Date();
  const transits = getTransitSnapshot();
  const natal = getNatalChartSnapshot(config);

  const MAJOR_BODIES = new Set(PLANETS);
  const natalPositions = {};
  natal.wheel.planets.forEach(p => { if (MAJOR_BODIES.has(p.label)) natalPositions[p.label] = p.angle; });
  const natalSigns = {};
  natal.bodies.forEach(b => { if (MAJOR_BODIES.has(b.label)) natalSigns[b.label] = b.sign; });

  const ASPECT_DEFS = [
    { name: "Conjunction", angle: 0, orb: 8 }, { name: "Opposition", angle: 180, orb: 8 },
    { name: "Trine", angle: 120, orb: 7 }, { name: "Square", angle: 90, orb: 7 },
    { name: "Sextile", angle: 60, orb: 5 }
  ];

  const activeAspects = [];
  for (const transit of transits.transits) {
    for (const [natalName, natalLong] of Object.entries(natalPositions)) {
      if (transit.body === natalName) continue;
      const diff = angleDifference(transit.longitude, natalLong);
      for (const aspect of ASPECT_DEFS) {
        const orb = Math.abs(diff - aspect.angle);
        if (orb <= aspect.orb) {
          activeAspects.push({
            transit: transit.body, transitSign: transit.sign,
            natal: natalName, natalSign: natalSigns[natalName] || "",
            aspect: aspect.name, orb: Number(orb.toFixed(1)),
            intensity: Number((1 - orb / aspect.orb).toFixed(2)),
            reading: generateAspectReading(transit.body, transit.sign, natalName, natalSigns[natalName] || "", aspect.name, Number(orb.toFixed(1)))
          });
        }
      }
    }
  }

  activeAspects.sort((a, b) => b.intensity - a.intensity);
  const topAspects = activeAspects.slice(0, 6);

  // Formulaic fallback
  let headline = "Quiet sky today — rest and integrate.";
  if (topAspects.length > 0) {
    const top = topAspects[0];
    headline = `${top.transit} ${top.aspect.toLowerCase()}s your ${top.natal} — ${ASPECT_DYNAMICS[top.aspect].tone}.`;
  }
  // Try AI-generated headline (cached per day)
  const aiHeadline = await getDailyHeadline(config);
  if (aiHeadline) headline = aiHeadline;

  const moonTransit = transits.transits.find(t => t.body === "Moon");

  return {
    date: now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }),
    headline,
    moonSign: moonTransit ? moonTransit.sign : "Unknown",
    moonDegree: moonTransit ? moonTransit.degree : 0,
    moonPhase: transits.moonPhase,
    nextFullMoon: transits.nextFullMoon,
    nextNewMoon: transits.nextNewMoon,
    skyEvents: transits.skyEvents,
    retrogrades: transits.retrogrades,
    aspects: topAspects,
    transits: transits.transits,
    numerology: getDailyNumerology(config)
  };
}

/* ── Annual Forecast (skeleton) ──────────────── */

function getAnnualForecastSkeleton(config) {
  const transits = getTransitSnapshot();
  const natal = getNatalChartSnapshot(config);
  const byBody = Object.fromEntries(transits.transits.map((b) => [b.body, b]));
  const year = new Date().getFullYear();

  return {
    year,
    basedOn: {
      natal: `${natal.bigThree.sun.sign} Sun, ${natal.bigThree.moon.sign} Moon, ${natal.bigThree.rising.sign} Rising`,
      currentSky: `Sun in ${byBody.Sun.sign}, Jupiter in ${byBody.Jupiter.sign}, Saturn in ${byBody.Saturn.sign}`
    },
    // All content generated by Claude on demand
    headline: null, themes: null, sections: null,
    months: null, guidance: null, windows: null
  };
}

/* ── Space Weather ───────────────────────────── */

async function fetchJson(url) {
  const response = await fetch(url, { headers: { "User-Agent": "cosmic-weather-localhost" } });
  if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.status}`);
  return response.json();
}

function kpTone(kp) {
  if (kp >= 7) return "wild";
  if (kp >= 5) return "electric";
  if (kp >= 4) return "activated";
  if (kp >= 2) return "steady";
  return "quiet";
}

function flareTone(fluxClass) {
  if (fluxClass.startsWith("X")) return "solar storm potential";
  if (fluxClass.startsWith("M")) return "charged";
  if (fluxClass.startsWith("C")) return "moderately active";
  return "soft";
}

function classifyXrayFlux(flux) {
  if (flux >= 1e-4) return "X";
  if (flux >= 1e-5) return "M";
  if (flux >= 1e-6) return "C";
  if (flux >= 1e-7) return "B";
  return "A";
}

async function getSpaceWeatherSnapshot() {
  const [kpTable, xrayTable, plasmaTable] = await Promise.all([
    fetchJson("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"),
    fetchJson("https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json"),
    fetchJson("https://services.swpc.noaa.gov/products/solar-wind/plasma-1-day.json")
  ]);
  const kpRows = kpTable.slice(1).filter((r) => r[0] && r[1]);
  const latestKp = kpRows[kpRows.length - 1];
  const xrayRows = xrayTable.filter((r) => r.energy === "0.1-0.8nm" && typeof r.flux === "number");
  const latestXray = xrayRows[xrayRows.length - 1];
  const xrayClass = classifyXrayFlux(latestXray.flux);
  const plasmaRows = plasmaTable.slice(1).filter((r) => r[0] && r[1]);
  const latestPlasma = plasmaRows[plasmaRows.length - 1];
  const solarWindSpeed = Number(latestPlasma[2]);
  const density = Number(latestPlasma[1]);
  const kpValue = Number(latestKp[1]);
  const resonanceProxy = Math.min(100, Math.round(kpValue * 14 + solarWindSpeed / 20 + (xrayClass === "X" ? 20 : xrayClass === "M" ? 12 : xrayClass === "C" ? 6 : 2)));

  // Human-readable summary — builds from all active conditions
  const bodyParts = [];
  const tips = [];
  let overallTone = "calm";

  if (kpValue >= 7) {
    bodyParts.push("Geomagnetic storm in progress (Kp " + kpValue + "). This is significant — headaches, sleep disruption, anxiety, heart palpitations, and heightened emotional intensity are all common during storms this strong.");
    tips.push("Ground yourself: bare feet on earth, magnesium, extra water, limit screen time.");
    overallTone = "stormy";
  } else if (kpValue >= 5) {
    bodyParts.push("The geomagnetic field is elevated (Kp " + kpValue + "). You might notice restless sleep, vivid dreams, emotional sensitivity, or unexplained fatigue. Heart palpitations are common.");
    tips.push("Stay hydrated and go easy on yourself. Avoid big decisions if you feel off-center.");
    overallTone = "active";
  } else if (kpValue >= 4) {
    bodyParts.push("Mildly active geomagnetic field (Kp " + kpValue + "). Some people feel subtle buzzing, mild headaches, or emotional shifts at this level.");
    tips.push("Good day for grounding practices — walk outside, breathe slowly.");
    overallTone = "unsettled";
  }

  if (solarWindSpeed > 600) {
    bodyParts.push("Solar wind is very fast at " + Math.round(solarWindSpeed) + " km/s — this alone can affect the nervous system, causing brain fog, fatigue, or feeling \"wired but tired.\"");
    if (overallTone === "calm") overallTone = "windy";
  } else if (solarWindSpeed > 500) {
    bodyParts.push("Solar wind is running above normal at " + Math.round(solarWindSpeed) + " km/s. Even without storms, fast wind can cause subtle nervous system effects — brain fog, restlessness, or low energy.");
    if (overallTone === "calm") overallTone = "breezy";
  }

  if (xrayClass === "X") {
    bodyParts.push("X-class solar flare detected — this is the strongest category. A coronal mass ejection (CME) may arrive in 1–3 days, which could trigger a geomagnetic storm. Pre-flare sensitivity is real.");
    tips.push("If you feel off before the storm arrives, trust that instinct.");
    overallTone = "stormy";
  } else if (xrayClass === "M") {
    bodyParts.push("M-class solar flare detected. The sun is moderately active — CME impacts are possible in the coming days. Some people report fatigue or emotional intensity around M-class events.");
    if (overallTone === "calm") overallTone = "active";
  }

  if (density > 20) {
    bodyParts.push("Proton density is elevated at " + density.toFixed(1) + " p/cm³, which often signals incoming solar wind pressure or a CME impact.");
  }

  if (bodyParts.length === 0) {
    bodyParts.push("The electromagnetic environment is quiet right now. Good baseline conditions for noticing your own rhythms without geomagnetic interference.");
    tips.push("Calm space weather is a good time for sensitive work, meditation, or establishing your personal baseline.");
  }

  if (tips.length > 0) bodyParts.push(tips.join(" "));
  const bodySummary = bodyParts.join("\n\n");

  // Build alert if conditions are elevated
  let alert = null;
  if (kpValue >= 7) {
    alert = { level: "severe", icon: "⚡", title: "Geomagnetic Storm", message: `Kp ${kpValue} — major geomagnetic storm in progress. Sensitive people may feel headaches, anxiety, sleep disruption, or heart palpitations. Ground yourself.` };
  } else if (kpValue >= 5) {
    alert = { level: "warning", icon: "⚡", title: "Geomagnetic Activity", message: `Kp ${kpValue} — elevated geomagnetic conditions. Watch for restless sleep, vivid dreams, or emotional sensitivity.` };
  } else if (xrayClass === "X") {
    alert = { level: "severe", icon: "☀️", title: "X-Class Solar Flare", message: `X-class flare detected. CME impact possible in 1–3 days. Pre-flare sensitivity is real — if you're feeling off, the sun may be why.` };
  } else if (xrayClass === "M") {
    alert = { level: "warning", icon: "☀️", title: "M-Class Solar Flare", message: `M-class flare detected. The sun is active — watch for fatigue, brain fog, or feeling emotionally charged.` };
  } else if (solarWindSpeed > 600) {
    alert = { level: "advisory", icon: "💨", title: "Fast Solar Wind", message: `Solar wind at ${Math.round(solarWindSpeed)} km/s. Even without storms, fast wind can affect the nervous system — brain fog, fatigue, or feeling wired.` };
  }

  return {
    updatedAt: new Date().toISOString(), kpIndex: kpValue, kpTone: kpTone(kpValue),
    solarWindSpeed, protonDensity: density, xrayClass, xrayTone: flareTone(xrayClass),
    resonanceProxy, bodySummary, alert
  };
}

/* ── Claude AI Bridge ────────────────────────── */

function callClaude(prompt) {
  return new Promise((resolve, reject) => {
    const proc = spawn("claude", ["-p", "--output-format", "text"], {
      timeout: 120000,
      env: { ...process.env, LANG: "en_US.UTF-8" }
    });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d) => { stdout += d; });
    proc.stderr.on("data", (d) => { stderr += d; });
    proc.stdin.write(prompt);
    proc.stdin.end();
    proc.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr || `claude exited with code ${code}`));
      else resolve(stdout.trim());
    });
    proc.on("error", (err) => {
      if (err.code === "ENOENT") {
        reject(new Error("Claude CLI not found. Install it with: npm install -g @anthropic-ai/claude-code && claude login"));
      } else {
        reject(err);
      }
    });
  });
}

/* ── Tarot System ────────────────────────────── */

const MAJOR_ARCANA = [
  { id: 0, name: "The Fool", image: "the-fool.jpg", zodiac: "Uranus", keywords: ["beginnings", "innocence", "leap of faith", "spontaneity"], upright: "A new chapter is opening — one that asks you to trust the unknown. Step forward without needing to see the whole path. The risk is the point.", reversed: "Fear of the unknown is keeping you stuck. You're over-planning to avoid the vulnerability of beginning. The safety you're clinging to is the real danger." },
  { id: 1, name: "The Magician", image: "the-magician.jpg", zodiac: "Mercury", keywords: ["manifestation", "willpower", "skill", "resourcefulness"], upright: "You have every tool you need — stop waiting for permission. Channel your focus and make the thing real. The gap between vision and reality is just action.", reversed: "Scattered energy, manipulation, or untapped potential. You're either trying to do everything at once or using your gifts to perform instead of create." },
  { id: 2, name: "The High Priestess", image: "the-high-preistest.jpg", zodiac: "Moon", keywords: ["intuition", "mystery", "inner knowledge", "patience"], upright: "The answer is already inside you but it needs silence to surface. Stop researching and start listening. Your subconscious knows what your conscious mind is still debating.", reversed: "You're ignoring your intuition in favor of external validation. The noise is drowning out the signal. Someone may be withholding information you need." },
  { id: 3, name: "The Empress", image: "the-empress.jpg", zodiac: "Venus", keywords: ["abundance", "nurturing", "creativity", "sensuality"], upright: "Creation wants to move through you right now — art, ideas, care, life itself. Nourish what you've planted. Beauty isn't frivolous; it's how you heal.", reversed: "You're giving everything to others and starving yourself. Creative blocks come from depletion, not lack of talent. Fill your own cup first." },
  { id: 4, name: "The Emperor", image: "the-emporer.jpg", zodiac: "Aries", keywords: ["authority", "structure", "discipline", "leadership"], upright: "Take charge. Build the container. Someone needs to make the decision and it's you. Structure isn't the enemy of freedom — it's what makes freedom sustainable.", reversed: "Rigidity, control issues, or authority being misused. You're either gripping too tight or letting someone else's rules define your world." },
  { id: 5, name: "The Hierophant", image: "the-hierophant.jpg", zodiac: "Taurus", keywords: ["tradition", "guidance", "conformity", "spiritual wisdom"], upright: "There's wisdom in the established path right now. Seek a mentor, a framework, or a tradition that holds what you're learning. You don't have to reinvent everything.", reversed: "Blind conformity or rejecting all structure out of rebellion. The institution failed you, but the lesson inside it might still be valid." },
  { id: 6, name: "The Lovers", image: "the-lovers.jpg", zodiac: "Gemini", keywords: ["choice", "union", "alignment", "values"], upright: "A meaningful choice about values, relationship, or alignment. This isn't about romance — it's about choosing what you stand for when two paths diverge.", reversed: "Misalignment. You're choosing what's comfortable over what's true. A relationship or commitment is out of sync with your actual values." },
  { id: 7, name: "The Chariot", image: "the-chariot.jpg", zodiac: "Cancer", keywords: ["determination", "willpower", "victory", "momentum"], upright: "Move forward through sheer will. The obstacles haven't disappeared — you're just stronger than them right now. Harness the tension between opposing forces and DRIVE.", reversed: "You've lost direction or you're forcing something that needs a different approach. Willpower without alignment is just aggression." },
  { id: 8, name: "Strength", image: "strength.jpg", zodiac: "Leo", keywords: ["courage", "patience", "compassion", "inner power"], upright: "Real power is gentle. You tame what's wild in you not by force but by patience and self-knowledge. The lion doesn't need to roar to be the lion.", reversed: "Self-doubt, raw anger, or trying to muscle through something that needs softness. You're either hiding your power or wielding it without care." },
  { id: 9, name: "The Hermit", image: "the-hermit.jpg", zodiac: "Virgo", keywords: ["solitude", "reflection", "inner guidance", "withdrawal"], upright: "Step back. The answers aren't in the group chat — they're in the silence. This is a necessary retreat, not a failure to connect. Your lantern lights the way for others later.", reversed: "Isolation has become avoidance. You're withdrawing out of fear rather than wisdom. Or you're refusing guidance that could genuinely help." },
  { id: 10, name: "Wheel of Fortune", image: "wheel-of-fortune.jpg", zodiac: "Jupiter", keywords: ["cycles", "destiny", "turning point", "luck"], upright: "The wheel is turning whether you're ready or not. Fate, luck, and timing are converging. This is bigger than your plan — let the momentum carry you.", reversed: "Resisting an inevitable change or feeling stuck in a bad cycle. The wheel turns for everyone — your turn is coming, but you might need to let go of what's holding it." },
  { id: 11, name: "Justice", image: "justice.jpg", zodiac: "Libra", keywords: ["truth", "fairness", "accountability", "clarity"], upright: "Truth cuts clean today. What's fair will become clear. Take responsibility for your part and let others take theirs. The scales are balancing.", reversed: "Dishonesty, avoidance of accountability, or a situation where justice isn't being served. Something is being rationalized that shouldn't be." },
  { id: 12, name: "The Hanged Man", image: "hanged-man.jpg", zodiac: "Neptune", keywords: ["surrender", "new perspective", "pause", "letting go"], upright: "Stop fighting the suspension. You're not stuck — you're being shown something you can only see from this angle. Surrender isn't giving up. It's giving in to a larger timing.", reversed: "Stalling, martyrdom, or refusing to see what the pause is trying to show you. You're either resisting the lesson or performing sacrifice for attention." },
  { id: 13, name: "Death", image: "death.jpg", zodiac: "Scorpio", keywords: ["transformation", "ending", "release", "rebirth"], upright: "Something is ending and it needs to. This isn't loss — it's composting. What dies here feeds what grows next. Let the old version go. The new one is waiting.", reversed: "Clinging to what's already gone. You know it's over but you're negotiating with the corpse. The resistance to ending is causing more suffering than the ending itself." },
  { id: 14, name: "Temperance", image: "temperance.jpg", zodiac: "Sagittarius", keywords: ["balance", "patience", "moderation", "alchemy"], upright: "Blend, don't force. The answer is in the middle path — not compromise, but integration. Two things that seem opposite are trying to become one thing.", reversed: "Extremes, impatience, or forcing incompatible elements together. You're swinging between all-or-nothing instead of finding the sustainable middle." },
  { id: 15, name: "The Devil", image: "the-devil.jpg", zodiac: "Capricorn", keywords: ["shadow", "attachment", "illusion", "bondage"], upright: "Look at what you're chained to — and notice the chains are loose. Addiction, pattern, relationship, belief — whatever has power over you only has it because you keep choosing it.", reversed: "Breaking free from a pattern or reclaiming power you gave away. The shadow is being faced. This is uncomfortable but it's the beginning of liberation." },
  { id: 16, name: "The Tower", image: "the-tower.jpg", zodiac: "Mars", keywords: ["upheaval", "revelation", "breakthrough", "destruction"], upright: "The structure falls. Not because you failed — because it was built on something that couldn't hold. This is violent clarity. What remains after the lightning is what was always true.", reversed: "Resisting the inevitable collapse or the destruction happening internally rather than externally. You can delay the tower but you can't prevent it." },
  { id: 17, name: "The Star", image: "the-star.jpg", zodiac: "Aquarius", keywords: ["hope", "healing", "inspiration", "renewal"], upright: "After the storm, the sky clears. You're being renewed — pour yourself back out. This is quiet hope, not dramatic rescue. Trust that you're being guided even when you can't see the hand.", reversed: "Disconnection from hope, feeling uninspired, or losing faith in the process. The star is still there — you've just stopped looking up." },
  { id: 18, name: "The Moon", image: "the-moon.jpeg", zodiac: "Pisces", keywords: ["illusion", "fear", "subconscious", "uncertainty"], upright: "Nothing is as it appears right now. Trust your instincts over your eyes. The path through the unknown is walked by feeling, not by seeing. Let the confusion be information.", reversed: "Clarity returning after a period of confusion. Fears are being released. What was hidden in the subconscious is surfacing into the light." },
  { id: 19, name: "The Sun", image: "the-sun.jpg", zodiac: "Sun", keywords: ["joy", "success", "vitality", "clarity"], upright: "Yes. This is the green light. Warmth, clarity, success, and vitality are available to you right now. Stop dimming yourself for other people's comfort. Shine.", reversed: "Dimmed joy, temporary setback, or inner child needs attention. The sun is behind clouds but it hasn't gone anywhere. Find what's blocking the light." },
  { id: 20, name: "Judgement", image: "judgement.jpg", zodiac: "Pluto", keywords: ["awakening", "calling", "reckoning", "rebirth"], upright: "The call is coming from inside the house. This is your awakening — a reckoning with who you've been and who you're becoming. Answer honestly. The trumpet doesn't blow twice.", reversed: "Ignoring the call, self-doubt blocking transformation, or refusing to learn from the past. You know what you need to do. The hesitation is the only thing in the way." },
  { id: 21, name: "The World", image: "the-world.jpg", zodiac: "Saturn", keywords: ["completion", "integration", "accomplishment", "wholeness"], upright: "A cycle completes. You did the thing. Take a breath and feel the wholeness before the next spiral begins. This isn't just an ending — it's an arrival.", reversed: "Almost there but not quite. Something is incomplete or you're rushing to the next thing without integrating what you've learned. Close the loop before you open a new one." }
];

const MINOR_ARCANA = [
  // ── Cups ──────────────────────────────────────
  { id: 100, name: "Ace of Cups", suit: "cups", image: "ace-of-cups.jpg", keywords: ["new love", "emotional awakening", "intuition", "compassion"], upright: "Something is opening in your heart. A new relationship, a creative surge, a wave of compassion — let it pour in. This is the beginning of feeling something real.", reversed: "Emotional blockage, repressed feelings, or love being offered that you're not ready to receive. The cup is there — you just haven't picked it up yet." },
  { id: 101, name: "Two of Cups", suit: "cups", image: "2-of-cups.jpg", keywords: ["connection", "partnership", "mutual attraction", "harmony"], upright: "A genuine connection is forming — one based on mutual respect, not just chemistry. Two people seeing each other clearly. This is how real partnerships begin.", reversed: "Imbalance in a relationship, miscommunication, or a connection that looks equal but isn't. Check who's pouring more." },
  { id: 102, name: "Three of Cups", suit: "cups", image: "3-of-cups.jpg", keywords: ["celebration", "friendship", "community", "joy"], upright: "Celebrate with your people. This is communal joy — the kind that multiplies when shared. Creativity, friendship, and abundance are flowing between you.", reversed: "Social burnout, gossip, or overindulgence. The party's been going on too long and someone isn't having fun anymore." },
  { id: 103, name: "Four of Cups", suit: "cups", image: "4-of-cups.jpg", keywords: ["apathy", "contemplation", "dissatisfaction", "withdrawal"], upright: "You're bored with what's being offered, but the real question is whether you've actually looked at it. Something good is right in front of you and you're too checked out to notice.", reversed: "Snapping out of apathy. Motivation returning. You're finally seeing the opportunity you've been ignoring." },
  { id: 104, name: "Five of Cups", suit: "cups", image: "5-of-cups.jpg", keywords: ["grief", "loss", "regret", "disappointment"], upright: "Yes, something was lost. Grieve it. But you're so focused on the spilled cups that you haven't noticed the ones still standing behind you. Loss and remaining are both true.", reversed: "Moving through grief, acceptance beginning, finding meaning after loss. You're turning around to see what's still there." },
  { id: 105, name: "Six of Cups", suit: "cups", image: "6-of-cups.jpg", keywords: ["nostalgia", "innocence", "reunion", "childhood"], upright: "Something from the past is reaching toward you — a memory, a person, a version of yourself you forgot. Receive it gently. Not everything old is outdated.", reversed: "Living in the past, idealization of how things were, or refusing to grow up. The memory is sweet but you can't move in there." },
  { id: 106, name: "Seven of Cups", suit: "cups", image: "7-of-cups.jpg", keywords: ["fantasy", "illusion", "choices", "wishful thinking"], upright: "So many options, so many dreams — but not all of them are real. Some of these cups hold gold and some hold smoke. Choose with your feet on the ground.", reversed: "Clarity cutting through fantasy. You're finally seeing which dreams are worth chasing and which were just escapism." },
  { id: 107, name: "Eight of Cups", suit: "cups", image: "8-of-cups.jpg", keywords: ["walking away", "disillusionment", "seeking truth", "departure"], upright: "You're leaving something that technically still works but no longer feeds you. This isn't failure — it's the courage to want more. The hardest walk is the one away from 'fine.'", reversed: "Fear of leaving, clinging to the known, or walking away from something you'll regret abandoning. Are you running toward or just running?" },
  { id: 108, name: "Nine of Cups", suit: "cups", image: "9-of-cups.jpg", keywords: ["satisfaction", "contentment", "wish fulfilled", "pleasure"], upright: "The wish card. Something you wanted is arriving or has arrived. Sit with the satisfaction — you're allowed to feel good about where you are without immediately reaching for more.", reversed: "Superficial satisfaction, complacency, or getting what you wanted only to realize it wasn't what you needed. Check the wish." },
  { id: 109, name: "Ten of Cups", suit: "cups", image: "10-of-cups.jpg", keywords: ["harmony", "family", "fulfillment", "emotional peace"], upright: "This is the full picture — emotional wholeness, belonging, the people you love around you. It's not perfect, but it's real and it's enough. Let yourself have this.", reversed: "Family tension, broken harmony, or chasing an ideal of happiness that doesn't match reality. The rainbow is there but someone's not looking at it." },
  { id: 110, name: "Page of Cups", suit: "cups", image: "page-of-cups.jpg", keywords: ["creative spark", "intuitive message", "curiosity", "inner child"], upright: "A message from your emotional depths — a creative idea, an intuitive hit, a feeling that doesn't make logical sense but is absolutely right. Follow the fish in the cup.", reversed: "Emotional immaturity, creative blocks, or ignoring intuitive signals because they're inconvenient." },
  { id: 111, name: "Knight of Cups", suit: "cups", image: "knight-of-cups.jpg", keywords: ["romance", "charm", "imagination", "invitation"], upright: "The romantic, the dreamer, the one who leads with their heart. An invitation is coming — creative, emotional, possibly romantic. It's sincere. Say yes.", reversed: "Moodiness, unrealistic expectations, or charm without substance. Beautiful words that don't match actions." },
  { id: 112, name: "Queen of Cups", suit: "cups", image: "queen-of-cups.jpg", keywords: ["compassion", "emotional intelligence", "intuition", "nurturing"], upright: "Deep emotional wisdom that holds space without drowning. You can feel everything and still keep your center. This is empathy as power, not as weakness.", reversed: "Emotional overwhelm, codependency, or martyrdom disguised as care. You're absorbing everyone else's feelings and losing your own." },
  { id: 113, name: "King of Cups", suit: "cups", image: "king-of-cups.jpg", keywords: ["emotional mastery", "calm", "diplomacy", "wisdom"], upright: "Emotions fully felt but not ruled by them. This is the leader who stays calm in the storm because they've already weathered their own. Mastery through depth, not detachment.", reversed: "Emotional manipulation, volatility hidden behind a composed exterior, or suppressing feelings until they explode." },

  // ── Wands ─────────────────────────────────────
  { id: 200, name: "Ace of Wands", suit: "wands", image: "ace-of-wands.jpg", keywords: ["inspiration", "new venture", "creative spark", "potential"], upright: "A bolt of creative fire. An idea, a passion, an impulse to begin — this is raw potential asking to be shaped. Grab it before it passes. Inspiration has an expiration date.", reversed: "Delays, lack of motivation, or a spark that fizzled. The fire is there but something is blocking the oxygen." },
  { id: 201, name: "Two of Wands", suit: "wands", image: "2-of-wands.jpg", keywords: ["planning", "decisions", "discovery", "future vision"], upright: "You're holding the world in your hands and deciding where to go. The plan is forming. The comfort zone is shrinking. The horizon is calling. Make the decision.", reversed: "Fear of the unknown, playing it safe, or planning without ever acting. The map is useless if you never leave the room." },
  { id: 202, name: "Three of Wands", suit: "wands", image: "3-of-wands.jpg", keywords: ["expansion", "foresight", "momentum", "progress"], upright: "Your ships are coming in. What you set in motion is beginning to return. Expansion is happening — think bigger, reach further, the momentum is real.", reversed: "Delays in plans, frustration with slow progress, or realizing the ships went to the wrong port. Recalculate, don't abandon." },
  { id: 203, name: "Four of Wands", suit: "wands", image: "4-of-wands.jpg", keywords: ["celebration", "stability", "homecoming", "milestone"], upright: "A milestone worth celebrating. Foundation laid, community gathered, something real has been built. Pause and honor it before building the next floor.", reversed: "Instability at home, a celebration that feels hollow, or a milestone that hasn't been acknowledged. Mark the moment." },
  { id: 204, name: "Five of Wands", suit: "wands", image: "5-of-wands.jpg", keywords: ["conflict", "competition", "tension", "disagreement"], upright: "Everyone's swinging and nobody's listening. This is creative tension or petty conflict — the difference is whether you're fighting to win or fighting to be right.", reversed: "Conflict avoidance, inner tension, or finally finding common ground after the argument. The sticks are lowering." },
  { id: 205, name: "Six of Wands", suit: "wands", image: "6-of-wands.jpg", keywords: ["victory", "recognition", "success", "confidence"], upright: "You won. People see it. Accept the recognition — you earned this. Public success, confidence that's backed by real work, and the momentum that comes with being seen.", reversed: "Ego, fall from grace, or success that isn't being acknowledged. Either you're overinflating your wins or others are refusing to see them." },
  { id: 206, name: "Seven of Wands", suit: "wands", image: "7-of-wands.jpg", keywords: ["defense", "perseverance", "standing ground", "courage"], upright: "You're being challenged and you need to hold your position. This isn't the time to be agreeable — it's the time to stand on what you know is true. You have the high ground.", reversed: "Overwhelmed, giving in to pressure, or fighting battles that aren't worth the energy. Know when to hold and when to walk away." },
  { id: 207, name: "Eight of Wands", suit: "wands", image: "8-of-wands.jpg", keywords: ["swift action", "momentum", "travel", "messages"], upright: "Everything is moving fast. Messages, travel, decisions, results — the air is full of arrows and they're all landing. Don't try to slow this down. Ride it.", reversed: "Delays, miscommunication, or forced patience when you want to move. The arrows are in the air but the wind changed." },
  { id: 208, name: "Nine of Wands", suit: "wands", image: "9-of-wands.jpg", keywords: ["resilience", "persistence", "last stand", "boundaries"], upright: "You're tired and battle-worn but still standing. This is the final push — don't quit now. The wall you're defending is worth it. Rest is coming, but not yet.", reversed: "Burnout, stubbornness beyond reason, or refusing help when you desperately need it. The wand is a crutch now, not a weapon." },
  { id: 209, name: "Ten of Wands", suit: "wands", image: "10-of-wands.jpg", keywords: ["burden", "responsibility", "overcommitment", "hard work"], upright: "You're carrying too much and you know it. The load is real but not all of it is yours. Figure out which wands to put down before your back breaks.", reversed: "Releasing burdens, delegating, or the moment you finally say 'I can't do this alone.' Lighter already." },
  { id: 210, name: "Page of Wands", suit: "wands", image: "page-of-wands.jpg", keywords: ["adventure", "enthusiasm", "exploration", "free spirit"], upright: "The explorer with fire in their eyes. A new passion, a wild idea, the courage to try something you've never done. This energy doesn't need a plan — it needs permission.", reversed: "Lack of direction, hasty decisions, or enthusiasm that burns out before it builds anything. Channel the fire or it just makes smoke." },
  { id: 211, name: "Knight of Wands", suit: "wands", image: "knight-of-wands.jpg", keywords: ["action", "adventure", "impulsiveness", "passion"], upright: "Full speed ahead. This is passionate, fearless, probably-should-have-thought-this-through energy. It's magnetic and reckless and exactly what's needed to break through stagnation.", reversed: "Recklessness, scattered energy, or all fire and no follow-through. The horse is running but nobody's steering." },
  { id: 212, name: "Queen of Wands", suit: "wands", image: "queen-of-wands.jpg", keywords: ["confidence", "determination", "warmth", "vibrancy"], upright: "She walks in and the room reorients. This is creative confidence backed by genuine warmth — fierce but never cold. Lead with your fire and people will follow.", reversed: "Self-doubt, jealousy, or fire turned inward as self-destruction. The queen's throne is empty because she doesn't believe she belongs in it." },
  { id: 213, name: "King of Wands", suit: "wands", image: "king-of-wands.jpg", keywords: ["leadership", "vision", "entrepreneurship", "boldness"], upright: "The visionary who makes things happen. This is leadership through inspiration, not control — a natural fire that lights others without burning them. Think big and act bigger.", reversed: "Tyrannical leadership, impulsiveness disguised as vision, or creative fire that's become destructive. Power without wisdom is just arson." },

  // ── Swords ────────────────────────────────────
  { id: 300, name: "Ace of Swords", suit: "swords", image: "ace-of-swords.jpg", keywords: ["clarity", "truth", "breakthrough", "new idea"], upright: "A blade of clarity cuts through the fog. A new idea, a hard truth, a mental breakthrough — this is the moment the noise stops and you see it. Act on the clarity before it fades.", reversed: "Confusion, misinformation, or a truth you're not ready to face. The sword is there but you're holding it by the blade." },
  { id: 301, name: "Two of Swords", suit: "swords", image: "2-of-swords.jpg", keywords: ["indecision", "stalemate", "avoidance", "blocked emotions"], upright: "You're refusing to choose because both options hurt. But not choosing is also a choice — and it's the one that keeps you stuck. Open your eyes. The information you need is already here.", reversed: "Information overload, anxiety from too many inputs, or finally making the decision you've been avoiding." },
  { id: 302, name: "Three of Swords", suit: "swords", image: "3-of-swords.jpg", keywords: ["heartbreak", "grief", "painful truth", "sorrow"], upright: "This one hurts and there's no shortcut through it. Heartbreak, betrayal, or a painful truth you can't unknow. The only way out is through. Let it hurt so it can heal.", reversed: "Recovery beginning, releasing old pain, or refusing to let a wound close because the grief has become identity." },
  { id: 303, name: "Four of Swords", suit: "swords", image: "4-of-swords.jpg", keywords: ["rest", "recovery", "contemplation", "retreat"], upright: "Put the swords down. This is not laziness — this is tactical recovery. Your mind needs silence before it can be sharp again. Rest is not the opposite of progress.", reversed: "Restlessness, burnout from refusing to stop, or being forced into rest you didn't plan for. Your body will enforce what your mind won't." },
  { id: 304, name: "Five of Swords", suit: "swords", image: "5-of-swords.jpg", keywords: ["conflict", "defeat", "winning at a cost", "hostility"], upright: "You won the argument but lost the relationship. Or you lost and you're replaying it on loop. Either way, this victory is hollow. Ask yourself what you actually gained.", reversed: "Reconciliation after conflict, choosing peace over being right, or walking away from a fight that was never worth having." },
  { id: 305, name: "Six of Swords", suit: "swords", image: "6-of-swords.jpg", keywords: ["transition", "moving on", "leaving behind", "healing journey"], upright: "You're moving away from something painful toward something calmer. The water is still rough behind you but it's getting smoother ahead. This isn't dramatic escape — it's quiet, necessary departure.", reversed: "Stuck in transition, unable to leave the past, or returning to a situation you already outgrew. The boat is ready but you keep looking back." },
  { id: 306, name: "Seven of Swords", suit: "swords", image: "7-of-swords.jpg", keywords: ["deception", "strategy", "stealth", "getting away with something"], upright: "Someone's not being straight — and it might be you. Strategy is fine. Manipulation isn't. Check whether you're being clever or just avoiding the honest conversation.", reversed: "Getting caught, confession, or deciding to come clean. The secret is becoming heavier than the truth would be." },
  { id: 307, name: "Eight of Swords", suit: "swords", image: "8-of-swords.jpg", keywords: ["restriction", "helplessness", "self-imposed limitation", "victim mentality"], upright: "You feel trapped but look at your hands — they're not actually tied. The prison is mental. The beliefs keeping you stuck are not facts. Challenge the story you're telling yourself.", reversed: "Breaking free from limiting beliefs, seeing options you couldn't see before, or finally accepting that you were the one holding the cage shut." },
  { id: 308, name: "Nine of Swords", suit: "swords", image: "9-of-swords.jpg", keywords: ["anxiety", "nightmares", "worry", "despair"], upright: "3 AM thoughts. The worst-case scenarios playing on repeat. Most of what you're afraid of isn't happening — but the fear is real. Talk to someone. The dark amplifies everything.", reversed: "Light breaking through anxiety, hope returning, or realizing the thing you feared most was never as big as your mind made it." },
  { id: 309, name: "Ten of Swords", suit: "swords", image: "10-of-swords.jpg", keywords: ["rock bottom", "ending", "betrayal", "finality"], upright: "It's over. Completely, dramatically, no-ambiguity over. This is rock bottom — and the only direction from here is up. The worst has happened. Now you're free from fearing it.", reversed: "Surviving the worst, beginning to rise, or refusing to accept that something has definitively ended. The swords are being pulled out one by one." },
  { id: 310, name: "Page of Swords", suit: "swords", image: "page-of-swords.jpg", keywords: ["curiosity", "new ideas", "communication", "vigilance"], upright: "Sharp mind, quick tongue, endless questions. A new way of thinking is emerging — follow the curiosity even if it makes people uncomfortable. The truth doesn't care about politeness.", reversed: "Gossip, all talk no action, or mental energy scattered in every direction. The sword is waving but not cutting anything." },
  { id: 311, name: "Knight of Swords", suit: "swords", image: "knight-of-swords.jpg", keywords: ["ambition", "action", "drive", "single-mindedness"], upright: "Charging forward at full speed with absolute certainty. This energy is unstoppable — just make sure you're pointed at the right target. Speed without direction is just chaos.", reversed: "Reckless decisions, burning bridges, or aggression disguised as ambition. You're moving fast but you haven't checked the map." },
  { id: 312, name: "Queen of Swords", suit: "swords", image: "queen-of-swords.jpg", keywords: ["independence", "clear boundaries", "direct communication", "perception"], upright: "She sees through everything and says exactly what she means. This is intelligence paired with emotional honesty — she's not cold, she's clear. Set the boundary. Say the thing.", reversed: "Cruelty disguised as honesty, emotional walls too high to let anyone in, or using intellect to avoid feeling." },
  { id: 313, name: "King of Swords", suit: "swords", image: "king-of-swords.jpg", keywords: ["intellectual authority", "truth", "ethics", "clear judgment"], upright: "The mind at its sharpest — fair, analytical, and committed to truth over comfort. This is the judge who rules with principle, not emotion. Make the rational call.", reversed: "Intellectual tyranny, cold logic without heart, or using authority to silence dissent rather than seek truth." },

  // ── Pentacles ─────────────────────────────────
  { id: 400, name: "Ace of Pentacles", suit: "pentacles", image: "ace-of-pentacles.jpg", keywords: ["opportunity", "prosperity", "new venture", "manifestation"], upright: "A seed of real-world abundance — money, health, a tangible opportunity. This isn't a dream; it's something you can build. Plant it carefully. The ground is ready.", reversed: "Missed opportunity, poor planning, or a material venture that's not grounded in reality. The seed is there but the soil isn't prepared." },
  { id: 401, name: "Two of Pentacles", suit: "pentacles", image: "2-of-pentacles.jpg", keywords: ["balance", "adaptability", "juggling", "flexibility"], upright: "You're juggling and somehow keeping it all in the air. This isn't sustainable forever, but right now your adaptability is your superpower. Stay flexible. Prioritize ruthlessly.", reversed: "Overwhelmed by competing demands, financial imbalance, or trying to keep too many plates spinning. Something needs to be set down." },
  { id: 402, name: "Three of Pentacles", suit: "pentacles", image: "3-of-pentacles.jpg", keywords: ["teamwork", "collaboration", "skill", "craftsmanship"], upright: "The work is better together. This is skilled collaboration — each person bringing something the others can't. Show your work. Ask for feedback. Build with people who care about quality.", reversed: "Poor teamwork, lack of recognition, or doing everything yourself because you don't trust anyone else to care enough." },
  { id: 403, name: "Four of Pentacles", suit: "pentacles", image: "4-of-pentacles.jpg", keywords: ["security", "control", "hoarding", "stability"], upright: "You're holding on tight — to money, to control, to what you've built. Some of that is wisdom. Some of it is fear. Figure out which coins you're clutching out of scarcity vs. strategy.", reversed: "Releasing control, generosity, or financial instability from holding too tight. Sometimes you have to spend to grow." },
  { id: 404, name: "Five of Pentacles", suit: "pentacles", image: "5-of-pentacles.jpg", keywords: ["hardship", "loss", "isolation", "worry"], upright: "Financial or physical hardship that makes you feel left out in the cold. But look — there's a lit window right there. Help exists. Ask for it. Suffering alone isn't noble; it's just lonely.", reversed: "Recovery from hardship, finding support, or the end of a difficult financial period. You're coming in from the cold." },
  { id: 405, name: "Six of Pentacles", suit: "pentacles", image: "6-of-pentacles.jpg", keywords: ["generosity", "giving", "receiving", "fairness"], upright: "Resources are flowing — give where you can, receive where you must. But check the power dynamic. Generosity that creates dependency isn't generosity. Equity matters.", reversed: "Strings attached to gifts, debt, or one-sided generosity. Someone's keeping score." },
  { id: 406, name: "Seven of Pentacles", suit: "pentacles", image: "7-of-pentacles.jpg", keywords: ["patience", "investment", "long-term view", "assessment"], upright: "You've been working and now you're standing back to see if it's growing. It is — but slowly. This is the unsexy middle of every worthwhile project. Don't dig up the seed to check.", reversed: "Impatience with results, wasted effort, or realizing you've been investing in the wrong thing. Sometimes you do need to change course." },
  { id: 407, name: "Eight of Pentacles", suit: "pentacles", image: "8-of-pentacles.jpg", keywords: ["skill-building", "diligence", "mastery", "dedication"], upright: "Head down, hands busy, getting better one repetition at a time. This is the apprenticeship card — mastery through practice, not talent. The work IS the reward right now.", reversed: "Perfectionism, busywork without growth, or skill-building that's become avoidance of the bigger challenge." },
  { id: 408, name: "Nine of Pentacles", suit: "pentacles", image: "9-of-pentacles.jpg", keywords: ["abundance", "luxury", "self-sufficiency", "independence"], upright: "You built this. The garden is lush, the wine is poured, and you don't need anyone to validate it. This is earned independence — enjoy it without guilt.", reversed: "Over-dependence on material comfort, loneliness at the top, or abundance that came at too high a personal cost." },
  { id: 409, name: "Ten of Pentacles", suit: "pentacles", image: "10-of-pentacles.jpg", keywords: ["legacy", "inheritance", "family wealth", "long-term success"], upright: "Generational wealth — not just money, but wisdom, stability, and something that outlasts you. This is the full material picture. What are you building that your future self will thank you for?", reversed: "Family financial disputes, unstable foundations, or inheriting problems along with the assets. Legacy isn't always a gift." },
  { id: 410, name: "Page of Pentacles", suit: "pentacles", image: "page-of-pentacles.jpg", keywords: ["ambition", "desire to learn", "opportunity", "diligence"], upright: "Eyes on the coin, ready to learn. A new financial opportunity, a skill worth developing, or the beginning of something that will pay off if you stay focused. Study it. Start small.", reversed: "Lack of focus, procrastination, or a promising opportunity that's being wasted through inaction." },
  { id: 411, name: "Knight of Pentacles", suit: "pentacles", image: "knight-of-pentacles.jpg", keywords: ["routine", "reliability", "hard work", "patience"], upright: "The slowest knight but the most reliable. This is steady, methodical, show-up-every-day energy. Not glamorous, but this is how real things get built. Trust the process.", reversed: "Stubbornness, workaholism, or being so methodical that you miss the window. Sometimes 'good enough' needs to ship." },
  { id: 412, name: "Queen of Pentacles", suit: "pentacles", image: "queen-of-pentacles.jpg", keywords: ["nurturing", "practical", "providing", "down-to-earth"], upright: "She makes abundance look effortless — but it's not. This is someone who nurtures the practical world with the same care others give to emotions. Home, body, money, earth — she tends it all.", reversed: "Neglecting self-care for productivity, financial anxiety, or nurturing everyone's material needs except your own." },
  { id: 413, name: "King of Pentacles", suit: "pentacles", image: "king-of-pentacles.jpg", keywords: ["wealth", "business", "leadership", "discipline"], upright: "The builder who finished the building. Material success backed by discipline and generosity. This isn't greed — it's stewardship. Use your resources to create stability for others.", reversed: "Greed, materialism over meaning, or wealth used as control. The kingdom is rich but the king is empty." }
];

const FULL_DECK = [...MAJOR_ARCANA, ...MINOR_ARCANA];

function seededRandom(seed) {
  // Simple seeded PRNG (mulberry32)
  let t = seed | 0;
  return function () {
    t = (t + 0x6D2B79F5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + ch;
    hash |= 0;
  }
  return Math.abs(hash);
}

function pullTarotCards(config, spread) {
  const today = todayET();
  const seed = hashString(config.year + "-" + config.month + "-" + config.date + "|" + today);
  const rng = seededRandom(seed + (spread === "single" ? 0 : spread === "three" ? 100 : 200));

  const count = spread === "single" ? 1 : spread === "five" ? 5 : 3;
  const positions = spread === "single"
    ? ["Message for Today"]
    : spread === "three"
      ? ["Past", "Present", "Future"]
      : ["Situation", "Challenge", "Past", "Future", "Outcome"];

  // Shuffle using seeded RNG
  const deck = [...FULL_DECK];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  const cards = deck.slice(0, count).map((card, idx) => ({
    ...card,
    position: positions[idx],
    isReversed: rng() < 0.3
  }));

  return { spread, cards, date: today };
}

/* ── Cached Daily Headline ────────────────────── */

const dailyHeadlineCache = { date: null, headline: null, pending: null };

function todayET() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

async function getDailyHeadline(config) {
  const today = todayET();
  if (dailyHeadlineCache.date === today && dailyHeadlineCache.headline) {
    return dailyHeadlineCache.headline;
  }
  // If already generating, wait for it
  if (dailyHeadlineCache.pending) return dailyHeadlineCache.pending;

  const transits = getTransitSnapshot();
  const natal = getNatalChartSnapshot(config);
  const moonTransit = transits.transits.find(t => t.body === "Moon");
  const sunTransit = transits.transits.find(t => t.body === "Sun");

  const prompt = `You are a warm, poetic astrologer. Today is ${today}. The Sun is in ${sunTransit?.sign || "unknown"}, the Moon is in ${moonTransit?.sign || "unknown"} (${transits.moonPhase}). Current transits: ${transits.transits.map(t => `${t.body} in ${t.sign}`).join(", ")}. Retrogrades: ${transits.retrogrades.length ? transits.retrogrades.map(r => r.body).join(", ") : "none"}.

The person has ${natal.bigThree.sun.sign} Sun, ${natal.bigThree.moon.sign} Moon, ${natal.bigThree.rising.sign} Rising.

Write ONE single sentence — a personalized daily reading for today. Make it specific to today's sky, warm but not generic. No astrology jargon. No greeting. Just the sentence. Under 25 words.`;

  dailyHeadlineCache.pending = callClaude(prompt)
    .then(headline => {
      // Strip quotes if Claude wrapped it
      headline = headline.replace(/^["']|["']$/g, "").trim();
      dailyHeadlineCache.date = today;
      dailyHeadlineCache.headline = headline;
      dailyHeadlineCache.pending = null;
      return headline;
    })
    .catch(() => {
      dailyHeadlineCache.pending = null;
      return null;
    });

  return dailyHeadlineCache.pending;
}

function buildChartSummary(config) {
  const natal = getNatalChartSnapshot(config);
  const transits = getTransitSnapshot();

  const natalLines = natal.bodies.map(b => `${b.label}: ${b.sign} H${b.house} ${b.degree}`).join("\n");
  const transitLines = transits.transits.map(t => `${t.body}: ${t.sign} ${t.degree}°`).join("\n");
  const bigThree = `${natal.bigThree.sun.sign} Sun, ${natal.bigThree.moon.sign} Moon, ${natal.bigThree.rising.sign} Rising`;
  const birthDisplay = `${config.month}/${config.date}/${config.year}, ${config.hour % 12 || 12}:${String(config.minute).padStart(2, "0")} ${config.hour >= 12 ? "PM" : "AM"}, ${config.city}`;
  const aspects = natal.aspects.map(a => `${a.from} ${a.type} ${a.to} (${a.orb}°)`).join(", ");

  return { natalLines, transitLines, bigThree, birthDisplay, aspects, natal, transits };
}

const GENERATE_PROMPTS = {
  "chart-reading": (ctx) => `You are an expert astrologer. Given this natal chart, write exactly 6 reading sections as a JSON array. Each object has "title" and "text" fields.

Sections: 1) Core Pattern, 2) Emotional Architecture, 3) Depth Engine, 4) Relationship Classroom, 5) The Wound That Heals, 6) Creative Channel.

Each section should be 3-5 sentences, deeply specific to THESE exact placements. No generic horoscope language. Reference specific signs, houses, and aspects.

Birth: ${ctx.birthDisplay}
Big Three: ${ctx.bigThree}
Placements:
${ctx.natalLines}
Key Aspects: ${ctx.aspects}

Return ONLY valid JSON array, no markdown fences, no other text.`,

  "full-natal": (ctx) => `You are an expert astrologer. Given this natal chart, return a JSON object with two keys:

1. "reading": an array of 6 objects with "title" and "text" fields. Sections: Core Pattern, Emotional Architecture, Depth Engine, Relationship Classroom, The Wound That Heals, Creative Channel. Each 3-5 sentences.

2. "placements": an object where each key is a planet/point name (Sun, Moon, Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto, Chiron, NorthNode) and the value is a string — a detailed 4-6 sentence interpretation of that placement in this chart. Include sign, house, and degree context. Only include placements that exist in the chart data below.

Birth: ${ctx.birthDisplay}
Big Three: ${ctx.bigThree}
Placements:
${ctx.natalLines}
Key Aspects: ${ctx.aspects}

Be deeply specific to THESE exact placements. No generic horoscope language. Reference specific signs, houses, and how placements interact.

Return ONLY valid JSON, no markdown fences.`,

  "vedic-overview": (ctx, extra) => {
    // Use sidereal data if provided
    const lines = extra.vedicPlacements || ctx.natalLines;
    const b3 = extra.vedicBigThree || ctx.bigThree;
    return `You are an expert Vedic (Jyotish) astrologer. Given this sidereal natal chart, write a concise overview (3-4 paragraphs). Cover: the overall nature of this chart in Vedic terms, key differences from the tropical/Western perspective, notable yogas or combinations, and practical guidance from the Vedic lens.

Birth: ${ctx.birthDisplay}
Big Three (Sidereal): ${b3}
Placements (Sidereal):
${lines}

Be specific to these placements. Reference Nakshatras where relevant. Keep it accessible — not everyone knows Vedic terminology.

Return ONLY the text, no headers or JSON.`;
  },

  "life-theme": (ctx, extra) => `You are an expert astrologer. Write a focused 4-6 sentence interpretation of this life area based on the natal chart below. Be specific to the placements. No generic language.

Life area: ${extra.theme}

Birth: ${ctx.birthDisplay}
Big Three: ${ctx.bigThree}
Placements:
${ctx.natalLines}
Key Aspects: ${ctx.aspects}

Return ONLY the paragraph text, no headers or formatting.`,

  "chart-question": (ctx, extra) => `You are an expert astrologer giving a personalized reading based on a natal chart. Be warm, specific, and reference actual placements.

Birth: ${ctx.birthDisplay}
Big Three: ${ctx.bigThree}
Placements:
${ctx.natalLines}
Key Aspects: ${ctx.aspects}

The user asks: "${extra.question}"

Give a focused, insightful answer (3-5 paragraphs). Reference specific natal placements, houses, and aspects that are relevant to their question. Be honest and nuanced.`,

  "placement-dive": (ctx, extra) => `You are an expert astrologer. Write a detailed interpretation (1 substantial paragraph, 5-8 sentences) for this natal placement:

${extra.label} in ${extra.sign} in House ${extra.house} at ${extra.degree}

Full chart context — Big Three: ${ctx.bigThree}
Key Aspects: ${ctx.aspects}

Be specific about personality, life themes, growth edges, and how this placement interacts with the rest of the chart. No generic descriptions.

Return ONLY the paragraph text, no headers or formatting.`,

  "annual-forecast": (ctx) => `You are an expert astrologer. Write a ${new Date().getFullYear()} forecast for this chart.

Big Three: ${ctx.bigThree}
Key placements: ${ctx.natalLines}
Current sky: ${ctx.transitLines}

Return JSON with:
- "headline": one sentence year summary
- "themes": array of 4 objects {"title","text"} (core themes, 2 sentences each)
- "sections": array of 4 objects {"title","text"} (Relationships, Career, Health, Spiritual Growth — 2 sentences each)
- "windows": array of 4 strings (one per season)
- "guidance": array of 3 strings

Be specific to this chart. JSON only, no markdown.`,

  "annual-months": (ctx) => `You are an expert astrologer. Write month-by-month forecast for ${new Date().getFullYear()}.

Big Three: ${ctx.bigThree}

Return JSON: {"months": [{"month":"January","theme":"...","text":"1-2 sentences"},...]  } for all 12 months. Be concise. JSON only, no markdown.`,

  "galactic-interpretation": (ctx, extra) => `You are a starseed astrologer and galactic lineage reader. Given this person's natal connections to star systems and the Galactic Center, write a deeply esoteric reading.

Birth: ${ctx.birthDisplay}
Big Three: ${ctx.bigThree}

Top constellation connections (by frequency):
${(extra.topConstellations || []).map(c => `${c.name} (${c.count} connections) — ${c.lore}`).join("\n")}

Planet-star alignment table:
${(extra.planetTable || []).map(r => {
  const conj = (r.conjunct || []).map(c => c.constellation).join(", ") || "none";
  const opp = (r.opposite || []).map(c => c.constellation).join(", ") || "none";
  return `${r.planet} ${r.sign} ${r.degree}: conjunct [${conj}], opposite [${opp}]`;
}).join("\n")}

Write a JSON object with:
- "gcReading": 2-3 sentences about their Galactic Center connection and what transmissions they receive
- "primaryLineage": which star system is their strongest connection and why (3-4 sentences, deeply esoteric — talk about the soul origin, what gifts they carry from that system, how it shows up in this life)
- "secondaryLineages": array of objects for each additional star connection, with "star" and "reading" (1-2 sentences each)
- "galacticMission": what this soul came here to do from a galactic perspective (2-3 sentences)
- "activationAdvice": how to strengthen their galactic connections — specific practices, meditations, or awareness (2-3 sentences)

Be mystical and specific. Reference the actual planets making the connections. This is not generic starseed content — it's specific to THIS chart. JSON only, no markdown fences.`,

  "human-design": (ctx, extra) => `You are an expert in Human Design. Describe a ${extra.type} with ${extra.profile} profile and ${extra.authority} authority. Return JSON with these keys:
- "strategy": their correct HD strategy (1 sentence)
- "notSelfTheme": their not-self theme (2-4 words)
- "designSnapshot": what this design is about, how the type and authority work together (2-3 sentences)
- "profileTone": how the ${extra.profile} profile shapes their life path and relationships (2-3 sentences)
- "decisionStyle": how ${extra.authority} authority works practically, what to trust and what to wait on (2-3 sentences)
- "aligned": what life feels like when they're living their design (2 sentences)
- "misaligned": what happens when they're off track, specific signs (2 sentences)
- "bestPrompt": a powerful self-inquiry question for this specific design
- "definedCenters": array of which of the 9 centers are MOST LIKELY defined for a ${extra.type} with ${extra.authority} authority. Use these exact names: ["Head","Ajna","Throat","G/Self","Heart/Ego","Sacral","Solar Plexus","Spleen","Root"]. Only include centers that are almost certainly defined based on type and authority.
- "dailyLife": object with these keys (each 2-3 sentences, practical and specific to this type/profile):
  - "work": ideal work style and environment
  - "relationships": how to navigate relationships
  - "decisions": daily decision-making tips
  - "rest": how this type needs to rest and recharge
  - "notSelfSigns": specific warning signs they're out of alignment

Be specific and practical, not generic. JSON only, no markdown fences.`,

  "destiny-matrix-reading": (ctx, extra) => `You are an expert in the Destiny Matrix system (22 Major Arcana). Given these calculated matrix numbers:

Center (Core): ${extra.center}
Top (Talents/Conscious): ${extra.A}
Right (Purpose): ${extra.B}
Bottom (Karmic Tail): ${extra.C}
Left (Outer Self): ${extra.D}
Current Life Cycle: Arcana ${extra.currentCycleArcana} (age ${extra.currentAge})

Birth chart Big Three for additional context: ${ctx.bigThree}

Write interpretations as a JSON array of 9 objects, each with "label", "summary", and "text" fields:
1. Core (center number meaning)
2. Inner Self (center number as inner experience)
3. Outer Self (left number as how others see you)
4. Karmic Tail (bottom number as the pattern to transform)
5. Life Cycle (current cycle arcana for current age)
6. Talents (top number as innate gifts)
7. Love Line (karmic patterns in relationships)
8. Money Line (financial energies)
9. Purpose (right number as spiritual purpose)

Each "text" should be 4-8 sentences. Be specific to these arcana numbers. Reference the actual Major Arcana card meanings.

Return ONLY valid JSON array, no markdown fences.`,

  "mbti-reading": (ctx, extra) => `You are an MBTI expert. Write a concise personality reading for an ${extra.type}. Cover: core cognitive functions, strengths, blind spots, how they show up in relationships and work, and growth edges. 3-4 paragraphs, warm but honest. Reference the specific cognitive stack. Return ONLY the text, no JSON, no headers.`,

  "enneagram-reading": (ctx, extra) => `You are an Enneagram expert. Write a concise personality reading for a Type ${extra.type}. Cover: core motivation and fear, how they show up at their best and worst, relationship patterns, growth direction (integration/disintegration), and practical advice. 3-4 paragraphs, warm but honest. Return ONLY the text, no JSON, no headers.`,

  "personality-synthesis": (ctx, extra) => `You are an expert in personality systems. Write a unified personality analysis that synthesizes these three frameworks into one coherent portrait:

MBTI: ${extra.mbti || "unknown"}
Enneagram: ${extra.enneagram || "unknown"}
Life Path: ${extra.lifePath || "unknown"}

Write 3-4 paragraphs covering: how these three systems reinforce or tension each other, what the combination reveals that no single system captures alone, the person's core paradoxes and superpowers, and practical advice for someone with this exact combination. Be specific — don't just describe each system separately, show how they interact. Warm, direct, insightful. Return ONLY the text.`,

  "personality": (ctx) => `You are a personality systems expert. Given this natal chart, suggest likely personality types.

Big Three: ${ctx.bigThree}
Placements:
${ctx.natalLines}
Key Aspects: ${ctx.aspects}

Return a JSON object with:
- "mbti": suggested MBTI type
- "mbtiReasoning": 2-3 sentences explaining why based on chart
- "enneagram": suggested Enneagram type (number)
- "enneagramReasoning": 2-3 sentences explaining why
- "caveat": brief note that these are astrological inferences, not assessed types

Return ONLY valid JSON, no markdown fences.`,

  "cosmic-ask": (ctx, extra) => `You are an expert astrologer interpreting current transits against a natal chart. Be warm but direct — no generic horoscope fluff.

TODAY: ${new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
MOON PHASE: ${ctx.transits.moonPhase}

CURRENT TRANSITS:
${ctx.transitLines}

NATAL CHART (${ctx.birthDisplay}):
Big Three: ${ctx.bigThree}
${ctx.natalLines}
Key Aspects: ${ctx.aspects}

The user asks: "${extra.question}"

Give a focused, practical answer (3-6 paragraphs). Reference specific transits and natal placements. If asking about timing, give specific windows. Be honest if the sky is neutral or unfavorable.`
};

/* ── HTTP Helpers ─────────────────────────────── */

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString()));
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  fs.readFile(filePath, (error, content) => {
    if (error) { sendJson(res, 404, { error: "Not found" }); return; }
    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  });
}

function safePublicPath(urlPathname) {
  const requested = urlPathname === "/" ? "/index.html" : urlPathname;
  const resolved = path.normalize(path.join(PUBLIC_DIR, requested));
  if (!resolved.startsWith(PUBLIC_DIR)) return null;
  return resolved;
}

/* ── HTTP Server ─────────────────────────────── */

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);

    // Universal endpoints (no birth data needed)
    if (req.method === "GET" && requestUrl.pathname === "/api/transits") {
      sendJson(res, 200, getTransitSnapshot());
      return;
    }

    if (req.method === "GET" && requestUrl.pathname === "/api/space-weather") {
      sendJson(res, 200, await getSpaceWeatherSnapshot());
      return;
    }

    // Geocode
    if (req.method === "GET" && requestUrl.pathname === "/api/geocode") {
      const query = requestUrl.searchParams.get("q");
      if (!query) { sendJson(res, 400, { error: "No query" }); return; }
      try {
        const geoRes = await fetchJson(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
        if (geoRes.length === 0) {
          sendJson(res, 200, { found: false });
        } else {
          sendJson(res, 200, { found: true, lat: Number(geoRes[0].lat), lng: Number(geoRes[0].lon), display: geoRes[0].display_name });
        }
      } catch (err) { sendJson(res, 500, { error: "Geocoding failed: " + err.message }); }
      return;
    }

    // Profile-required GET endpoints
    if (req.method === "GET" && requestUrl.pathname === "/api/natal") {
      const config = getConfig(requestUrl);
      if (!requireConfig(res, config)) return;
      sendJson(res, 200, getNatalChartSnapshot(config));
      return;
    }

    if (req.method === "GET" && requestUrl.pathname === "/api/vedic") {
      const config = getConfig(requestUrl);
      if (!requireConfig(res, config)) return;
      sendJson(res, 200, getVedicChartSnapshot(config));
      return;
    }

    if (req.method === "GET" && requestUrl.pathname === "/api/galactic") {
      const config = getConfig(requestUrl);
      if (!requireConfig(res, config)) return;
      sendJson(res, 200, getGalacticSnapshot(config));
      return;
    }

    if (req.method === "GET" && requestUrl.pathname === "/api/annual-forecast") {
      const config = getConfig(requestUrl);
      if (!requireConfig(res, config)) return;
      sendJson(res, 200, getAnnualForecastSkeleton(config));
      return;
    }

    if (req.method === "GET" && requestUrl.pathname === "/api/daily-reading") {
      const config = getConfig(requestUrl);
      if (!requireConfig(res, config)) return;
      sendJson(res, 200, await getDailyReadingSnapshot(config));
      return;
    }

    if (req.method === "GET" && requestUrl.pathname === "/api/destiny-matrix") {
      const birthDate = requestUrl.searchParams.get("birthDate");
      if (!birthDate) { sendJson(res, 200, { error: "no_profile" }); return; }
      sendJson(res, 200, calculateDestinyMatrix(birthDate));
      return;
    }

    // Tarot pull endpoint
    if (req.method === "GET" && requestUrl.pathname === "/api/tarot-pull") {
      const config = getConfig(requestUrl);
      if (!requireConfig(res, config)) return;
      const spread = requestUrl.searchParams.get("spread") || "three";
      sendJson(res, 200, pullTarotCards(config, spread));
      return;
    }

    // Tarot AI reading endpoint
    if (req.method === "POST" && requestUrl.pathname === "/api/tarot-reading") {
      const body = JSON.parse(await readBody(req));
      const config = configFromBody(body.profile);
      if (!config) { sendJson(res, 400, { error: "No birth data provided." }); return; }
      const natal = getNatalChartSnapshot(config);
      const bigThree = `${natal.bigThree.sun.sign} Sun, ${natal.bigThree.moon.sign} Moon, ${natal.bigThree.rising.sign} Rising`;
      const cardDescs = body.cards.map(c => {
        const dir = c.isReversed ? "REVERSED" : "UPRIGHT";
        return `${c.position}: ${c.name} (${dir})`;
      }).join("\n");
      const prompt = `You are a warm, intuitive tarot reader who speaks plainly — no theatrical mysticism, no "dear seeker" language. You are direct, insightful, and occasionally funny.

The querent has ${bigThree}.

They drew a ${body.spread}-card spread:
${cardDescs}

Give a reading that:
- Addresses each card in its position naturally (don't just list them mechanically)
- Connects the cards to each other — what story do they tell together?
- References their natal chart energy where it's relevant (don't force it)
- Is honest, not just positive — if the cards are heavy, say so
- Feels like a real person reading for them, not a template
- 3-5 paragraphs, conversational tone`;

      try {
        const reading = await callClaude(prompt);
        sendJson(res, 200, { reading });
      } catch (e) {
        sendJson(res, 500, { error: "Could not generate reading: " + e.message });
      }
      return;
    }

    // Claude generation endpoint
    if (req.method === "POST" && requestUrl.pathname === "/api/generate-reading") {
      const body = JSON.parse(await readBody(req));
      const config = configFromBody(body.profile);
      if (!config) { sendJson(res, 400, { error: "No birth data provided." }); return; }

      const type = body.type;
      const promptFn = GENERATE_PROMPTS[type];
      if (!promptFn) { sendJson(res, 400, { error: `Unknown reading type: ${type}` }); return; }

      try {
        const ctx = buildChartSummary(config);
        const prompt = promptFn(ctx, body.extra || {});
        const raw = await callClaude(prompt);

        // Try to parse as JSON if the prompt expects it
        const jsonTypes = ["chart-reading", "full-natal", "annual-forecast", "annual-months", "galactic-interpretation", "human-design", "destiny-matrix-reading", "personality"];
        if (jsonTypes.includes(type)) {
          try {
            // Strip markdown fences if Claude added them
            const cleaned = raw.replace(/^```json?\s*/i, "").replace(/\s*```$/i, "").trim();
            const parsed = JSON.parse(cleaned);
            sendJson(res, 200, { reading: parsed, generatedAt: new Date().toISOString() });
          } catch {
            // Return raw if JSON parse fails
            sendJson(res, 200, { reading: raw, generatedAt: new Date().toISOString(), rawText: true });
          }
        } else {
          sendJson(res, 200, { reading: raw, generatedAt: new Date().toISOString() });
        }
      } catch (err) {
        sendJson(res, 500, { error: "Generation failed: " + err.message });
      }
      return;
    }

    // Cosmic Ask (convenience wrapper)
    if (req.method === "POST" && requestUrl.pathname === "/api/cosmic-ask") {
      const body = JSON.parse(await readBody(req));
      const question = (body.question || "").trim();
      if (!question) { sendJson(res, 400, { error: "No question provided." }); return; }
      const config = configFromBody(body.profile);
      if (!config) { sendJson(res, 400, { error: "Set up your birth data first." }); return; }
      try {
        const ctx = buildChartSummary(config);
        const prompt = GENERATE_PROMPTS["cosmic-ask"](ctx, { question });
        const answer = await callClaude(prompt);
        sendJson(res, 200, { answer });
      } catch (err) {
        sendJson(res, 500, { error: "Could not consult the sky right now. " + err.message });
      }
      return;
    }

    // Static files
    if (req.method === "GET") {
      const filePath = safePublicPath(requestUrl.pathname);
      if (!filePath) { sendJson(res, 404, { error: "Not found" }); return; }
      sendFile(res, filePath);
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    sendJson(res, 500, { error: "Could not load cosmic data right now.", details: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`Cosmic Weather is running at http://localhost:${PORT}`);
});
