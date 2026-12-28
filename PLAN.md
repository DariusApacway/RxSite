# RxSite plan

Status: plan approved by the user, 2026-12-28. Open decisions below are still open. No code until the user says go.

## What it does
A visitor, without logging in, pins a site in Pasig City, sets a radius, and gets:
- a 0-100 score for each of six factors, plus an overall score
- map markers for pharmacies and landmarks
- one plain advice sentence for each low factor
- a side-by-side comparison of two sites

Left out: logins, saved results, AI scoring, ranking many sites, admin page.

## Tools
- Plain HTML, CSS and JavaScript, with Leaflet + OpenStreetMap for the map
- Supabase (PostgreSQL + PostGIS); one database function computes the score
- Git + GitHub, published with GitHub Pages
- Decided 2026-12-28: the user left the choice to us. The paper still says PHP, MySQL and Python and must be updated to match.

## Screens
1. Map: pin, radius, scores, markers, advice
2. Compare: Site A and Site B
3. About the data: sources, dates, credits, limits

## Tables
| Table | Holds |
|---|---|
| barangays | shape, population, seniors (60+) |
| flood_zones | shape, level |
| zoning_zones | shape, zone, whether drugstores are listed |
| unavailable_areas | shape, kind, name: land that is probably not available |
| roads | line, road type |
| places | pharmacies and landmarks: name, type, point |
| criteria | weight, low-score limit, advice sentence |
| cutoffs | measurement that scores 0 and measurement that scores 100 |

## Scoring
All cut-offs and weights are PLACEHOLDERS until expert (AHP) judgments exist.

| Factor | Rule |
|---|---|
| Accessibility | average of: main road 500 m away = 0 to 50 m = 100; roads 5 to 20 km per km2 |
| Population | average of: 8,000 to 36,000 people per km2; 800 to 2,300 seniors per km2 |
| Competition | 5 or more pharmacies per 10,000 people = 0, none = 100; pharmacies just outside Pasig are reported but not scored |
| Land use | zone at the pin: drugstores listed = 100, check = 50, not listed = 0 |
| Flood | level at the pin: none 100, low 70, medium 35, high 0 |
| Amenities | 0 to 30 hospitals, clinics, schools, markets, malls, supermarkets and transport stops per km2 |

- Overall = each score x its weight, added together.
- The number ranges come from about the 10th and 90th percentile of 250 random places in Pasig (500 m radius), rounded. They compare a site with the rest of Pasig; they do not prove business success.
- Test on 2026-12-28: 45 sites matched a separate calculation within 0.05 points. At 500 m, the middle score was 52 for 200 random places and 62 for the 136 mapped pharmacies. This is only a sense check, since the weights are samples.
- PLACEHOLDER weights, made up on 2026-12-28 so the system can be built and tested. They are not from experts or a study and must be replaced by AHP results before any score is presented as a finding:

| Factor | Placeholder weight |
|---|---|
| Population | 25% |
| Accessibility | 20% |
| Competition | 20% |
| Land use | 15% |
| Flood | 10% |
| Amenities | 10% |

