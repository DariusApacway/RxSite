const message = document.getElementById("message");
const radius = document.getElementById("radius");
const radiusText = document.getElementById("radius-text");

const result = document.getElementById("result");

const map = L.map("map").setView([14.576, 121.085], 13);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
map.attributionControl.addAttribution(
  'City outline traced from the <a href="https://pasigcity.gov.ph/zoning-ordinance">Pasig City Zoning Map 2023</a>'
);

let pasig; // the city outline, once loaded
let pin;
let circle;
let places = []; // pharmacies and landmarks, once loaded
const markers = L.layerGroup().addTo(map);
let timer;
let request; // the score being asked for, so an older answer never replaces a newer one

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
    pin = L.marker(point, { interactive: false, keyboard: false, alt: "Chosen site" }).addTo(map);
    circle = L.circle(point, { radius: Number(radius.value), color: "#1c1c1c", weight: 2, fillOpacity: 0.05, interactive: false }).addTo(map);
  }
  result.hidden = true; // the old score belongs to the old pin
  showPlaces();
  updateScore();
}

function updateScore() {
  clearTimeout(timer);
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  message.textContent = "Working out the score…";
  result.classList.add("old");
  timer = setTimeout(async () => { // wait a moment, so dragging the slider asks only once
    try {
      const score = await scoreSite(pin.getLatLng(), Number(radius.value), signal);
      if (signal.aborted) return;
      showScore(score);
      result.hidden = false;
      result.classList.remove("old");
      message.textContent = "Score ready.";
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      result.hidden = true;
      message.textContent = "The score did not load. Check your internet, then click the map again.";
    }
  }, 300);
}

function showPlaces() {
  markers.clearLayers();
  if (!pin) return;
  const nearby = places.filter((place) =>
    map.distance(pin.getLatLng(), place.point) <= Number(radius.value));
  for (const { kind, name, point } of nearby) {
    const popup = document.createElement("span");
    popup.textContent = `${name ?? "No name"} (${KIND_NAMES[kind]})`;
    const isPharmacy = kind === "pharmacy";
    L.circleMarker(point, {
      radius: isPharmacy ? 8 : 5, color: "#fff", weight: 1.5, fillOpacity: 1,
      fillColor: isPharmacy ? "#b3261e" : "#1a56b0", bubblingMouseEvents: false,
    }).bindPopup(popup).addTo(markers);
  }
  const names = nearby.filter((place) => place.kind === "pharmacy").map((place) => place.name ?? "No name").sort();
  fillList("pharmacies", names.length ? names : ["None on the map"]);
}

map.on("click", (event) => placePin(event.latlng));
document.getElementById("centre-pin").addEventListener("click", () => placePin(map.getCenter()));

function showRadius() {
  radiusText.textContent = `${radius.value} m`;
  if (!circle) return;
  circle.setRadius(Number(radius.value));
  showPlaces();
  updateScore();
}
radius.addEventListener("input", showRadius);
showRadius(); // some browsers keep the old slider position after a refresh

async function loadPasig() {
  try {
    const response = await fetch("data/pasig.geojson");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const outline = await response.json();
    const layer = L.geoJSON(outline, { interactive: false, style: { color: "#1a56b0", fillOpacity: 0.05 } }).addTo(map);
    map.fitBounds(layer.getBounds());
    pasig = outline.geometry.coordinates[0];
    message.textContent = "No pin yet.";
  } catch (error) {
    console.error(error);
    message.textContent = "The Pasig City outline did not load. Refresh the page to try again.";
  }
}
loadPasig();

loadPlaces().then((rows) => {
  places = rows.map(({ kind, name, shape }) =>
    ({ kind, name, point: [shape.coordinates[1], shape.coordinates[0]] }));
  showPlaces();
}).catch((error) => {
  console.error(error);
  fillList("pharmacies", ["The list did not load. Refresh the page to try again."]);
});
