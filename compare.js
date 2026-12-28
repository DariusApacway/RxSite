// Compares Site A (kept by the user) with Site B (the current pin), always at the same radius.
let siteA; // the point the user kept
let markerA;
let comparing; // the comparison being loaded, so an older answer never replaces a newer one

function showView(view) {
  comparing?.abort();
  byId("analysis").hidden = view !== "analysis";
  byId("compare").hidden = view !== "compare";
  for (const name of ["analysis", "compare"]) {
    if (name === view) byId(`${name}-open`).setAttribute("aria-current", "page");
    else byId(`${name}-open`).removeAttribute("aria-current");
  }
  scrollTo(0, 0);
  if (view === "analysis") map.invalidateSize(); // the window may have changed while the map was hidden
}

function keepSiteA() {
  siteA = pin.getLatLng();
  if (markerA) {
    markerA.setLatLng(siteA);
  } else {
    const badge = make("div", "marker site-a", "A");
    markerA = L.marker(siteA, { interactive: false, keyboard: false, zIndexOffset: 900, alt: "Site A",
      icon: L.divIcon({ html: badge, className: "", iconSize: [30, 30] }) }).addTo(map);
  }
  byId("site-a").textContent = `Site A: ${siteName(siteA)}. Now drop another pin, then open Compare Locations.`;
}

function compareCell(text, detail, higher) {
  const cell = make("td", higher ? "higher" : "", make("span", "value", text));
  if (higher) cell.append(make("span", "tag", "▲ Higher"));
  if (detail) cell.append(make("small", "", detail));
  return cell;
}

function rowTitle(...content) {
  const title = make("th", "", ...content);
  title.scope = "row";
  return title;
}

function scoreRow(title, scores, details) {
  const shown = scores.map((score) => score.toFixed(1)); // compare what people see, so equal numbers never get a winner
  return make("tr", "", rowTitle(...title), ...shown.map((text, i) =>
    compareCell(text, details[i], Number(text) > Number(shown[1 - i]))));
}

function showComparison(sites, scores) {
  const size = Number(radius.value);
  const head = make("tr", "", make("td"), ...sites.map((point, i) => {
    const title = make("th", "", `Site ${"AB"[i]}: ${siteName(point)}`, make("small", "", `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`));
    title.scope = "col";
    return title;
  }));
  byId("compare-head").replaceChildren(head);

  const details = scores.map(({ facts }) => describe(facts));
  const warnings = scores.map(warningsOf);
  const overall = scores.map((score) => score.overall);
  byId("compare-rows").replaceChildren(
    scoreRow(["Overall score"], overall, overall.map((score) => band(score).label)),
    ...scores[0].factors.map((factor) => scoreRow(
      [factor.label, make("small", "", `${Math.round(factor.weight * 100)}% of the score`)],
      scores.map(({ factors }) => factors.find(({ id }) => id === factor.id).score),
      details.map((detail) => detail[factor.id]))),
    make("tr", "", rowTitle("Warnings"), ...warnings.map((list) => list.length
      ? make("td", "", ...list.map(([title, text]) => make("p", "", make("b", "", title), text)))
      : make("td", "", "None found"))));

  const [a, b] = overall.map((score) => Number(score.toFixed(1)));
  const winner = a > b ? 0 : 1;
  let verdict = a === b ? "Both sites have the same overall score."
    : `Site ${"AB"[winner]} scores higher overall, by ${Math.abs(a - b).toFixed(1)} points.`;
  if (a === b ? warnings.some((list) => list.length) : warnings[winner].length) {
    verdict += a === b ? " Check the warnings before choosing." : " But check its warnings before choosing it.";
  }
  byId("compare-verdict").textContent = verdict;
  byId("compare-note").hidden = !scores[0].sample_weights;
  byId("compare-message").textContent = `Both sites use a radius of ${size} m.`;
  byId("comparison").hidden = false;
}

async function openCompare() {
  showView("compare");
  const status = byId("compare-message");
  byId("comparison").hidden = true;
  if (!siteA) {
    status.textContent = "Choose two sites first. On the map, drop a pin and press \"Keep as Site A\", then drop another pin.";
    return;
  }
  const siteB = pin.getLatLng();
  if (siteA.equals(siteB)) {
    status.textContent = "Site A is kept. Go back to the map and drop another pin for Site B.";
    return;
  }
  comparing = new AbortController();
  const { signal } = comparing;
  status.textContent = "Comparing the two sites…";
  const sites = [siteA, siteB];
  try {
    const scores = await Promise.all(sites.map((point) => scoreSite(point, Number(radius.value), signal)));
    if (!signal.aborted) showComparison(sites, scores);
  } catch (error) {
    if (signal.aborted) return;
    console.error(error);
    status.textContent = "The comparison did not load. Check your internet, then open Compare Locations again.";
  }
}

byId("keep-a").addEventListener("click", keepSiteA);
byId("compare-open").addEventListener("click", openCompare);
byId("analysis-open").addEventListener("click", () => showView("analysis"));
byId("compare-back").addEventListener("click", () => showView("analysis"));
