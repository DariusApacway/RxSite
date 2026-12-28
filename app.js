const message = byId("message");
const radius = byId("radius");
const radiusText = byId("radius-text");
const result = byId("result");
const below = byId("below");

const RETAIL = { icon: "retail", color: "#b45309" };
const HEALTH = { icon: "health", color: "#dc2626" };
const KINDS = {
  pharmacy: { name: "Pharmacy", icon: "pharmacy", color: "#7c3aed" },
  hospital: { name: "Hospital", ...HEALTH }, clinic: { name: "Clinic", ...HEALTH },
  market: { name: "Market", ...RETAIL }, mall: { name: "Mall", ...RETAIL },
  supermarket: { name: "Supermarket", ...RETAIL },
  school: { name: "School", icon: "school", color: "#0f766e" },
  transport: { name: "Transport stop", icon: "transport", color: "#2563eb" },
};
const ZONE_COLORS = { listed: "#2f9e44", check: "#f2c94c", "not listed": "#868e96" };
const LAYERS = {
  barangays: { path: "barangays?select=name,shape&order=id", style: () => ({ color: "#3b5bdb", weight: 1.2, fill: false }) },
  roads: { path: "roads?select=shape&road_type=in.(motorway,trunk,primary,secondary)&order=id", style: () => ({ color: "#131c3a", weight: 2.5 }) },
  zoning: { path: "zoning_zones?select=drugstores,shape&order=id", style: (row) => ({ stroke: false, fillColor: ZONE_COLORS[row.drugstores], fillOpacity: 0.4 }) },
  flood: { path: "flood_zones?select=level,shape&order=id", style: (row) => ({ stroke: false, fillColor: ["", "#ffe066", "#ff9628", "#c81414"][row.level], fillOpacity: 0.45 }) },
};

const map = L.map("map", { zoomControl: false }).setView([14.576, 121.085], 13);
L.control.zoom({ position: "bottomleft" }).addTo(map);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
map.attributionControl.addAttribution(
  'City outline traced from the <a href="https://pasigcity.gov.ph/zoning-ordinance">Pasig City Zoning Map 2023</a>'
);
map.createPane("data").style.zIndex = 350; // data layers stay under the circle and markers

let pasig; // the city outline, once loaded
let pin;
let circle;
let barangays = [];
let places = []; // pharmacies and landmarks, once loaded
const markers = L.layerGroup().addTo(map);
const searchPlaces = new Map(); // text in the search list -> point
let timer;
let request; // the score being asked for, so an older answer never replaces a newer one

function barangayAt([lat, lng]) {
  return barangays.find(({ shape }) => shape.coordinates.some((part) => isInside(lat, lng, part[0])))?.name;
}

function markerIcon(symbol, color, size, className = "") {
  const element = make("div", `marker ${className}`, icon(symbol));
  element.style.cssText = `width:${size}px;height:${size}px;${color ? `color:${color}` : ""}`;
  return L.divIcon({ html: element, className: "", iconSize: [size, size] });
}

function placePin(point) {
  if (!pasig) return;
  if (!isInside(point.lat, point.lng, pasig)) {
    message.textContent = "That spot is outside Pasig City. Pick a place inside the blue outline.";
    return;
  }
  if (pin) {
    pin.setLatLng(point);
    circle.setLatLng(point);
  } else {
    pin = L.marker(point, { interactive: false, keyboard: false, zIndexOffset: 1000, alt: "Chosen site",
      icon: markerIcon("target", "", 36, "site") }).addTo(map);
    circle = L.circle(point, { radius: Number(radius.value), color: "#3b5bdb", weight: 2, dashArray: "6 5",
      fillOpacity: 0.1, interactive: false }).addTo(map);
  }
  result.hidden = true; // the old score belongs to the old pin
  below.hidden = true;
  byId("keep-a").disabled = false;
  showPinName();
  showPlaces();
  updateScore();
}

