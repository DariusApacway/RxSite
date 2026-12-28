// Asks the database for data and scores, and shows a score on the page.
// This key is public on purpose: it can only read. Never put a secret key here.
const DATABASE = "https://aextehfkccshzizmcphu.supabase.co/rest/v1/";
const PUBLIC_KEY = "sb_publishable_uDOXSI3GRYqRn50wZ2iFbw_nDjUK0po";

const UNAVAILABLE_NAMES = {
  government: "a government site", school: "a school", hospital: "a hospital",
  religious: "a religious site", cemetery: "a cemetery", park: "a park or sports area",
  utility: "a utility site", industrial: "a large industrial site", gated: "a gated subdivision",
};
const ZONE_NAMES = {
  "C-1 to C-3": "commercial", "R-1": "residential", "R-2 to R-4": "residential",
  "R-5": "high-rise residential", SHZ: "social housing", PUD: "planned development",
  "I-3": "heavy industrial", GIZ: "institutional", PRZ: "parks and recreation",
  UTS: "utilities and transport", TZ: "tourism", CZ: "cemetery", WZ: "water",
};
const FLOOD_NAMES = ["No mapped flood", "Low flood level", "Medium flood level", "High flood level"];

const byId = (id) => document.getElementById(id);

async function askDatabase(path, options = {}) {
  const response = await fetch(DATABASE + path, {
    ...options,
    headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.message || `HTTP ${response.status}`);
  return answer;
}

// The database sends at most 1,000 rows at a time. The path must include an order.
async function askAll(path) {
  const rows = [];
  let page;
  do {
    page = await askDatabase(`${path}&limit=1000&offset=${rows.length}`);
    rows.push(...page);
  } while (page.length === 1000);
  return rows;
}

function scoreSite(point, radius, signal) {
  return askDatabase("rpc/score_site", {
    method: "POST",
    body: JSON.stringify({ p_lat: point.lat, p_lng: point.lng, p_radius: radius }),
    signal,
  });
}

// Names come from public map data, so text is always added as text, never as HTML.
function make(tag, className, ...content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...content);
  return element;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}

function fillList(id, items) {
  byId(id).replaceChildren(...items.map((item) => make("li", "", item)));
}

// PLACEHOLDER bands, like the weights: 70 and up, 40 to 69, below 40.
function band(score) {
  if (score >= 70) return { label: "Favorable", tone: "var(--good)", ring: "#22a35a" };
  if (score >= 40) return { label: "Moderate", tone: "var(--fair)", ring: "#e0a21b" };
  return { label: "Low", tone: "var(--low)", ring: "#ef5350" };
}

function factorRow({ id, label }, detail, value, percent, tone) {
  const row = make("div", "factor",
    make("span", "icon", icon(id)),
    make("div", "", make("b", "", label), ...(detail ? [make("small", "", detail)] : [])),
    make("span", "value", value),
    make("div", "bar"));
  row.style.setProperty("--score", `${percent}%`);
  if (tone) row.style.setProperty("--tone", tone);
  return row;
}

function showWeights(criteria) {
  byId("sample-note").hidden = !criteria.some((factor) => factor.is_sample);
  fillList("weights", criteria.map((factor) => {
    const percent = Math.round(factor.weight * 100);
    return factorRow(factor, "", `${percent}%`, percent);
  }));
}

const isWarning = (factor) => factor.id === "flood" || factor.id === "land_use";

// A short plain sentence for each factor.
function describe(facts) {
  const number = (value) => value.toLocaleString("en");
  const zone = facts.zone ? `${ZONE_NAMES[facts.zone]} zone (${facts.zone})` : "unknown zone";
  const outside = facts.pharmacies_outside_pasig;
  const pharmacies = (count) => `${count} ${count === 1 ? "pharmacy" : "pharmacies"}`;
  return {
    population: `About ${number(facts.people)} people, ${number(facts.seniors)} aged 60 or older`,
    accessibility: `Main road ${number(facts.main_road_m)} m away${facts.main_road_name ? ` (${facts.main_road_name})` : ""}`,
    competition: `${pharmacies(facts.pharmacies)} nearby${outside ? `, plus ${outside} outside Pasig (not scored)` : ""}. Fewer is better`,
    land_use: zone[0].toUpperCase() + zone.slice(1),
    flood: `${FLOOD_NAMES[facts.flood_level]} at the pin (100-year flood)`,
    amenities: `${facts.amenities} landmarks nearby`,
  };
}

function warningsOf({ factors, facts }) {
  return [
    ...facts.unavailable.map(({ kind, name }) => ["Probably not available",
      `This spot is mapped as ${UNAVAILABLE_NAMES[kind]}${name ? ` (${name})` : ""}. Ask the owner or City Hall.`]),
    ...factors.filter((factor) => factor.advice && isWarning(factor)).map((factor) => [`Warning: ${factor.label}`, factor.advice]),
  ];
}

function showScore({ overall, factors, facts }) {
  const details = describe(facts);
  fillList("factors", factors.map((factor) => {
    const { label, tone } = band(factor.score);
    const row = factorRow(factor, details[factor.id], factor.score.toFixed(1), factor.score, tone);
    row.append(make("span", "label", label));
    return row;
  }));

  const lines = warningsOf({ factors, facts }).map((warning) => ["alert", "var(--low)", ...warning]);
  const warned = lines.length > 0;
  lines.push(...factors.filter((factor) => factor.advice && !isWarning(factor)).map((factor) => ["tip", "var(--fair)", factor.label, factor.advice]));
  const strong = factors.filter((factor) => factor.score >= 70);
  if (strong.length) {
    lines.push(["good", "var(--good)", "Strong points", `${strong.map((factor) => factor.label).join(", ")}.`]);
  }
  byId("summary").replaceChildren(...lines.map(([symbol, tone, title, text]) => {
    const item = make("li", "", icon(symbol), make("div", "", make("b", "", title), text));
    item.style.setProperty("--tone", tone);
    return item;
  }));

  const { label, tone, ring } = band(overall);
  byId("overall").textContent = overall.toFixed(1);
  byId("ring").style.setProperty("--score", `${overall}%`);
  byId("ring").style.setProperty("--ring", ring);
  byId("badge").textContent = warned ? "Check warnings first" : label;
  byId("badge").style.setProperty("--tone", warned ? "var(--low)" : tone);
  byId("verdict").textContent = {
    Favorable: "Strong compared with the rest of Pasig.",
    Moderate: "Mixed compared with the rest of Pasig.",
    Low: "Weak compared with the rest of Pasig.",
  }[label];
  const count = facts.pharmacies + facts.pharmacies_outside_pasig;
  byId("context").textContent = `${details.land_use} with about ${facts.people.toLocaleString("en")} people ` +
    `and ${count} ${count === 1 ? "pharmacy" : "pharmacies"} in the circle. ${FLOOD_NAMES[facts.flood_level]} at the pin.`;
}
