const message = document.getElementById("message");
const radius = document.getElementById("radius");
const radiusText = document.getElementById("radius-text");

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
    circle = L.circle(point, { radius: Number(radius.value), color: "#b3261e", interactive: false }).addTo(map);
  }
  message.textContent = `Pin placed at ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}.`;
}

map.on("click", (event) => placePin(event.latlng));
document.getElementById("centre-pin").addEventListener("click", () => placePin(map.getCenter()));

function showRadius() {
  radiusText.textContent = `${radius.value} m`;
  if (circle) circle.setRadius(Number(radius.value));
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
