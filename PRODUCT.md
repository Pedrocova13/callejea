# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/JS ES modules without framework or bundler (same pattern as the owner's earlier project `sintonia`), MapLibre GL + OpenFreeMap, Cloudflare Pages + Pages Functions, Workers AI. Decided with the owner during brainstorming (2026-12-04).

## Users

Travellers walking a city with their phone in one hand, often in strong sun, sometimes without mobile data abroad. Also people planning a trip from home. Spanish speakers first (the owner is in Chile; test cities: Santiago, Valparaíso, a European city).

## Product Purpose

A pocket tour guide: it knows where you are and explains the interesting places around you (what it is, its history, why it is worth it, a curious fact), can read it aloud, lets you save places into a day route and keeps working offline for saved cities. Success: someone walking a new city learns the story of what they pass without opening five apps.

## Positioning

Free, public, no account, no tracking. Every explanation comes from open sources (Wikipedia, Wikivoyage, Wikidata, OpenStreetMap) and shows where it came from; an optional AI "guide voice" only rewrites those sources and never adds facts.

## Operating Context

Used while walking: glanceable, one-handed, interrupted constantly. Audio is used with earphones while looking at the place. Planning happens at home on the same phone or a laptop. Abroad, data may be off: saved cities must work fully offline.

## Capabilities and Constraints

- Nearby places with GPS (only after the user taps "Cerca de mí", with an explanation first), list + map, sorted by distance.
- Place sheet: explanation, photo, hours/price only if a source has them, directions via Google/Apple Maps, source and licence.
- Audio guide (Web Speech API), optional walk mode alerts with the app open.
- City search for planning; "Mi viaje" stored in the browser, grouped by zone, with a day route.
- Offline save of a city or trip (texts, photos, map within OpenFreeMap's limits).
- Explanations in Spanish, optionally English; interface Spanish only.
- Low battery and data use: no continuous GPS outside walk mode, photos ≤ 640 px.
- Location never stored on any server of ours.

## Brand Commitments

Name: **Callejea** (from *callejear*, to wander the streets). Interface copy in natural, neutral Spanish, addressing the user as *tú* (confirmed by the owner), understandable in Chile, Spain or Mexico, and not sounding machine-written. Design of its own, with a feeling of travel and discovery, but clear; must not look like a template.

## Evidence on Hand

No photographs, logos or testimonials of our own. All imagery is the places' own photos from Wikimedia Commons with author and licence. No user numbers, reviews or ratings exist and none may be invented.

## Product Principles

1. The source is always visible; nothing is invented.
2. Works in the street: one hand, sun, bad signal.
3. Ask for location only when it is needed, and say why.
4. Saved means usable without data.
5. Clarity first, then delight.

## Accessibility & Inclusion

WCAG 2.2 AA, usable with TalkBack/VoiceOver, touch targets ≥ 48 px, base text ≥ 17 px, high contrast for direct sun, optional dark mode, reduced motion respected.
