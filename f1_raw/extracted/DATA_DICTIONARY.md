# TracingInsights F1 stats: data dictionary

F1DB v2026.23.0, data through 2026-12-06.
Source pages and methodology: https://tracinginsights.com/stats/data and https://tracinginsights.com/stats/methodology.
CSV files are UTF-8, comma-separated, with a header row; numbers are plain (no grouping), dates YYYY-MM-DD, ids match the page URLs.

## drivers.csv (F1 drivers: career totals)

Every driver in F1DB since 1950 (race entrants plus drivers who only took part in practice) with nationality, date of birth and career totals.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

| Column | Description |
| --- | --- |
| `id` | TracingInsights / F1DB driver id |
| `name` | Display name |
| `full_name` | Full name |
| `abbreviation` | Three-letter code |
| `permanent_number` | Permanent car number |
| `date_of_birth` | YYYY-MM-DD |
| `nationality` | Nationality (country id) |
| `country_of_birth` | Country of birth (id) |
| `race_entries` | Championship Grands Prix entered |
| `race_starts` | Championship Grands Prix started |
| `wins` | Race wins |
| `podiums` | Top-three race finishes |
| `poles` | Pole positions |
| `fastest_laps` | Fastest laps |
| `points` | Championship points as scored at the time |
| `championships` | World championship titles |
| `url` | Driver page |

## constructors.csv (F1 constructors: career totals)

Every Formula 1 constructor since 1950 with its country and career totals.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

| Column | Description |
| --- | --- |
| `id` | Constructor id |
| `name` | Display name |
| `full_name` | Full name |
| `country` | Country id |
| `race_entries` | Championship Grands Prix entered |
| `race_starts` | Championship Grands Prix started |
| `wins` | Race wins |
| `podiums` | Top-three race finishes |
| `poles` | Pole positions |
| `fastest_laps` | Fastest laps |
| `points` | Championship points as scored at the time |
| `championships` | World championship titles |
| `url` | Constructor page |

## circuits.csv (F1 circuits)

Every circuit that has hosted a championship Grand Prix: type, direction, location, length and races held.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

| Column | Description |
| --- | --- |
| `id` | Circuit id |
| `name` | Display name |
| `full_name` | Full name |
| `type` | RACE, ROAD or STREET |
| `direction` | CLOCKWISE or ANTI_CLOCKWISE |
| `place` | Place name |
| `country` | Country id |
| `length_km` | Current layout length in km |
| `turns` | Corners on the current layout |
| `races_held` | Championship races held |
| `first_year` | First championship race |
| `last_year` | Latest championship race |
| `url` | Circuit page |

## grands-prix.csv (F1 Grands Prix)

Every championship Grand Prix title with its country, races held and different winners.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

| Column | Description |
| --- | --- |
| `id` | Grand Prix id |
| `name` | Display name |
| `full_name` | Full name |
| `country` | Country id |
| `races_held` | Championship races held |
| `first_year` | First championship race |
| `last_year` | Latest championship race |
| `different_winners` | Different race winners |
| `url` | Grand Prix page |

## races.csv (F1 races: results summary)

Every championship race since 1950, plus the scheduled rounds of the current season: date, Grand Prix, circuit, laps, distance, winner, winning constructor and pole sitter.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

| Column | Description |
| --- | --- |
| `year` | Season |
| `round` | Round in the season |
| `date` | Race date, YYYY-MM-DD |
| `grand_prix` | Grand Prix id |
| `official_name` | Official race name |
| `circuit` | Circuit id |
| `laps` | Race laps |
| `distance_km` | Race distance in km |
| `winner` | Winning driver id(s), `;`-separated for shared drives; empty before the race |
| `winning_constructor` | Winning constructor id |
| `pole_sitter` | Pole position driver id |
| `url` | Race page |

## seasons.csv (F1 seasons and champions)

Every championship season: races, drivers and constructors taking part, and the drivers’ and constructors’ champions (constructors’ title from 1958).

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

| Column | Description |
| --- | --- |
| `year` | Season |
| `races` | Championship races |
| `drivers` | Drivers entered |
| `constructors` | Constructors entered |
| `drivers_champion` | Drivers’ champion id |
| `constructors_champion` | Constructors’ champion id (none before 1958) |
| `url` | Season page |

## street-standings.csv (F1 street-circuit standings, every season)

Each season’s drivers’ and constructors’ tables counting only the races at street circuits, sprints there included. Seasons without such a race (1952, 1953 and 2020) have no rows, and constructors start in 1958. Not an official championship.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

| Column | Description |
| --- | --- |
| `year` | Season |
| `table` | drivers or constructors |
| `position` | Place in the table; empty for an excluded entry |
| `tied` | true when the place is shared, else false |
| `status` | DSQ or EX for an entry excluded from that season’s championship, else empty |
| `driver_id` | Driver id; empty on constructor rows |
| `constructor_id` | Constructor id; empty on driver rows |
| `engine_manufacturer_id` | Engine maker id; empty on driver rows |
| `name` | Display name of the driver, or of the constructor and engine |
| `points` | Grand Prix points at street circuits, plus the sprint points of those weekends |
| `starts` | Grands Prix started at street circuits; empty on constructor rows |
| `wins` | Grand Prix wins at street circuits |
| `podiums` | Top-three Grand Prix finishes at street circuits (constructors: every car) |
| `races_counted` | Street-circuit Grands Prix run that season |
| `season_complete` | true when every race of the season has been run; false while the season is running, when first place is a lead and not a title |
| `url` | Street-circuit standings page of the season |

## sprint-standings.csv (F1 sprint standings, 2021 onwards)

Each season’s drivers’ and constructors’ tables counting only the sprint races, at any circuit. Not an official championship.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

| Column | Description |
| --- | --- |
| `year` | Season |
| `table` | drivers or constructors |
| `position` | Place in the table; empty for an excluded entry |
| `tied` | true when the place is shared, else false |
| `status` | DSQ or EX for an entry excluded from that season’s championship, else empty |
| `driver_id` | Driver id; empty on constructor rows |
| `constructor_id` | Constructor id; empty on driver rows |
| `engine_manufacturer_id` | Engine maker id; empty on driver rows |
| `name` | Display name of the driver, or of the constructor and engine |
| `points` | Sprint points |
| `starts` | Sprints started; empty on constructor rows |
| `wins` | Sprint wins |
| `podiums` | Top-three sprint finishes (constructors: every car) |
| `races_counted` | Sprints run that season |
| `season_complete` | true when every race of the season has been run; false while the season is running, when first place is a lead and not a title |
| `url` | Sprint standings page of the season |

## records.zip (F1 records tables)

Every records leaderboard on /stats/records as its own CSV, plus an index of the tables with their methodology and coverage. Tables built on the 1950–1981 lap leaders (Wikipedia, CC BY-SA 4.0) are left out: they stay on the /stats pages.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

`index.csv` (domain, table, title, value and context labels, methodology, coverage, rows, file) and one `<domain>/<table>.csv` per table (rank, name, value, context, url, then any extra columns the table shows).

## tracinginsights-f1-stats.zip (All files in one zip)

Every file above in one archive, with a data dictionary and the licence.

Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: F1DB (CC BY 4.0), compiled by TracingInsights.

The CSV files above, `records/` as in `records.zip`, `DATA_DICTIONARY.md` and `LICENSE.txt`.
