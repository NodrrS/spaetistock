/**
 * Name und Adresse der App an einer Stelle. Früher „SpätiStock“ – technische Kennungen
 * (Speicherschlüssel auf den Handys, Sicherungsformat, Projektnamen bei Supabase und
 * Cloudflare) heißen bewusst weiter so, sonst gingen Daten verloren.
 *
 * Außerhalb von TypeScript steht der Name noch in: app.config.ts, public/manifest.json,
 * supabase/templates/*.html und den Betreffzeilen in supabase/config.toml.
 */
export const APP_NAME = 'SpätiHelp';

/** Öffentliche Adresse der App (Einladungslinks). */
export const APP_URL = 'https://app.spaeti.help';