function siteName({ lat, lng }) {
  const barangay = barangayAt([lat, lng]);
  return barangay ? `Barangay ${barangay}` : "Chosen site";
}

function showPinName() {
  if (!pin) return;
  const { lat, lng } = pin.getLatLng();
  byId("place-name").textContent = siteName({ lat, lng });
  byId("place-point").textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

function updateScore() {
  clearTimeout(timer);
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  message.textContent = "Working out the score…";
  byId("empty").hidden = true;
  result.classList.add("old");
  below.classList.add("old");
  timer = setTimeout(async () => { // wait a moment, so dragging the slider asks only once
    try {
      const score = await scoreSite(pin.getLatLng(), Number(radius.value), signal);
      if (signal.aborted) return;
      showScore(score);
      result.hidden = below.hidden = false;
      result.classList.remove("old");
      below.classList.remove("old");
      message.textContent = "Score ready.";
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      result.hidden = below.hidden = true;
      byId("empty").hidden = false;
      message.textContent = "The score did not load. Check your internet, then click the map again.";
    }
  }, 300);
}

function showPlaces() {
  markers.clearLayers();
  if (!pin) return;
  const size = Number(radius.value);
  const nearby = places.filter((place) => map.distance(pin.getLatLng(), place.point) <= size);
  const crowded = nearby.length > 60; // too many for icons, so use small dots
  for (const { kind, name, point } of nearby) {
    const { icon: symbol, color, name: kindName } = KINDS[kind];
    const marker = crowded
      ? L.circleMarker(point, { radius: kind === "pharmacy" ? 7 : 4, color: "#fff", weight: 1.5, fillOpacity: 1,
        fillColor: color, bubblingMouseEvents: false })
      : L.marker(point, { keyboard: false, icon: markerIcon(symbol, color, 26),
        zIndexOffset: kind === "pharmacy" ? 500 : 0 });
    marker.bindPopup(make("span", "", `${name ?? "No name"} (${kindName})`)).addTo(markers);
  }
  const count = (...kinds) => nearby.filter((place) => kinds.includes(place.kind)).length;
  byId("within").textContent = `Within ${size < 1000 ? `${size} m` : `${size / 1000} km`}`;
  fillList("counts", [["Pharmacies", "pharmacy"], ["Hospitals", "hospital"], ["Clinics", "clinic"], ["Transport stops", "transport"]]
    .map(([title, kind]) => {
      const number = make("strong", "", count(kind));
      number.style.color = KINDS[kind].color;
      return make("span", "", number, title);
    }));
  const names = nearby.filter((place) => place.kind === "pharmacy").map((place) => place.name ?? "No name").sort();
  fillList("pharmacies", names.length ? names : ["None on the map"]);
}

// The middle of a curved barangay can be outside it, so take the nearest grid point that is inside.
function middleOf({ name, shape }) {
  const bounds = L.geoJSON(shape).getBounds();
  const middle = bounds.getCenter();
  const points = [middle];
  for (let y = 0.05; y < 1; y += 0.1) {
    for (let x = 0.05; x < 1; x += 0.1) {
      points.push(L.latLng(bounds.getSouth() + y * (bounds.getNorth() - bounds.getSouth()),
        bounds.getWest() + x * (bounds.getEast() - bounds.getWest())));
    }
  }
  return points.sort((a, b) => middle.distanceTo(a) - middle.distanceTo(b))
    .find(({ lat, lng }) => barangayAt([lat, lng]) === name && (!pasig || isInside(lat, lng, pasig))) ?? middle;
}

function fillSearch() {
  searchPlaces.clear();
  const add = (label, point) => {
    let unique = label;
    for (let i = 2; searchPlaces.has(unique); i++) unique = `${label} (${i})`;
    searchPlaces.set(unique, point);
  };
  for (const barangay of barangays) add(`Barangay ${barangay.name}`, middleOf(barangay));
  for (const { name, point } of places) {
    const barangay = name && barangayAt(point);
    if (barangay) add(`${name}, ${barangay}`, L.latLng(point));
  }
  byId("search-list").replaceChildren(...[...searchPlaces.keys()].map((label) => {
    const option = document.createElement("option");
    option.value = label;
    return option;
  }));
}

function search(exactOnly) {
  const text = byId("search-text").value.trim().toLowerCase();
  if (!text) return;
  const labels = [...searchPlaces.keys()];
  const label = labels.find((item) => item.toLowerCase() === text) ??
    (exactOnly ? undefined : labels.find((item) => item.toLowerCase().includes(text)));
  if (label) {
    byId("search-text").value = label;
    map.setView(searchPlaces.get(label), 16);
    placePin(searchPlaces.get(label));
  } else if (!exactOnly) {
    message.textContent = "No match. Try a barangay or a landmark in Pasig, or click the map.";
  }
}

async function toggleLayer(box) {
  if (box.value === "places") {
    if (box.checked) markers.addTo(map); else markers.remove();
    return;
  }
  const layer = LAYERS[box.value];
  try {
    layer.loading ??= askAll(layer.path);
    const rows = await layer.loading;
    layer.shown ??= L.layerGroup(rows.map((row) =>
      L.geoJSON(row.shape, { pane: "data", interactive: false, style: { ...layer.style(row) } })));
    if (box.checked) layer.shown.addTo(map); else layer.shown.remove();
  } catch (error) {
    console.error(error);
    layer.loading = undefined;
    box.checked = false;
    message.textContent = "That layer did not load. Check your internet and try again.";
  }
  const key = byId(`legend-${box.value}`);
  if (key) key.hidden = !box.checked;
}

function showRadius() {
  radiusText.textContent = `${radius.value} m`;
  if (!circle) return;
  circle.setRadius(Number(radius.value));
  showPlaces();
  updateScore();
}

map.on("click", (event) => placePin(event.latlng));
byId("centre-pin").addEventListener("click", () => placePin(map.getCenter()));
byId("about-open").addEventListener("click", () => byId("about").showModal());
byId("search").addEventListener("submit", (event) => { event.preventDefault(); search(false); });
byId("search-text").addEventListener("input", () => search(true)); // picking from the list
byId("layers").addEventListener("change", (event) => toggleLayer(event.target));
byId("layers").open = byId("legend").open = innerWidth > 640;
radius.addEventListener("input", showRadius);
showRadius(); // some browsers keep the old slider position after a refresh
document.querySelectorAll("#layers input").forEach((box) => { box.checked = box.defaultChecked; });

async function loadPasig() {
  try {
    const response = await fetch("data/pasig.geojson");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const outline = await response.json();
    const layer = L.geoJSON(outline, { interactive: false, style: { color: "#3b5bdb", fillOpacity: 0.03 } }).addTo(map);
    map.fitBounds(layer.getBounds());
    pasig = outline.geometry.coordinates[0];
    message.textContent = "Click the map to drop a pin.";
  } catch (error) {
    console.error(error);
    message.textContent = "The Pasig City outline did not load. Refresh the page to try again.";
  }
}
const outlineReady = loadPasig();

askDatabase("criteria?select=id,label,weight,is_sample&order=position").then(showWeights).catch((error) => {
  console.error(error);
  fillList("weights", ["The weights did not load. Refresh the page to try again."]);
});

LAYERS.barangays.loading = askAll(LAYERS.barangays.path);
Promise.all([LAYERS.barangays.loading, askAll("places?select=kind,name,shape&order=id"), outlineReady]).then(([areas, rows]) => {
  barangays = areas;
  places = rows.map(({ kind, name, shape }) =>
    ({ kind, name, point: [shape.coordinates[1], shape.coordinates[0]] }));
  showPinName();
  showPlaces();
  fillSearch();
}).catch((error) => {
  console.error(error);
  LAYERS.barangays.loading = undefined;
  message.textContent = "The places did not load. Refresh the page to try again.";
});
