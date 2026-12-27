import { useState, useEffect } from 'react';
import { PublicPlayer } from '../types';

export type CaricatureSetId = 'legends-riso' | 'icons-gouache' | 'modern-cel';

export const CARICATURE_SET_LABELS: Record<CaricatureSetId, string> = {
  'legends-riso': '90s Risograph Set',
  'icons-gouache': 'Editorial Gouache Set',
  'modern-cel': 'Modern Indie Set',
};

export const ILLUSTRATED_CARICATURE_SETS: Record<string, CaricatureSetId> = {
  // Set 1 — 80s/90s Legends (Style B: 90s Risograph / Halftone Zine Print)
  'michael-jordan': 'legends-riso',
  'magic-johnson': 'legends-riso',
  'larry-bird': 'legends-riso',
  'kareem-abdul-jabbar': 'legends-riso',
  'hakeem-olajuwon': 'legends-riso',
  'shaquille-oneal': 'legends-riso',
  'charles-barkley': 'legends-riso',
  'scottie-pippen': 'legends-riso',
  'dennis-rodman': 'legends-riso',
  'wilt-chamberlain': 'legends-riso',
  'bill-russell': 'legends-riso',
  'julius-erving': 'legends-riso',
  'isiah-thomas': 'legends-riso',

  // Set 2 — 2000s/2010s Icons (Style A: Editorial Ink & Flat Gouache)
  'lebron-james': 'icons-gouache',
  'kobe-bryant': 'icons-gouache',
  'tim-duncan': 'icons-gouache',
  'dirk-nowitzki': 'icons-gouache',
  'stephen-curry': 'icons-gouache',
  'james-harden': 'icons-gouache',

  // Set 3 — Current 2020s Stars (Style C: Modern Cel-Shaded Indie)
  'nikola-jokic': 'modern-cel',
};

