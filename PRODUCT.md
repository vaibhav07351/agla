# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

The trip viewer (the page opened from a share link) is a web page served by the Go API, viewed
in any phone browser.

## Users

- **Rider:** a Delhi NCR metro or rail commuter, often tired or dozing, phone in hand or pocket,
  frequently underground with no signal. Job: not miss their stop.
- **Person waiting** (family member or friend): opens a share link in any phone browser, with no
  app and no account. Job: know where the rider is and when to leave home or reach the station.

## Product Purpose

Agla wakes metro riders one stop before their station, working underground and offline, and lets
the person waiting follow the trip on a web link. Free, no accounts. v1 covers Delhi NCR rail
(DMRC including Airport Express, Rapid Metro Gurugram, Noida Aqua Line, Namo Bharat, Meerut
Metro), Android first. Success: the rider never misses a stop, and the person waiting is not
left guessing.

## Positioning

Knows the rider's station underground with no signal, from phone sensors and the timetable,
rather than depending on GPS or a network connection.

## Operating Context

- Worked example used across docs and tests: Riya, Yellow Line, Kashmere Gate 9:02 to Hauz Khas
  (13 stops, all underground), alarm at Green Park 9:26; her sister Meera follows the link.
- Riders use the app on crowded trains, often one-handed and half awake.
- The person waiting usually opens the link from WhatsApp on a phone.

## Capabilities and Constraints

- English and Hindi everywhere; Hindi station names use Western digits.
- Offline first: the alarm, map and station estimate never depend on the network; only sharing
  does.
- Light theme by default, with Light / Dark / System in settings.
- Metro line colours are city data, not theme colours.
- Sharing sends stations only, never raw location; links expire with the trip and can be
  stopped at any time.
- Station-to-station times are estimated from distance until real timetable data arrives.

## Brand Commitments

- Name: Agla (Hindi: अगला, "next"). Tagline: "Sleep. We'll wake you one stop early."
- Existing app identity: amber brand colour, Baloo 2 for display text and Hind for body text
  (`frontend/src/theme/`), app icon and splash in `frontend/assets/`.

## Evidence on Hand

- Delhi NCR city pack: 19 lines, 335 stations (`frontend/src/features/cities/data/`).
- No users, testimonials or ride recordings yet; do not invent any.

## Product Principles

1. Never miss the stop: the alarm beats everything else.
2. Readable at arm's length, half awake, in a crowd.
3. Honest about certainty: always say "estimated" or "live".
4. Share as little as needed, for as short a time as needed.