- The site must show a visible "sample weights" note until they are replaced.
- Bad flood or zoning always shows a warning, even when the overall score is good.
- A pin on an unavailable area (added at the user's request, 2026-12-28) shows a "probably not available" warning. It does not change the score, and it never claims to know who owns the land.
- Pins outside Pasig are rejected. Only the part of the circle inside Pasig counts.
- Barangay population is assumed to be spread evenly inside each barangay.
- Suggested radius: 250 m to 2 km, starting at 500 m.

## Data
| Data | Source | Status |
|---|---|---|
| Flood | https://huggingface.co/datasets/bettergovph/project-noah-hazard-maps (third-party copy of Project NOAH, ODbL) | checked, works |
| Zoning | https://pasigcity.gov.ph/zoning-ordinance (image; no reuse licence seen) | partial: trace the zones that allow drugstores from the official map |
| Population by age | https://data.humdata.org/dataset/popn-single-year-age-sex-and-barangay-census-2020 (CC BY) | checked, all 30 barangays |
| Barangay shapes | https://data.humdata.org/dataset/cod-ab-phl (CC BY-IGO) | checked, all 30; fitted to the city outline |
| Roads, amenities | OpenStreetMap (ODbL) | available |
| Pharmacies | OpenStreetMap (136 in Pasig on 2026-12-28) | partial: group to check with pharmacy-checklist.csv |

### File check, 2026-12-28
- Census: 30 barangays, 803,159 people (same as the PSA report), 59,618 seniors aged 60+.
- Match census to boundaries by barangay name. The codes differ; all 30 names are identical.
- City outline: traced from the city's 2023 Official Zoning Map (34.4 km2 including rivers). The PSA/NAMRIA outline (31.3 km2) and OpenStreetMap (30.8 km2) both leave out land in eastern Dela Paz, Manggahan and Kalawaan that the city's map includes.
- Barangay lines: PSA/NAMRIA shapes fitted to that outline. Leftover land joined the nearest barangay. They do not match the city's map exactly.
- Effect on population: using OpenStreetMap's barangay lines instead changes the people counted in a 500 m circle by 8% typically and 39% at worst (200 random places); in a 1 km circle, 6% typically and 22% at worst. State this as a limitation in the paper.
- Scripts used for the outline are in raw/boundary-work (not in Git).
- Flood gap, fixed: the Metro Manila file stops at the old boundary, so eastern Pasig was filled from the Rizal file of the same source (that strip is 89-100% flood-prone). Whole city now: none 27.8%, low 11.1%, medium 32.6%, high 28.5%. After simplifying, 91.6% of 37,336 test spots keep the same level and 7.3% move by one level. State this in the paper.
- Roads: OpenStreetMap copy of 2026-12-28, about 460 km of public roads in Pasig. About 107 km tagged private (mostly gated subdivisions) is left out because customers cannot freely use it; footpaths and service lanes (such as driveways) are left out too. Main road = motorway, trunk, primary or secondary. Main roads are kept up to 500 m past the city border. State this in the paper.
- Places: OpenStreetMap copy of 2026-12-28, Pasig plus 2 km around it (the largest radius). 136 pharmacies in Pasig, 352 with the surroundings. Medical supply shops are not counted as pharmacies. Repeated points for the same place were joined. OpenStreetMap is volunteer-made, so the group must check pharmacy-checklist.csv before the counts are treated as complete.
- For step 6: population is known only inside Pasig, so near the border "pharmacies per 10,000 people" must not divide pharmacies outside Pasig by people inside it.
- Zoning: traced by colour from the 2023 Official Zoning Map picture. Away from zone edges, 40,587 test spots all matched the picture; edges are smoothed and roads take the zone beside them. C-1, C-2, C-3 and SHZ list drugstores. PUD, R-5 and TZ are mixed use, marked "check". R-1 to R-4, I-3, GIZ, PRZ, UTS, CZ and WZ do not list them. "Not listed" is our reading of the ordinance, not a legal ruling: users must confirm with City Hall.
- Zoning reality check: 112 of the 136 mapped pharmacies (82%) are in zones that list drugstores, which cover about 24% of the city.
- Unavailable areas: OpenStreetMap land use (government, schools, hospitals, religious, cemeteries, parks, utilities, industrial sites of 5,000 m2 or more, gated subdivisions). A subdivision counts as gated if tagged so, or if 60% or more of its road length is private. This is NOT land ownership: titles are not public map data. Malls are not included because pharmacies can rent there.
- Raw downloads are in temporary storage, not in this folder or Git. They can be downloaded again from the links above.

## How we work
For every step: make one change, test it in the browser, fix it, commit, push. Do not start the next step until this one works.

## Build steps
0. Permanent folder: OneDrive\Desktop\RxSite (done). Add a short CLAUDE.md that says "follow PLAN.md".
1. Add .gitignore, make the first commit, push to GitHub. (done)
2. Map with pin and radius, tested with a simple local web server. (done)
3. Development database: barangays and population, read-only for visitors. (supabase/01_barangays.sql) (done)
4. Flood (supabase/02_flood_zones.sql), roads (supabase/03_roads.sql), places (supabase/04_places.sql) (done)
5. Zoning and unavailable areas (supabase/05_land.sql) (done)
6. Scoring function, checked against sites worked out separately. (supabase/06_scoring.sql) (done)
7. Scores, markers and advice on screen. (done)
   New look added after step 7, based on the group's design picture: three columns, map layers, legend and search. Weights are shown but not adjustable (they come from experts), the radius stays at 2 km (the data ends there), and there is no Recommendations tab (outside the plan). The words Favorable (70+), Moderate (40+) and Low are PLACEHOLDER bands.
8. Two-site comparison. (done)
9. Check every item of the ISO 25010 form.
10. Create the live database from the same SQL files, publish on GitHub Pages, test the public link, export a backup.

## Safety
- The Supabase URL and public key are visible in the browser. That is normal. Row Level Security with read-only access protects the data.
- Never put the service role key or database password in the site, in Git or in a chat.
- The database function checks its inputs (inside Pasig, radius within limits).
- Before running SQL that deletes or replaces data, export a backup first.
- Git does not back up the database. Export it regularly.
- GitHub Pages on a free account needs a PUBLIC repository: anyone can read the code and its history. Do not commit the thesis paper, personal details, or the city's zoning image unless reuse is allowed.
- Free Supabase allows two active projects, exactly enough for development and live. Projects pause after about a week without use, so open the live one before the defense.

## Open decisions
1. Who gives the AHP judgments, and how many people?
2. Flood map: 100-year? (suggested; matches NOAH's public site)
3. Radius limits and starting value
