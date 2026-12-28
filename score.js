// Asks the database for scores and places, and shows a score in the side panel.
// This key is public on purpose: it can only read. Never put a secret key here.
const DATABASE = "https://aextehfkccshzizmcphu.supabase.co/rest/v1/";
const PUBLIC_KEY = "sb_publishable_uDOXSI3GRYqRn50wZ2iFbw_nDjUK0po";

const KIND_NAMES = {
  pharmacy: "Pharmacy", hospital: "Hospital", clinic: "Clinic", school: "School",
  market: "Market", mall: "Mall", supermarket: "Supermarket", transport: "Transport stop",
};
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
const FLOOD_NAMES = ["none mapped", "low", "medium", "high"];

async function askDatabase(path, options = {}) {
  const response = await fetch(DATABASE + path, {
    ...options,
    headers: { apikey: PUBLIC_KEY, "Content-Type": "application/json" },
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.message || `HTTP ${response.status}`);
  return answer;
}

function scoreSite(point, radius, signal) {
  return askDatabase("rpc/score_site", {
    method: "POST",
    body: JSON.stringify({ p_lat: point.lat, p_lng: point.lng, p_radius: radius }),
    signal,
  });
}

// The database sends at most 1,000 rows at a time.
async function loadPlaces() {
  const places = [];
  let page;
  do {
    page = await askDatabase(`places?select=kind,name,shape&order=id&limit=1000&offset=${places.length}`);
    places.push(...page);
  } while (page.length === 1000);
  return places;
}

// Names come from public map data, so they are always added as text, never as HTML.
function fillList(id, lines) {
  document.getElementById(id).replaceChildren(...lines.map((line) => {
    const item = document.createElement("li");
    item.append(line);
    return item;
  }));
}

function showScore({ overall, sample_weights, factors, facts }) {
  const isWarning = (factor) => factor.id === "flood" || factor.id === "land_use";
  const warnings = facts.unavailable.map(({ kind, name }) =>
    `This spot is mapped as ${UNAVAILABLE_NAMES[kind]}${name ? ` (${name})` : ""}, so it is probably not available. Ask the owner or City Hall.`);
  warnings.push(...factors.filter((f) => f.advice && isWarning(f)).map((f) => f.advice));
  const advice = factors.filter((f) => f.advice && !isWarning(f)).map((f) => f.advice);

  document.getElementById("overall").textContent = overall.toFixed(1);
  document.getElementById("sample-note").hidden = !sample_weights;
  document.getElementById("warnings-box").hidden = !warnings.length;
  document.getElementById("advice-box").hidden = !advice.length;
  fillList("warnings", warnings);
  fillList("advice", advice);
  fillList("factors", factors.map((factor) => {
    const row = document.createElement("div");
    const name = document.createElement("span");
    const score = document.createElement("span");
    const bar = document.createElement("div");
    row.className = "factor";
    bar.className = "bar";
    name.textContent = `${factor.label} (${Math.round(factor.weight * 100)}%)`;
    score.textContent = factor.score.toFixed(1);
    bar.style.setProperty("--score", `${factor.score}%`);
    row.append(name, score, bar);
    return row;
  }));
  const road = facts.main_road_name ? ` (${facts.main_road_name})` : "";
  fillList("facts", [
    `About ${facts.people.toLocaleString("en")} people, ${facts.seniors.toLocaleString("en")} of them 60 or older`,
    `Pharmacies: ${facts.pharmacies}` +
      (facts.pharmacies_outside_pasig ? `, plus ${facts.pharmacies_outside_pasig} just outside Pasig (not scored)` : ""),
    `Landmarks: ${facts.amenities}`,
    `Nearest main road: ${facts.main_road_m} m${road}`,
    `Flood level at the pin (100-year flood): ${FLOOD_NAMES[facts.flood_level]}`,
    `Zone at the pin: ${facts.zone ? `${ZONE_NAMES[facts.zone]} (${facts.zone})` : "unknown"}`,
  ]);
}