function slugifyPlayerName(name?: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function resolveCaricatureArt(player: PublicPlayer): { id: string; set: CaricatureSetId } | null {
  if (player.id && ILLUSTRATED_CARICATURE_SETS[player.id]) {
    return { id: player.id, set: ILLUSTRATED_CARICATURE_SETS[player.id] };
  }
  const slug = slugifyPlayerName(player.name);
  if (slug && ILLUSTRATED_CARICATURE_SETS[slug]) {
    return { id: slug, set: ILLUSTRATED_CARICATURE_SETS[slug] };
  }
  return null;
}

type SkinTone = 'fair' | 'light' | 'tan' | 'medium' | 'brown' | 'deep';
type FaceShape = 'oval' | 'wide' | 'long' | 'square' | 'round';
type HairStyle =
  | 'bald'
  | 'short-fade'
  | 'high-top'
  | 'afro'
  | 'curly-top'
  | 'braids'
  | 'dreads'
  | 'euro-flop'
  | 'shaggy-blonde'
  | 'buzz'
  | 'mohawk-fade'
  | 'dyed-neon'
  | 'tall-fade'
  | 'parted-classic';
type FacialHair =
  | 'none'
  | 'stubble'
  | 'goatee'
  | 'full-beard'
  | 'mega-beard'
  | 'mustache'
  | 'chinstrap';
type BrowStyle = 'focused' | 'intense' | 'unibrow' | 'arched' | 'chill';
type MouthStyle = 'smirk' | 'grin' | 'intense' | 'tongue' | 'mouthguard' | 'stoic';
type Accessory = 'headband' | 'goggles' | 'earring';

interface CaricatureSpec {
  skin: SkinTone;
  face: FaceShape;
  hair: HairStyle;
  hairColor?: string;
  beard: FacialHair;
  brow?: BrowStyle;
  mouth?: MouthStyle;
  accessories?: Accessory[];
}

const SKIN_PALETTES: Record<SkinTone, { base: string; shade: string; blush: string }> = {
  fair: { base: '#F4D5BE', shade: '#E2B495', blush: '#E9967A' },
  light: { base: '#E8BC98', shade: '#CFA079', blush: '#D98569' },
  tan: { base: '#D19A6D', shade: '#B57D51', blush: '#C46D52' },
  medium: { base: '#B5784B', shade: '#965E37', blush: '#A4583D' },
  brown: { base: '#8B5634', shade: '#6E4023', blush: '#7D412A' },
  deep: { base: '#5E3821', shade: '#472816', blush: '#5C311E' },
};

const CURATED_SPECS: Record<string, CaricatureSpec> = {
  // All-Time Legends & Icons
  'michael jordan': { skin: 'brown', face: 'oval', hair: 'bald', beard: 'none', brow: 'intense', mouth: 'tongue', accessories: ['earring'] },
  'lebron james': { skin: 'brown', face: 'square', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'stoic', accessories: ['headband'] },
  'kareem abdul-jabbar': { skin: 'brown', face: 'long', hair: 'bald', beard: 'mustache', brow: 'chill', mouth: 'stoic', accessories: ['goggles'] },
  'kobe bryant': { skin: 'medium', face: 'oval', hair: 'bald', beard: 'none', brow: 'arched', mouth: 'focused' as MouthStyle },
  'shaquille o\'neal': { skin: 'deep', face: 'wide', hair: 'bald', beard: 'goatee', brow: 'intense', mouth: 'grin' },
  'magic johnson': { skin: 'brown', face: 'round', hair: 'short-fade', beard: 'mustache', brow: 'arched', mouth: 'grin' },
  'larry bird': { skin: 'fair', face: 'oval', hair: 'shaggy-blonde', hairColor: '#D6A85E', beard: 'mustache', brow: 'focused', mouth: 'smirk' },
  'tim duncan': { skin: 'tan', face: 'long', hair: 'buzz', beard: 'none', brow: 'chill', mouth: 'stoic' },
  'hakeem olajuwon': { skin: 'deep', face: 'long', hair: 'short-fade', beard: 'mustache', brow: 'focused', mouth: 'stoic' },
  'bill russell': { skin: 'deep', face: 'square', hair: 'buzz', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'wilt chamberlain': { skin: 'deep', face: 'long', hair: 'short-fade', beard: 'full-beard', brow: 'arched', mouth: 'stoic', accessories: ['headband'] },
  'dirk nowitzki': { skin: 'fair', face: 'long', hair: 'shaggy-blonde', hairColor: '#DFB66A', beard: 'stubble', brow: 'focused', mouth: 'grin' },
  'kevin garnett': { skin: 'deep', face: 'long', hair: 'bald', beard: 'goatee', brow: 'intense', mouth: 'intense' },
  'allen iverson': { skin: 'medium', face: 'oval', hair: 'braids', beard: 'goatee', brow: 'focused', mouth: 'smirk', accessories: ['headband'] },
  'dwyane wade': { skin: 'brown', face: 'square', hair: 'short-fade', beard: 'chinstrap', brow: 'focused', mouth: 'smirk' },
  'charles barkley': { skin: 'brown', face: 'wide', hair: 'bald', beard: 'goatee', brow: 'arched', mouth: 'grin' },
  'scottie pippen': { skin: 'deep', face: 'square', hair: 'high-top', beard: 'none', brow: 'focused', mouth: 'stoic' },
  'dennis rodman': { skin: 'brown', face: 'oval', hair: 'dyed-neon', hairColor: '#E11D48', beard: 'none', brow: 'intense', mouth: 'grin', accessories: ['earring'] },
  'julius erving': { skin: 'brown', face: 'oval', hair: 'afro', beard: 'mustache', brow: 'chill', mouth: 'smirk' },
  'karl malone': { skin: 'brown', face: 'wide', hair: 'bald', beard: 'goatee', brow: 'intense', mouth: 'stoic' },
  'john stockton': { skin: 'fair', face: 'oval', hair: 'parted-classic', hairColor: '#5B4030', beard: 'none', brow: 'focused', mouth: 'stoic' },
  'reggie miller': { skin: 'tan', face: 'long', hair: 'bald', beard: 'none', brow: 'arched', mouth: 'smirk' },
  'ray allen': { skin: 'medium', face: 'oval', hair: 'bald', beard: 'none', brow: 'focused', mouth: 'stoic' },
  'isiah thomas': { skin: 'brown', face: 'round', hair: 'short-fade', beard: 'none', brow: 'arched', mouth: 'grin' },
  'carmelo anthony': { skin: 'tan', face: 'round', hair: 'braids', beard: 'goatee', brow: 'chill', mouth: 'smirk', accessories: ['headband'] },
  'tracy mcgrady': { skin: 'brown', face: 'long', hair: 'short-fade', beard: 'goatee', brow: 'chill', mouth: 'stoic' },
  'vince carter': { skin: 'brown', face: 'oval', hair: 'bald', beard: 'goatee', brow: 'intense', mouth: 'grin' },
  'chris paul': { skin: 'medium', face: 'round', hair: 'short-fade', beard: 'goatee', brow: 'focused', mouth: 'smirk' },
  'steve nash': { skin: 'fair', face: 'oval', hair: 'shaggy-blonde', hairColor: '#8B6239', beard: 'stubble', brow: 'focused', mouth: 'grin' },
  'jason kidd': { skin: 'light', face: 'round', hair: 'bald', beard: 'stubble', brow: 'focused', mouth: 'stoic' },
  'yao ming': { skin: 'light', face: 'wide', hair: 'parted-classic', hairColor: '#1E1A18', beard: 'none', brow: 'focused', mouth: 'grin' },
  'pau gasol': { skin: 'fair', face: 'long', hair: 'euro-flop', hairColor: '#3B2C22', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'tony parker': { skin: 'light', face: 'oval', hair: 'buzz', beard: 'stubble', brow: 'focused', mouth: 'smirk' },
  'manu ginobili': { skin: 'fair', face: 'oval', hair: 'bald', beard: 'stubble', brow: 'focused', mouth: 'grin' },
  'ben wallace': { skin: 'deep', face: 'square', hair: 'afro', beard: 'full-beard', brow: 'intense', mouth: 'stoic', accessories: ['headband'] },
  'horace grant': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'none', brow: 'focused', mouth: 'stoic', accessories: ['goggles'] },
  'amare stoudemire': { skin: 'brown', face: 'long', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'stoic', accessories: ['goggles'] },
  'amar\'e stoudemire': { skin: 'brown', face: 'long', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'stoic', accessories: ['goggles'] },
  'james worthy': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'mustache', brow: 'focused', mouth: 'smirk', accessories: ['goggles'] },
  'dikembe mutombo': { skin: 'deep', face: 'long', hair: 'buzz', beard: 'goatee', brow: 'intense', mouth: 'grin' },
  'patrick ewing': { skin: 'deep', face: 'square', hair: 'short-fade', beard: 'mustache', brow: 'intense', mouth: 'intense' },
  'david robinson': { skin: 'brown', face: 'square', hair: 'high-top', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'gary payton': { skin: 'brown', face: 'oval', hair: 'bald', beard: 'goatee', brow: 'intense', mouth: 'smirk' },
  'clyde drexler': { skin: 'brown', face: 'oval', hair: 'bald', beard: 'mustache', brow: 'focused', mouth: 'smirk' },
  'dominique wilkins': { skin: 'deep', face: 'square', hair: 'short-fade', beard: 'mustache', brow: 'intense', mouth: 'grin' },
  'dwight howard': { skin: 'deep', face: 'wide', hair: 'short-fade', beard: 'full-beard', brow: 'arched', mouth: 'grin' },
  'derrick rose': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'goatee', brow: 'focused', mouth: 'stoic' },
  'blake griffin': { skin: 'light', face: 'square', hair: 'short-fade', hairColor: '#A94F2A', beard: 'stubble', brow: 'intense', mouth: 'stoic' },
  'rajon rondo': { skin: 'deep', face: 'oval', hair: 'buzz', beard: 'goatee', brow: 'focused', mouth: 'stoic', accessories: ['headband'] },
  'russell westbrook': { skin: 'brown', face: 'square', hair: 'short-fade', beard: 'chinstrap', brow: 'intense', mouth: 'intense' },
  'klay thompson': { skin: 'light', face: 'oval', hair: 'short-fade', beard: 'goatee', brow: 'chill', mouth: 'stoic', accessories: ['headband'] },
  'draymond green': { skin: 'brown', face: 'wide', hair: 'buzz', beard: 'full-beard', brow: 'intense', mouth: 'intense' },

  // Modern Superstars & Current 2026-27 Pool
  'stephen curry': { skin: 'light', face: 'oval', hair: 'curly-top', beard: 'goatee', brow: 'focused', mouth: 'mouthguard' },
  'kevin durant': { skin: 'brown', face: 'long', hair: 'short-fade', beard: 'full-beard', brow: 'chill', mouth: 'stoic' },
  'giannis antetokounmpo': { skin: 'deep', face: 'long', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'grin' },
  'nikola jokic': { skin: 'fair', face: 'wide', hair: 'buzz', hairColor: '#6E5544', beard: 'stubble', brow: 'chill', mouth: 'smirk' },
  'luka doncic': { skin: 'fair', face: 'round', hair: 'euro-flop', hairColor: '#634A38', beard: 'stubble', brow: 'arched', mouth: 'smirk', accessories: ['headband'] },
  'victor wembanyama': { skin: 'medium', face: 'long', hair: 'tall-fade', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'shai gilgeous-alexander': { skin: 'tan', face: 'oval', hair: 'braids', beard: 'goatee', brow: 'chill', mouth: 'smirk', accessories: ['headband'] },
  'james harden': { skin: 'brown', face: 'round', hair: 'mohawk-fade', beard: 'mega-beard', brow: 'chill', mouth: 'stoic' },
  'anthony davis': { skin: 'brown', face: 'long', hair: 'short-fade', beard: 'full-beard', brow: 'unibrow', mouth: 'stoic', accessories: ['headband'] },
  'kawhi leonard': { skin: 'brown', face: 'square', hair: 'braids', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'joel embiid': { skin: 'deep', face: 'wide', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'smirk' },
  'jayson tatum': { skin: 'tan', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'jaylen brown': { skin: 'brown', face: 'square', hair: 'high-top', beard: 'full-beard', brow: 'intense', mouth: 'stoic' },
  'anthony edwards': { skin: 'brown', face: 'square', hair: 'curly-top', beard: 'chinstrap', brow: 'intense', mouth: 'grin' },
  'devin booker': { skin: 'light', face: 'oval', hair: 'short-fade', beard: 'stubble', brow: 'focused', mouth: 'smirk' },
  'donovan mitchell': { skin: 'brown', face: 'oval', hair: 'curly-top', beard: 'full-beard', brow: 'focused', mouth: 'grin' },
  'kyrie irving': { skin: 'brown', face: 'oval', hair: 'curly-top', beard: 'full-beard', brow: 'focused', mouth: 'smirk', accessories: ['headband'] },
  'damian lillard': { skin: 'medium', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'jimmy butler': { skin: 'brown', face: 'square', hair: 'dreads', beard: 'goatee', brow: 'intense', mouth: 'smirk', accessories: ['headband'] },
  'jalen brunson': { skin: 'brown', face: 'round', hair: 'braids', beard: 'full-beard', brow: 'focused', mouth: 'stoic', accessories: ['headband'] },
  'trae young': { skin: 'tan', face: 'oval', hair: 'curly-top', beard: 'goatee', brow: 'arched', mouth: 'smirk' },
  'ja morant': { skin: 'medium', face: 'oval', hair: 'dreads', beard: 'goatee', brow: 'intense', mouth: 'grin' },
  'paolo banchero': { skin: 'tan', face: 'square', hair: 'curly-top', beard: 'chinstrap', brow: 'focused', mouth: 'stoic', accessories: ['headband'] },
  'scottie barnes': { skin: 'brown', face: 'round', hair: 'dreads', beard: 'stubble', brow: 'arched', mouth: 'grin' },
  'chet holmgren': { skin: 'fair', face: 'long', hair: 'parted-classic', hairColor: '#7A593E', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'cooper flagg': { skin: 'fair', face: 'oval', hair: 'euro-flop', hairColor: '#6E5039', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'jarrett allen': { skin: 'brown', face: 'oval', hair: 'afro', beard: 'full-beard', brow: 'chill', mouth: 'grin' },
  'alex caruso': { skin: 'fair', face: 'oval', hair: 'bald', beard: 'stubble', brow: 'focused', mouth: 'intense', accessories: ['headband'] },
  'derrick white': { skin: 'light', face: 'oval', hair: 'bald', beard: 'full-beard', brow: 'focused', mouth: 'smirk', accessories: ['headband'] },
  'zion williamson': { skin: 'brown', face: 'wide', hair: 'short-fade', beard: 'chinstrap', brow: 'intense', mouth: 'grin' },
  'lamelo ball': { skin: 'light', face: 'oval', hair: 'curly-top', hairColor: '#2B201A', beard: 'stubble', brow: 'arched', mouth: 'smirk' },
  'cade cunningham': { skin: 'medium', face: 'oval', hair: 'curly-top', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'tyrese haliburton': { skin: 'light', face: 'long', hair: 'braids', beard: 'goatee', brow: 'arched', mouth: 'grin' },
  'tyrese maxey': { skin: 'brown', face: 'round', hair: 'dreads', beard: 'none', brow: 'arched', mouth: 'grin' },
  'domantas sabonis': { skin: 'fair', face: 'wide', hair: 'buzz', hairColor: '#6E4E37', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'alperen sengun': { skin: 'fair', face: 'oval', hair: 'euro-flop', hairColor: '#3A2C23', beard: 'stubble', brow: 'focused', mouth: 'smirk' },
  'bam adebayo': { skin: 'deep', face: 'square', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'stoic' },
  'austin reaves': { skin: 'fair', face: 'oval', hair: 'euro-flop', hairColor: '#4A382B', beard: 'stubble', brow: 'focused', mouth: 'smirk' },
  'paul george': { skin: 'tan', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'chill', mouth: 'smirk' },
  'karl-anthony towns': { skin: 'light', face: 'round', hair: 'curly-top', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'rudy gobert': { skin: 'light', face: 'long', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'evan mobley': { skin: 'medium', face: 'long', hair: 'short-fade', beard: 'stubble', brow: 'chill', mouth: 'stoic' },
  'franz wagner': { skin: 'fair', face: 'long', hair: 'euro-flop', hairColor: '#8B6542', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'darius garland': { skin: 'medium', face: 'oval', hair: 'curly-top', beard: 'goatee', brow: 'focused', mouth: 'grin' },
  'jaren jackson jr.': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'smirk' },
  'jaylen williams': { skin: 'brown', face: 'oval', hair: 'dreads', beard: 'goatee', brow: 'chill', mouth: 'grin' },
  'jalen williams': { skin: 'brown', face: 'oval', hair: 'dreads', beard: 'goatee', brow: 'chill', mouth: 'grin' },
  'de\'aaron fox': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'goatee', brow: 'focused', mouth: 'smirk' },
  'mikal bridges': { skin: 'brown', face: 'long', hair: 'short-fade', beard: 'goatee', brow: 'chill', mouth: 'grin' },
  'og anunoby': { skin: 'deep', face: 'square', hair: 'buzz', beard: 'stubble', brow: 'chill', mouth: 'stoic' },
  'amen thompson': { skin: 'medium', face: 'oval', hair: 'dreads', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'ausar thompson': { skin: 'medium', face: 'oval', hair: 'dreads', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'pascal siakam': { skin: 'deep', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'grin' },
  'lauri markkanen': { skin: 'fair', face: 'long', hair: 'shaggy-blonde', hairColor: '#9C7A52', beard: 'stubble', brow: 'focused', mouth: 'smirk' },
  'jamal murray': { skin: 'light', face: 'round', hair: 'curly-top', beard: 'goatee', brow: 'focused', mouth: 'smirk' },
  'aaron gordon': { skin: 'tan', face: 'square', hair: 'braids', beard: 'full-beard', brow: 'intense', mouth: 'stoic' },
  'jrue holiday': { skin: 'brown', face: 'oval', hair: 'braids', beard: 'full-beard', brow: 'chill', mouth: 'stoic' },
  'kristaps porzingis': { skin: 'fair', face: 'long', hair: 'parted-classic', hairColor: '#8B6B4E', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'brandon ingram': { skin: 'brown', face: 'long', hair: 'dreads', beard: 'goatee', brow: 'chill', mouth: 'stoic' },
  'desmond bane': { skin: 'tan', face: 'square', hair: 'buzz', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'brook lopez': { skin: 'light', face: 'wide', hair: 'short-fade', beard: 'full-beard', brow: 'arched', mouth: 'grin' },
  'mike conley': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'al horford': { skin: 'tan', face: 'oval', hair: 'buzz', beard: 'full-beard', brow: 'focused', mouth: 'grin' },
  'dylan harper': { skin: 'light', face: 'oval', hair: 'curly-top', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'ben simmons': { skin: 'light', face: 'long', hair: 'buzz', beard: 'stubble', brow: 'chill', mouth: 'stoic' },
  'kyle kuzma': { skin: 'tan', face: 'oval', hair: 'dyed-neon', hairColor: '#D6B15E', beard: 'stubble', brow: 'chill', mouth: 'smirk' },
  'jordan poole': { skin: 'tan', face: 'oval', hair: 'curly-top', beard: 'mustache', brow: 'arched', mouth: 'smirk' },
};

function normalizeLookupName(name = '') {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hashStr(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getSpecForPlayer(player: PublicPlayer): CaricatureSpec {
  const key = normalizeLookupName(player.name || '');
  if (key && CURATED_SPECS[key]) return CURATED_SPECS[key];

  // Deterministic editorial fallback for any of the 5,200+ historical/modern players
  const h = hashStr(key || player.id || 'hooper');
  const skins: SkinTone[] = ['fair', 'light', 'tan', 'medium', 'brown', 'deep'];
  const bigPos = player.primaryPos === 'C' || player.primaryPos === 'PF';
  const faces: FaceShape[] = bigPos
    ? ['wide', 'long', 'square', 'oval']
    : ['oval', 'round', 'long', 'square'];
  const hairs: HairStyle[] = [
    'short-fade',
    'buzz',
    'curly-top',
    'bald',
    'braids',
    'dreads',
    'parted-classic',
    'high-top',
    'afro',
    'euro-flop',
  ];
  const beards: FacialHair[] = ['none', 'stubble', 'goatee', 'full-beard', 'mustache', 'chinstrap'];
  const brows: BrowStyle[] = ['focused', 'intense', 'arched', 'chill'];
  const mouths: MouthStyle[] = ['smirk', 'grin', 'stoic', 'intense'];
  const skin = skins[h % skins.length];
  const hairColor =
    skin === 'fair' && (h >> 5) % 3 === 0
      ? '#7C583B'
      : skin === 'fair' && (h >> 6) % 4 === 0
      ? '#B48850'
      : '#1B1816';
  const accessories: Accessory[] = (h >> 12) % 6 === 0 ? ['headband'] : [];

  return {
    skin,
    face: faces[(h >> 3) % faces.length],
    hair: hairs[(h >> 7) % hairs.length],
    hairColor,
    beard: beards[(h >> 10) % beards.length],
    brow: brows[(h >> 14) % brows.length],
    mouth: mouths[(h >> 16) % mouths.length],
    accessories,
  };
}

function getFaceDimensions(shape: FaceShape) {
  switch (shape) {
    case 'wide':
      return { rx: 22, ry: 23, cy: 49 };
    case 'long':
      return { rx: 17, ry: 25.5, cy: 48 };
    case 'square':
      return { rx: 20, ry: 23, cy: 49 };
    case 'round':
      return { rx: 21, ry: 21.5, cy: 50 };
    default:
      return { rx: 19, ry: 23.5, cy: 49 };
  }
}

export function PlayerCaricature({
  player,
  size = 'md',
}: {
  player: PublicPlayer;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const art = resolveCaricatureArt(player);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [art?.id]);

  const sizeClass =
    size === 'xs'
      ? 'h-8 w-8'
      : size === 'sm'
      ? 'h-10 w-10'
      : size === 'lg'
      ? 'h-32 w-32'
      : 'h-20 w-20';

  if (art && !imgFailed) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden rounded-md border border-[#D6D3CB] bg-[#F4F2EC] shadow-2xs ${sizeClass}`}
        title={`${player.name || 'Player'} • ${CARICATURE_SET_LABELS[art.set]}`}
      >
        <img
          src={`/caricatures/${art.id}.jpg`}
          alt={player.name || 'Basketball Player'}
          className="h-full w-full object-cover object-center"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  const spec = getSpecForPlayer(player);
  const skin = SKIN_PALETTES[spec.skin];
  const hairCol = spec.hairColor || '#1A1715';
  const teamBg = player.teamColor && /^#[0-9a-fA-F]{6}$/.test(player.teamColor) ? player.teamColor : '#334155';
  const accent = player.secondaryColor && /^#[0-9a-fA-F]{6}$/.test(player.secondaryColor) ? player.secondaryColor : '#F59E0B';
  const dims = getFaceDimensions(spec.face);
  const isTiny = size === 'xs' || size === 'sm';
  const inkW = isTiny ? 3 : 2.3;
  const mouthStyle = (spec.mouth || 'smirk') as string;
  const acc = new Set(spec.accessories || []);
  const jerseyNum = (player.jersey || '').slice(0, 2);

  const earX = dims.rx - 1;
  const headTop = dims.cy - dims.ry;
  const jawY = dims.cy + dims.ry;

  const safeId = `pc_${hashStr(player.id || player.name || 'x').toString(36)}_${size}`;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-md border border-[#D6D3CB] bg-[#F7F6F2] shadow-2xs ${sizeClass}`}
      title={player.name || 'Player'}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
        <defs>
          <clipPath id={safeId}>
            <rect width="100" height="100" rx="6" />
          </clipPath>
        </defs>

        <g clipPath={`url(#${safeId})`}>
          {/* Warm editorial backdrop with subtle team tint */}
          <rect width="100" height="100" fill="#F4F2EC" />
          <circle cx="50" cy="46" r="46" fill={teamBg} opacity="0.16" />
          <path d="M0 78 L100 62 L100 100 L0 100 Z" fill={teamBg} opacity="0.1" />

          {/* Back hair layer (afro / dreads / shaggy) */}
          {spec.hair === 'afro' && (
            <circle cx="50" cy={headTop + 13} r="30" fill={hairCol} stroke="#141413" strokeWidth={inkW} />
          )}
          {spec.hair === 'dreads' && (
            <g fill={hairCol} stroke="#141413" strokeWidth={inkW * 0.75} strokeLinecap="round">
              <path d={`M${50 - dims.rx - 2} ${dims.cy - 10} Q${50 - dims.rx - 7} ${dims.cy + 14} ${50 - dims.rx - 1} ${dims.cy + 24}`} />
              <path d={`M${50 - dims.rx + 2} ${dims.cy - 8} Q${50 - dims.rx - 3} ${dims.cy + 16} ${50 - dims.rx + 3} ${dims.cy + 26}`} />
              <path d={`M${50 + dims.rx + 2} ${dims.cy - 10} Q${50 + dims.rx + 7} ${dims.cy + 14} ${50 + dims.rx + 1} ${dims.cy + 24}`} />
              <path d={`M${50 + dims.rx - 2} ${dims.cy - 8} Q${50 + dims.rx + 3} ${dims.cy + 16} ${50 + dims.rx - 3} ${dims.cy + 26}`} />
            </g>
          )}
          {spec.hair === 'shaggy-blonde' && (
            <path
              d={`M${50 - dims.rx - 4} ${dims.cy + 12} Q${50 - dims.rx - 8} ${headTop} 50 ${headTop - 4} Q${50 + dims.rx + 8} ${headTop} ${50 + dims.rx + 4} ${dims.cy + 12} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.85}
            />
          )}

          {/* Shoulders & Team Jersey */}
          <path
            d="M12 104 Q16 74 36 70 L64 70 Q84 74 88 104 Z"
            fill={teamBg}
            stroke="#141413"
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {/* Jersey neckline trim */}
          <path
            d="M36 70 Q50 86 64 70 L58 69 Q50 80 42 69 Z"
            fill={accent}
            stroke="#141413"
            strokeWidth={inkW * 0.7}
          />
          {/* Neck */}
          <path
            d="M41 64 L41 75 Q50 81 59 75 L59 64 Z"
            fill={skin.shade}
            stroke="#141413"
            strokeWidth={inkW * 0.85}
          />
          {/* Jersey number on chest */}
          {!isTiny && jerseyNum && (
            <text
              x="50"
              y="95"
              textAnchor="middle"
              fill="#FFFFFF"
              stroke="#141413"
              strokeWidth="0.8"
              fontSize="14"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              {jerseyNum}
            </text>
          )}

          {/* Ears */}
          <ellipse cx={50 - earX} cy={dims.cy + 2} rx="4.5" ry="6" fill={skin.shade} stroke="#141413" strokeWidth={inkW * 0.85} />
          <ellipse cx={50 + earX} cy={dims.cy + 2} rx="4.5" ry="6" fill={skin.shade} stroke="#141413" strokeWidth={inkW * 0.85} />
          {acc.has('earring') && (
            <circle cx={50 - earX - 1.2} cy={dims.cy + 9} r="2.6" fill="none" stroke="#D97706" strokeWidth="1.9" />
          )}

          {/* Head */}
          {spec.face === 'square' ? (
            <rect
              x={50 - dims.rx}
              y={headTop}
              width={dims.rx * 2}
              height={dims.ry * 2}
              rx="14"
              fill={skin.base}
              stroke="#141413"
              strokeWidth={inkW}
            />
          ) : (
            <ellipse
              cx="50"
              cy={dims.cy}
              rx={dims.rx}
              ry={dims.ry}
              fill={skin.base}
              stroke="#141413"
              strokeWidth={inkW}
            />
          )}

          {/* Soft cheek warmth & jaw shading */}
          <ellipse cx={50 - dims.rx * 0.55} cy={dims.cy + 6} rx="4.5" ry="2.6" fill={skin.blush} opacity="0.24" />
          <ellipse cx={50 + dims.rx * 0.55} cy={dims.cy + 6} rx="4.5" ry="2.6" fill={skin.blush} opacity="0.24" />
          <path
            d={`M${50 - dims.rx + 4} ${dims.cy + 6} Q50 ${jawY - 1} ${50 + dims.rx - 4} ${dims.cy + 6}`}
            fill="none"
            stroke={skin.shade}
            strokeWidth="2.5"
            opacity="0.32"
          />

          {/* Top Hair Layer */}
          {spec.hair === 'short-fade' && (
            <path
              d={`M${50 - dims.rx + 1} ${dims.cy - 6} Q${50 - dims.rx} ${headTop - 2} 50 ${headTop - 3} Q${50 + dims.rx} ${headTop - 2} ${50 + dims.rx - 1} ${dims.cy - 6} Q50 ${headTop + 10} ${50 - dims.rx + 1} ${dims.cy - 6} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.85}
            />
          )}
          {spec.hair === 'buzz' && (
            <path
              d={`M${50 - dims.rx + 2} ${dims.cy - 8} Q50 ${headTop - 1} ${50 + dims.rx - 2} ${dims.cy - 8} Q50 ${headTop + 8} ${50 - dims.rx + 2} ${dims.cy - 8} Z`}
              fill={hairCol}
              opacity="0.82"
            />
          )}
          {spec.hair === 'high-top' && (
            <path
              d={`M${50 - dims.rx + 2} ${headTop + 14} L${50 - dims.rx + 4} ${headTop - 10} Q50 ${headTop - 13} ${50 + dims.rx - 4} ${headTop - 10} L${50 + dims.rx - 2} ${headTop + 14} Q50 ${headTop + 7} ${50 - dims.rx + 2} ${headTop + 14} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.9}
              strokeLinejoin="round"
            />
          )}
          {spec.hair === 'tall-fade' && (
            <path
              d={`M${50 - dims.rx + 2} ${headTop + 15} Q${50 - dims.rx + 1} ${headTop - 10} 50 ${headTop - 11} Q${50 + dims.rx - 1} ${headTop - 10} ${50 + dims.rx - 2} ${headTop + 15} Q50 ${headTop + 8} ${50 - dims.rx + 2} ${headTop + 15} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.9}
            />
          )}
          {spec.hair === 'curly-top' && (
            <g fill={hairCol} stroke="#141413" strokeWidth={inkW * 0.7}>
              <circle cx="38" cy={headTop + 4} r="7.5" />
              <circle cx="50" cy={headTop + 1} r="8.5" />
              <circle cx="62" cy={headTop + 4} r="7.5" />
              <circle cx="32" cy={headTop + 10} r="5.5" />
              <circle cx="68" cy={headTop + 10} r="5.5" />
            </g>
          )}
          {spec.hair === 'braids' && (
            <g fill={hairCol} stroke="#141413" strokeWidth={inkW * 0.75}>
              <path d={`M${50 - dims.rx + 1} ${dims.cy - 6} Q50 ${headTop - 3} ${50 + dims.rx - 1} ${dims.cy - 6} Q50 ${headTop + 9} ${50 - dims.rx + 1} ${dims.cy - 6} Z`} />
              <path d={`M${50 - dims.rx + 4} ${headTop + 2} L${50 - dims.rx - 1} ${dims.cy + 14}`} strokeWidth="2.8" strokeLinecap="round" />
              <path d={`M${50 + dims.rx - 4} ${headTop + 2} L${50 + dims.rx + 1} ${dims.cy + 14}`} strokeWidth="2.8" strokeLinecap="round" />
            </g>
          )}
          {spec.hair === 'dreads' && (
            <g fill={hairCol} stroke="#141413" strokeWidth={inkW * 0.7}>
              <path d={`M${50 - dims.rx} ${headTop + 14} Q50 ${headTop - 6} ${50 + dims.rx} ${headTop + 14} Q50 ${headTop + 8} ${50 - dims.rx} ${headTop + 14} Z`} />
              <circle cx="36" cy={headTop + 6} r="4.5" />
              <circle cx="45" cy={headTop + 2} r="5" />
              <circle cx="55" cy={headTop + 2} r="5" />
              <circle cx="64" cy={headTop + 6} r="4.5" />
            </g>
          )}
          {spec.hair === 'euro-flop' && (
            <path
              d={`M${50 - dims.rx} ${headTop + 16} Q${50 - dims.rx - 2} ${headTop - 4} 46 ${headTop - 4} Q${50 + dims.rx + 3} ${headTop - 2} ${50 + dims.rx} ${headTop + 15} Q56 ${headTop + 6} 44 ${headTop + 12} Q36 ${headTop + 8} ${50 - dims.rx} ${headTop + 16} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.85}
            />
          )}
          {spec.hair === 'shaggy-blonde' && (
            <path
              d={`M${50 - dims.rx - 1} ${headTop + 16} Q48 ${headTop + 4} ${50 + dims.rx + 1} ${headTop + 16} Q${50 + dims.rx + 2} ${headTop - 4} 50 ${headTop - 5} Q${50 - dims.rx - 2} ${headTop - 4} ${50 - dims.rx - 1} ${headTop + 16} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.8}
            />
          )}
          {spec.hair === 'parted-classic' && (
            <path
              d={`M${50 - dims.rx + 1} ${headTop + 16} Q${50 - dims.rx} ${headTop - 2} 42 ${headTop - 3} Q${50 + dims.rx} ${headTop - 2} ${50 + dims.rx - 1} ${headTop + 15} Q50 ${headTop + 7} 40 ${headTop + 11} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.8}
            />
          )}
          {spec.hair === 'mohawk-fade' && (
            <g fill={hairCol} stroke="#141413" strokeWidth={inkW * 0.75}>
              <path d={`M42 ${headTop + 10} L44 ${headTop - 8} Q50 ${headTop - 10} 56 ${headTop - 8} L58 ${headTop + 10} Z`} />
              <path d={`M${50 - dims.rx + 1} ${headTop + 16} Q50 ${headTop + 8} ${50 + dims.rx - 1} ${headTop + 16}`} fill="none" opacity="0.55" />
            </g>
          )}
          {spec.hair === 'dyed-neon' && (
            <path
              d={`M${50 - dims.rx + 2} ${headTop + 13} Q50 ${headTop - 6} ${50 + dims.rx - 2} ${headTop + 13} Q50 ${headTop + 6} ${50 - dims.rx + 2} ${headTop + 13} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.85}
            />
          )}
          {spec.hair === 'bald' && (
            <ellipse cx="44" cy={headTop + 8} rx="5.5" ry="2.2" fill="#FFFFFF" opacity="0.35" transform="rotate(-16 44 34)" />
          )}

          {/* Optional Headband */}
          {acc.has('headband') && (
            <rect
              x={50 - dims.rx + 0.5}
              y={headTop + 12}
              width={dims.rx * 2 - 1}
              height="6"
              rx="1.5"
              fill={accent}
              stroke="#141413"
              strokeWidth={inkW * 0.75}
            />
          )}

          {/* Eyebrows */}
          {spec.brow === 'unibrow' ? (
            <path
              d={`M36 ${dims.cy - 6} Q50 ${dims.cy - 9} 64 ${dims.cy - 6}`}
              fill="none"
              stroke="#141413"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          ) : spec.brow === 'intense' ? (
            <g stroke="#141413" strokeWidth="2.6" strokeLinecap="round">
              <line x1="36" y1={dims.cy - 7} x2="46" y2={dims.cy - 4.5} />
              <line x1="64" y1={dims.cy - 7} x2="54" y2={dims.cy - 4.5} />
            </g>
          ) : spec.brow === 'arched' ? (
            <g fill="none" stroke="#141413" strokeWidth="2.3" strokeLinecap="round">
              <path d={`M36 ${dims.cy - 6} Q41 ${dims.cy - 10} 46 ${dims.cy - 6.5}`} />
              <path d={`M54 ${dims.cy - 6.5} Q59 ${dims.cy - 10} 64 ${dims.cy - 6}`} />
            </g>
          ) : spec.brow === 'chill' ? (
            <g stroke="#141413" strokeWidth="2.2" strokeLinecap="round">
              <line x1="37" y1={dims.cy - 5.5} x2="45" y2={dims.cy - 5.5} />
              <line x1="55" y1={dims.cy - 5.5} x2="63" y2={dims.cy - 5.5} />
            </g>
          ) : (
            <g stroke="#141413" strokeWidth="2.3" strokeLinecap="round">
              <line x1="37" y1={dims.cy - 6.5} x2="46" y2={dims.cy - 5.5} />
              <line x1="63" y1={dims.cy - 6.5} x2="54" y2={dims.cy - 5.5} />
            </g>
          )}

          {/* Eyes */}
          <circle cx="42" cy={dims.cy - 1} r="2.2" fill="#141413" />
          <circle cx="58" cy={dims.cy - 1} r="2.2" fill="#141413" />

          {/* Optional Goggles (Kareem / Horace Grant / Amar'e) */}
          {acc.has('goggles') && (
            <g fill="#E0F2FE" fillOpacity="0.45" stroke="#141413" strokeWidth="2">
              <rect x="33" y={dims.cy - 6} width="15" height="10" rx="3" />
              <rect x="52" y={dims.cy - 6} width="15" height="10" rx="3" />
              <line x1="48" y1={dims.cy - 1} x2="52" y2={dims.cy - 1} />
              <line x1={50 - dims.rx} y1={dims.cy - 1} x2="33" y2={dims.cy - 1} />
              <line x1="67" y1={dims.cy - 1} x2={50 + dims.rx} y2={dims.cy - 1} />
            </g>
          )}

          {/* Nose */}
          <path
            d={`M50 ${dims.cy - 1} L47.5 ${dims.cy + 6.5} Q50 ${dims.cy + 8.5} 52.5 ${dims.cy + 6.5}`}
            fill="none"
            stroke="#141413"
            strokeWidth={inkW * 0.72}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Facial Hair (under nose, before mouth so grin/tongue stays readable) */}
          {spec.beard === 'stubble' && (
            <path
              d={`M${50 - dims.rx + 4} ${dims.cy + 8} Q50 ${jawY + 1} ${50 + dims.rx - 4} ${dims.cy + 8} Q50 ${dims.cy + 14} ${50 - dims.rx + 4} ${dims.cy + 8} Z`}
              fill={hairCol}
              opacity="0.22"
            />
          )}
          {spec.beard === 'mustache' && (
            <path
              d={`M41 ${dims.cy + 11.5} Q50 ${dims.cy + 7.5} 59 ${dims.cy + 11.5} Q50 ${dims.cy + 13.5} 41 ${dims.cy + 11.5} Z`}
              fill={hairCol}
            />
          )}
          {spec.beard === 'goatee' && (
            <path
              d={`M42 ${dims.cy + 11} Q50 ${dims.cy + 8} 58 ${dims.cy + 11} L56 ${jawY + 1} Q50 ${jawY + 4} 44 ${jawY + 1} Z`}
              fill={hairCol}
            />
          )}
          {spec.beard === 'chinstrap' && (
            <path
              d={`M${50 - dims.rx + 2} ${dims.cy + 6} Q50 ${jawY + 3} ${50 + dims.rx - 2} ${dims.cy + 6}`}
              fill="none"
              stroke={hairCol}
              strokeWidth="4.2"
              strokeLinecap="round"
            />
          )}
          {spec.beard === 'full-beard' && (
            <path
              d={`M${50 - dims.rx + 1} ${dims.cy + 6} Q${50 - dims.rx} ${jawY + 4} 50 ${jawY + 6} Q${50 + dims.rx} ${jawY + 4} ${50 + dims.rx - 1} ${dims.cy + 6} Q56 ${dims.cy + 14} 50 ${dims.cy + 12} Q44 ${dims.cy + 14} ${50 - dims.rx + 1} ${dims.cy + 6} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.7}
            />
          )}
          {spec.beard === 'mega-beard' && (
            <path
              d={`M${50 - dims.rx - 1} ${dims.cy + 5} Q${50 - dims.rx - 3} ${jawY + 13} 50 ${jawY + 16} Q${50 + dims.rx + 3} ${jawY + 13} ${50 + dims.rx + 1} ${dims.cy + 5} Q56 ${dims.cy + 14} 50 ${dims.cy + 12} Q44 ${dims.cy + 14} ${50 - dims.rx - 1} ${dims.cy + 5} Z`}
              fill={hairCol}
              stroke="#141413"
              strokeWidth={inkW * 0.85}
            />
          )}

          {/* Mouth */}
          {mouthStyle === 'grin' && (
            <path
              d={`M42 ${dims.cy + 12.5} Q50 ${dims.cy + 19.5} 58 ${dims.cy + 12.5} Z`}
              fill="#FFFFFF"
              stroke="#141413"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          )}
          {mouthStyle === 'tongue' && (
            <g>
              <path
                d={`M43 ${dims.cy + 12.5} Q50 ${dims.cy + 16} 57 ${dims.cy + 12.5}`}
                fill="none"
                stroke="#141413"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d={`M50 ${dims.cy + 13.5} L55 ${dims.cy + 18.5} A3.2 3.2 0 0 1 49.5 ${dims.cy + 20} Z`}
                fill="#E11D48"
                stroke="#141413"
                strokeWidth="1.4"
              />
            </g>
          )}
          {mouthStyle === 'mouthguard' && (
            <g>
              <path
                d={`M43 ${dims.cy + 13} Q50 ${dims.cy + 16.5} 57 ${dims.cy + 13}`}
                fill="none"
                stroke="#141413"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <rect
                x="50"
                y={dims.cy + 12.5}
                width="8.5"
                height="4.2"
                rx="1.8"
                fill="#FFFFFF"
                stroke="#141413"
                strokeWidth="1.4"
                transform={`rotate(12 54 ${dims.cy + 14})`}
              />
            </g>
          )}
          {mouthStyle === 'intense' && (
            <path
              d={`M43 ${dims.cy + 15.5} Q50 ${dims.cy + 11.5} 57 ${dims.cy + 15.5}`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
          {mouthStyle === 'smirk' && (
            <path
              d={`M44 ${dims.cy + 14} Q51 ${dims.cy + 15.5} 57 ${dims.cy + 11.8}`}
              fill="none"
              stroke={spec.beard === 'full-beard' || spec.beard === 'mega-beard' || spec.beard === 'goatee' ? '#FFFFFF' : '#141413'}
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          )}
          {(mouthStyle === 'stoic' || mouthStyle === 'focused') && (
            <line
              x1="44"
              y1={dims.cy + 13.5}
              x2="56"
              y2={dims.cy + 13.5}
              stroke={spec.beard === 'full-beard' || spec.beard === 'mega-beard' || spec.beard === 'goatee' ? '#FFFFFF' : '#141413'}
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          )}
        </g>
      </svg>
    </div>
  );
}
