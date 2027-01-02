import { useState, useEffect, useId } from 'react';
import { PublicPlayer } from '../types';

export const ILLUSTRATED_CARICATURE_IDS = new Set<string>([
  // Unified Set 2 — Editorial Ink & Flat Gouache
  'michael-jordan',
  'stephen-curry',
  'james-harden',
  'nikola-jokic',
  'lebron-james',
  'kobe-bryant',
  'tim-duncan',
  'dirk-nowitzki',
  'shaquille-oneal',
  'kevin-durant',
  'giannis-antetokounmpo',
  'shai-gilgeous-alexander',
  'anthony-edwards',
  'luka-doncic',
  'victor-wembanyama',
  'scottie-pippen',
  'bill-russell',
  'muggsy-bogues',
  'stephon-marbury',
  'reggie-miller',
  'allen-iverson',
  'ray-allen',
  'magic-johnson',
  'larry-bird',
  'hakeem-olajuwon',
  'kareem-abdul-jabbar',
  'wilt-chamberlain',
  'oscar-robertson',
  'kevin-garnett',
  'jerry-west',
  'kawhi-leonard',
  'dwyane-wade',
  'charles-barkley',
  'anthony-davis',
  'moses-malone',
  'julius-erving',
  'john-havlicek',
  'jayson-tatum',
  'joel-embiid',
  'david-robinson',
]);

function slugifyPlayerName(name?: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function resolveCaricatureId(player: PublicPlayer): string | null {
  if (player.id && ILLUSTRATED_CARICATURE_IDS.has(player.id)) {
    return player.id;
  }
  const slug = slugifyPlayerName(player.name?.replace(/\s*\([^)]*\)\s*$/, ''));
  if (slug && ILLUSTRATED_CARICATURE_IDS.has(slug)) {
    return slug;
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
  'bill walton': { skin: 'fair', face: 'long', hair: 'shaggy-blonde', hairColor: '#B4532A', beard: 'full-beard', brow: 'chill', mouth: 'smirk', accessories: ['headband'] },
  'dave cowens': { skin: 'fair', face: 'oval', hair: 'euro-flop', hairColor: '#B4532A', beard: 'none', brow: 'focused', mouth: 'stoic' },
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
  'jason williams': { skin: 'fair', face: 'oval', hair: 'short-fade', hairColor: '#5B4030', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'jason-williams': { skin: 'fair', face: 'oval', hair: 'short-fade', hairColor: '#5B4030', beard: 'none', brow: 'focused', mouth: 'smirk' },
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
  // Frequently appearing Dynasty & Draft players (warm-paper editorial ink style)
  'allan houston': { skin: 'medium', face: 'oval', hair: 'buzz', beard: 'stubble', brow: 'focused', mouth: 'smirk' },
  'mark jackson': { skin: 'medium', face: 'round', hair: 'bald', beard: 'goatee', brow: 'focused', mouth: 'stoic' },
  'steve smith': { skin: 'brown', face: 'oval', hair: 'bald', beard: 'none', brow: 'chill', mouth: 'grin' },
  'glenn robinson': { skin: 'brown', face: 'square', hair: 'buzz', beard: 'mustache', brow: 'focused', mouth: 'stoic' },
  'alonzo mourning': { skin: 'deep', face: 'square', hair: 'buzz', beard: 'goatee', brow: 'intense', mouth: 'intense' },
  'chris bosh': { skin: 'deep', face: 'long', hair: 'short-fade', beard: 'goatee', brow: 'chill', mouth: 'grin' },
  'shane battier': { skin: 'tan', face: 'oval', hair: 'bald', beard: 'none', brow: 'chill', mouth: 'grin' },
  'derek fisher': { skin: 'brown', face: 'square', hair: 'bald', beard: 'goatee', brow: 'focused', mouth: 'stoic' },
  'danny green': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'p.j. tucker': { skin: 'brown', face: 'wide', hair: 'bald', beard: 'full-beard', brow: 'intense', mouth: 'intense' },
  'pj tucker': { skin: 'brown', face: 'wide', hair: 'bald', beard: 'full-beard', brow: 'intense', mouth: 'intense' },
  'tyson chandler': { skin: 'brown', face: 'long', hair: 'bald', beard: 'full-beard', brow: 'intense', mouth: 'intense' },
  'toni kukoc': { skin: 'fair', face: 'long', hair: 'parted-classic', hairColor: '#4A3728', beard: 'none', brow: 'chill', mouth: 'smirk' },
  'mario chalmers': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'goatee', brow: 'focused', mouth: 'smirk' },
  'andre iguodala': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'goatee', brow: 'focused', mouth: 'stoic' },
  'andrew bogut': { skin: 'fair', face: 'wide', hair: 'parted-classic', hairColor: '#4F3B2D', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'kevin love': { skin: 'fair', face: 'square', hair: 'parted-classic', hairColor: '#5C4434', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'j.r. smith': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'arched', mouth: 'smirk' },
  'jr smith': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'arched', mouth: 'smirk' },
  'robert horry': { skin: 'brown', face: 'oval', hair: 'bald', beard: 'goatee', brow: 'chill', mouth: 'smirk' },
  'bruce bowen': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'stubble', brow: 'intense', mouth: 'stoic' },
  'tayshaun prince': { skin: 'deep', face: 'long', hair: 'buzz', beard: 'goatee', brow: 'chill', mouth: 'stoic' },
  'chauncey billups': { skin: 'brown', face: 'oval', hair: 'bald', beard: 'goatee', brow: 'focused', mouth: 'stoic' },
  'richard hamilton': { skin: 'brown', face: 'oval', hair: 'buzz', beard: 'none', brow: 'focused', mouth: 'stoic' },
  'rasheed wallace': { skin: 'deep', face: 'long', hair: 'buzz', beard: 'full-beard', brow: 'intense', mouth: 'intense', accessories: ['headband'] },
  'grant hill': { skin: 'medium', face: 'oval', hair: 'short-fade', beard: 'none', brow: 'chill', mouth: 'grin' },
  'anfernee hardaway': { skin: 'brown', face: 'oval', hair: 'buzz', beard: 'goatee', brow: 'chill', mouth: 'smirk' },
  'penny hardaway': { skin: 'brown', face: 'oval', hair: 'buzz', beard: 'goatee', brow: 'chill', mouth: 'smirk' },
  'chris webber': { skin: 'brown', face: 'wide', hair: 'short-fade', beard: 'goatee', brow: 'focused', mouth: 'grin' },
  'peja stojakovic': { skin: 'fair', face: 'oval', hair: 'parted-classic', hairColor: '#4A3628', beard: 'stubble', brow: 'focused', mouth: 'stoic' },
  'mike bibby': { skin: 'light', face: 'round', hair: 'bald', beard: 'stubble', brow: 'focused', mouth: 'stoic' },
  'vlade divac': { skin: 'fair', face: 'wide', hair: 'euro-flop', hairColor: '#3A2C22', beard: 'full-beard', brow: 'chill', mouth: 'grin' },
  'mitch richmond': { skin: 'brown', face: 'square', hair: 'short-fade', beard: 'mustache', brow: 'focused', mouth: 'smirk' },
  'chris mullin': { skin: 'fair', face: 'oval', hair: 'buzz', hairColor: '#6D4B34', beard: 'none', brow: 'focused', mouth: 'stoic' },
  'tim hardaway': { skin: 'brown', face: 'round', hair: 'short-fade', beard: 'mustache', brow: 'intense', mouth: 'smirk' },
  'shawn kemp': { skin: 'deep', face: 'square', hair: 'high-top', beard: 'goatee', brow: 'intense', mouth: 'grin' },
  'joe dumars': { skin: 'brown', face: 'square', hair: 'short-fade', beard: 'mustache', brow: 'focused', mouth: 'stoic' },
  'kevin mchale': { skin: 'fair', face: 'long', hair: 'parted-classic', hairColor: '#4A3628', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'robert parish': { skin: 'deep', face: 'long', hair: 'buzz', beard: 'full-beard', brow: 'chill', mouth: 'stoic' },
  'marc gasol': { skin: 'fair', face: 'wide', hair: 'parted-classic', hairColor: '#3A2C22', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'zach randolph': { skin: 'brown', face: 'wide', hair: 'bald', beard: 'goatee', brow: 'intense', mouth: 'stoic', accessories: ['headband'] },
  'tony allen': { skin: 'deep', face: 'square', hair: 'buzz', beard: 'full-beard', brow: 'intense', mouth: 'intense' },
  'serge ibaka': { skin: 'deep', face: 'square', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'stoic' },
  'kyle lowry': { skin: 'brown', face: 'round', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'demar derozan': { skin: 'brown', face: 'oval', hair: 'braids', beard: 'full-beard', brow: 'chill', mouth: 'stoic' },
  'fred vanvleet': { skin: 'tan', face: 'round', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'marcus smart': { skin: 'brown', face: 'square', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'intense' },
  'khris middleton': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'chill', mouth: 'stoic' },
  'kentavious caldwell-pope': { skin: 'brown', face: 'oval', hair: 'braids', beard: 'goatee', brow: 'focused', mouth: 'smirk' },
  'michael porter jr.': { skin: 'light', face: 'long', hair: 'curly-top', beard: 'stubble', brow: 'chill', mouth: 'smirk' },
  'lu dort': { skin: 'deep', face: 'square', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'stoic' },
  'luguentz dort': { skin: 'deep', face: 'square', hair: 'short-fade', beard: 'full-beard', brow: 'intense', mouth: 'stoic' },
  'josh hart': { skin: 'tan', face: 'round', hair: 'curly-top', beard: 'full-beard', brow: 'focused', mouth: 'grin' },
  'donte divincenzo': { skin: 'fair', face: 'oval', hair: 'parted-classic', hairColor: '#A94F2A', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'julius randle': { skin: 'brown', face: 'square', hair: 'braids', beard: 'full-beard', brow: 'intense', mouth: 'stoic' },
  'tyler herro': { skin: 'fair', face: 'oval', hair: 'parted-classic', hairColor: '#5B4030', beard: 'stubble', brow: 'arched', mouth: 'smirk' },
  'dejounte murray': { skin: 'tan', face: 'long', hair: 'dreads', beard: 'goatee', brow: 'focused', mouth: 'stoic' },
  'myles turner': { skin: 'brown', face: 'long', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'grin' },
  'cj mccollum': { skin: 'medium', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'chill', mouth: 'smirk' },
  'jalen suggs': { skin: 'medium', face: 'oval', hair: 'curly-top', beard: 'stubble', brow: 'intense', mouth: 'grin', accessories: ['headband'] },
  'norman powell': { skin: 'brown', face: 'oval', hair: 'short-fade', beard: 'goatee', brow: 'focused', mouth: 'smirk' },
  'ivica zubac': { skin: 'fair', face: 'wide', hair: 'buzz', hairColor: '#4A3628', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'dillon brooks': { skin: 'tan', face: 'square', hair: 'braids', beard: 'full-beard', brow: 'intense', mouth: 'smirk' },
  'jalen green': { skin: 'light', face: 'oval', hair: 'dreads', beard: 'stubble', brow: 'arched', mouth: 'smirk' },
  'keegan murray': { skin: 'medium', face: 'oval', hair: 'short-fade', beard: 'stubble', brow: 'chill', mouth: 'stoic' },
  'malik monk': { skin: 'brown', face: 'oval', hair: 'dreads', beard: 'goatee', brow: 'arched', mouth: 'grin' },
  'bradley beal': { skin: 'medium', face: 'oval', hair: 'short-fade', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'nic claxton': { skin: 'deep', face: 'long', hair: 'dreads', beard: 'goatee', brow: 'chill', mouth: 'stoic' },
  'naz reid': { skin: 'brown', face: 'square', hair: 'dreads', beard: 'full-beard', brow: 'focused', mouth: 'smirk' },
  'jaden mcdaniels': { skin: 'brown', face: 'long', hair: 'braids', beard: 'stubble', brow: 'chill', mouth: 'stoic' },
  'rj barrett': { skin: 'medium', face: 'oval', hair: 'short-fade', beard: 'stubble', brow: 'focused', mouth: 'smirk' },
  'tobias harris': { skin: 'medium', face: 'square', hair: 'curly-top', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'zach lavine': { skin: 'light', face: 'oval', hair: 'short-fade', beard: 'stubble', brow: 'focused', mouth: 'smirk' },
  'nikola vucevic': { skin: 'fair', face: 'wide', hair: 'buzz', hairColor: '#3D2E22', beard: 'full-beard', brow: 'focused', mouth: 'stoic' },
  'josh giddey': { skin: 'fair', face: 'oval', hair: 'euro-flop', hairColor: '#4A382B', beard: 'none', brow: 'focused', mouth: 'smirk' },
  'coby white': { skin: 'medium', face: 'oval', hair: 'curly-top', beard: 'stubble', brow: 'arched', mouth: 'grin' },
};

/** Whether we have a drawing made for this player, rather than a face invented from their name. */
export function hasOwnPortrait(player: PublicPlayer) {
  return Boolean(resolveCaricatureId(player) || CURATED_SPECS[normalizeLookupName(player.name)]);
}

/** Only Final 24 still uses these, until its redesign. Everywhere else shows the player's jersey. */
function synthesizeFallbackSpec(name: string): CaricatureSpec {
  const key = normalizeLookupName(name) || 'player';
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const u = (shift: number, len: number) => ((h >>> shift) % len + len) % len;
  const skins: SkinTone[] = ['fair', 'light', 'tan', 'medium', 'brown', 'deep'];
  const faces: FaceShape[] = ['oval', 'wide', 'long', 'square', 'round'];
  const hairs: HairStyle[] = ['short-fade', 'buzz', 'bald', 'curly-top', 'parted-classic', 'high-top'];
  const beards: FacialHair[] = ['none', 'stubble', 'goatee', 'full-beard', 'chinstrap'];
  const brows: BrowStyle[] = ['focused', 'chill', 'arched'];
  const mouths: MouthStyle[] = ['smirk', 'stoic', 'grin'];
  const skin = skins[u(0, skins.length)];
  const hair = hairs[u(4, hairs.length)];
  const lightSkin = skin === 'fair' || skin === 'light';
  const hairColor = lightSkin ? ['#3A2C23', '#5B4030', '#7A593E', '#2B201A'][u(16, 4)] : undefined;
  return {
    skin,
    face: faces[u(8, faces.length)],
    hair,
    hairColor,
    beard: beards[u(12, beards.length)],
    brow: brows[u(20, brows.length)],
    mouth: mouths[u(24, mouths.length)],
  };
}

function normalizeLookupName(name = '') {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

type FaceDims = ReturnType<typeof getFaceDimensions>;
const SQUARE_CORNER = 14;

/** Half the head's width at height y. */
function headHalfWidth(face: FaceShape, dims: FaceDims, y: number) {
  const fromCenter = Math.abs(y - dims.cy);
  if (face === 'square') {
    const intoCorner = Math.max(0, fromCenter - (dims.ry - SQUARE_CORNER));
    return dims.rx - SQUARE_CORNER + Math.sqrt(Math.max(0, SQUARE_CORNER ** 2 - intoCorner ** 2));
  }
  return dims.rx * Math.sqrt(Math.max(0, 1 - (fromCenter / dims.ry) ** 2));
}

/** The jawline from left to right ear. Positive inset moves it inside the face, `drop` lowers the chin. */
function jawPath(face: FaceShape, dims: FaceDims, inset: number, drop = 0) {
  const top = dims.cy + 5;
  const half = headHalfWidth(face, dims, top) - inset;
  const jaw = dims.cy + dims.ry - inset + drop;
  if (face === 'square') {
    const r = SQUARE_CORNER - inset;
    return `M${50 - half} ${top} L${50 - half} ${jaw - r} Q${50 - half} ${jaw} ${50 - half + r} ${jaw} L${50 + half - r} ${jaw} Q${50 + half} ${jaw} ${50 + half} ${jaw - r} L${50 + half} ${top}`;
  }
  return `M${50 - half} ${top} C${50 - half} ${top + (jaw - top) * 0.72} ${50 - half * 0.55} ${jaw} 50 ${jaw} C${50 + half * 0.55} ${jaw} ${50 + half} ${top + (jaw - top) * 0.72} ${50 + half} ${top}`;
}

/** A jaw-hugging beard whose upper edge dips below the mouth, so the mouth stays on bare skin. */
function beardPath(face: FaceShape, dims: FaceDims, drop: number) {
  const top = dims.cy + 5;
  const innerHalf = headHalfWidth(face, dims, top) - 3;
  const innerMid = Math.min(18.5, dims.ry - 4);
  const control = dims.cy + 2 * innerMid - 5;
  return `${jawPath(face, dims, 0, drop)} L${50 + innerHalf} ${top} Q50 ${control} ${50 - innerHalf} ${top} Z`;
}

function headbandPath(face: FaceShape, dims: FaceDims) {
  const y0 = dims.cy - dims.ry + 5.5;
  const y1 = y0 + 5.5;
  const w0 = headHalfWidth(face, dims, y0) + 1;
  const w1 = headHalfWidth(face, dims, y1) + 1;
  return `M${50 - w0} ${y0} Q50 ${y0 - 2.4} ${50 + w0} ${y0} L${50 + w1} ${y1} Q50 ${y1 - 2.4} ${50 - w1} ${y1} Z`;
}

export function PlayerCaricature({
  player,
  size = 'md',
}: {
  player: PublicPlayer;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const artId = resolveCaricatureId(player);
  const [imgFailed, setImgFailed] = useState(false);
  const safeId = useId();

  useEffect(() => {
    setImgFailed(false);
  }, [artId]);

  const sizeClass =
    size === 'xs'
      ? 'h-8 w-8'
      : size === 'sm'
      ? 'h-10 w-10'
      : size === 'lg'
      ? 'h-32 w-32'
      : 'h-20 w-20';

  if (artId && !imgFailed) {
    return (
      <div
        className={`hd-portrait-mat relative shrink-0 overflow-hidden rounded-md shadow-2xs ${sizeClass}`}
        title={player.name || 'Player'}
      >
        <img
          src={`/caricatures/${artId}.jpg`}
          alt={player.name || 'Basketball Player'}
          className="h-full w-full object-cover object-center"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  const spec = CURATED_SPECS[normalizeLookupName(player.name)] || synthesizeFallbackSpec(player.name || 'Player');
  const skin = SKIN_PALETTES[spec.skin];
  const hairCol = spec.hairColor || '#1A1715';
  const teamBg = player.teamColor && /^#[0-9a-fA-F]{6}$/.test(player.teamColor) ? player.teamColor : '#334155';
  const accent = player.secondaryColor && /^#[0-9a-fA-F]{6}$/.test(player.secondaryColor) ? player.secondaryColor : '#F59E0B';
  const dims = getFaceDimensions(spec.face);
  const isTiny = size === 'xs' || size === 'sm';
  const inkW = isTiny ? 2.6 : 2.0;
  const mouthStyle = (spec.mouth || 'smirk') as string;
  const acc = new Set(spec.accessories || []);

  const earX = dims.rx - 1;
  const headTop = dims.cy - dims.ry;
  const jawY = dims.cy + dims.ry;

  return (
    <div
      className={`hd-portrait-svg relative shrink-0 overflow-hidden rounded-md shadow-2xs ${sizeClass}`}
      style={{ '--portrait-team': teamBg } as React.CSSProperties}
      title={player.name || 'Player'}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
        <defs>
          <clipPath id={safeId}>
            <rect width="100" height="100" rx="6" />
          </clipPath>
        </defs>

        <g clipPath={`url(#${safeId})`}>
          {/* Warm editorial paper in Light, soft team-tinted dark surface in Dark */}
          <rect width="100" height="100" className="hd-portrait-svg-bg" />

          {/* Back hair layer (afro / dreads / shaggy) */}
          {spec.hair === 'afro' && (
            <circle cx="50" cy={headTop + 13} r="30" fill={hairCol} stroke="#1C1917" strokeWidth={inkW} />
          )}
          {spec.hair === 'dreads' && (
            <g fill={hairCol} stroke="#1C1917" strokeWidth={inkW * 0.75} strokeLinecap="round">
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
              stroke="#1C1917"
              strokeWidth={inkW * 0.85}
            />
          )}

          {/* Bare upper shoulders (gouache bust style) */}
          <path
            d="M11 102 Q15 74 37 70 L63 70 Q85 74 89 102 Z"
            fill={skin.base}
            stroke="#1C1917"
            strokeWidth={inkW}
            strokeLinejoin="round"
          />
          {/* Blank sleeveless jersey tank */}
          <path
            d="M23 102 L26 73 L36 69 Q50 85 64 69 L74 73 L77 102 Z"
            fill={teamBg}
            stroke="#1C1917"
            strokeWidth={inkW * 0.9}
            strokeLinejoin="round"
          />
          {/* Subtle gouache collar & armhole trim */}
          <path
            d="M36 69 Q50 85 64 69"
            fill="none"
            stroke={accent}
            strokeWidth={inkW * 1.45}
            strokeLinecap="round"
          />
          <path
            d="M37.5 69.5 Q50 83 62.5 69.5"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={inkW * 0.55}
            strokeLinecap="round"
            opacity="0.75"
          />
          <path
            d="M26 73 L23 102 M74 73 L77 102"
            fill="none"
            stroke={accent}
            strokeWidth={inkW * 0.85}
          />
          {/* Neck with under-chin gouache shadow */}
          <path
            d="M41 64 L41 75 Q50 81 59 75 L59 64 Z"
            fill={skin.shade}
            stroke="#1C1917"
            strokeWidth={inkW * 0.85}
          />
          <ellipse cx="50" cy="70" rx="8.5" ry="3.2" fill="#1C1917" opacity="0.12" />

          {/* Ears */}
          <ellipse cx={50 - earX} cy={dims.cy + 2} rx="4.5" ry="6" fill={skin.shade} stroke="#1C1917" strokeWidth={inkW * 0.85} />
          <ellipse cx={50 + earX} cy={dims.cy + 2} rx="4.5" ry="6" fill={skin.shade} stroke="#1C1917" strokeWidth={inkW * 0.85} />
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
              stroke="#1C1917"
              strokeWidth={inkW}
            />
          ) : (
            <ellipse
              cx="50"
              cy={dims.cy}
              rx={dims.rx}
              ry={dims.ry}
              fill={skin.base}
              stroke="#1C1917"
              strokeWidth={inkW}
            />
          )}

          {/* Soft gouache cheek warmth & jaw shading */}
          <ellipse cx={50 - dims.rx * 0.55} cy={dims.cy + 6} rx="4.8" ry="2.8" fill={skin.blush} opacity="0.24" />
          <ellipse cx={50 + dims.rx * 0.55} cy={dims.cy + 6} rx="4.8" ry="2.8" fill={skin.blush} opacity="0.24" />
          <ellipse cx="50" cy={dims.cy + 3.5} rx="2.6" ry="3.4" fill={skin.blush} opacity="0.12" />
          <path
            d={`M${50 - dims.rx + 4} ${dims.cy + 6} Q50 ${jawY - 1} ${50 + dims.rx - 4} ${dims.cy + 6}`}
            fill="none"
            stroke={skin.shade}
            strokeWidth="2.5"
            opacity="0.34"
          />

          {/* Top Hair Layer */}
          {spec.hair === 'short-fade' && (
            <path
              d={`M${50 - dims.rx + 1} ${dims.cy - 6} Q${50 - dims.rx} ${headTop - 2} 50 ${headTop - 3} Q${50 + dims.rx} ${headTop - 2} ${50 + dims.rx - 1} ${dims.cy - 6} Q50 ${headTop + 10} ${50 - dims.rx + 1} ${dims.cy - 6} Z`}
              fill={hairCol}
              stroke="#1C1917"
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
              stroke="#1C1917"
              strokeWidth={inkW * 0.9}
              strokeLinejoin="round"
            />
          )}
          {spec.hair === 'tall-fade' && (
            <path
              d={`M${50 - dims.rx + 2} ${headTop + 15} Q${50 - dims.rx + 1} ${headTop - 10} 50 ${headTop - 11} Q${50 + dims.rx - 1} ${headTop - 10} ${50 + dims.rx - 2} ${headTop + 15} Q50 ${headTop + 8} ${50 - dims.rx + 2} ${headTop + 15} Z`}
              fill={hairCol}
              stroke="#1C1917"
              strokeWidth={inkW * 0.9}
            />
          )}
          {spec.hair === 'curly-top' && (
            <g fill={hairCol} stroke="#1C1917" strokeWidth={inkW * 0.7}>
              <circle cx="38" cy={headTop + 4} r="7.5" />
              <circle cx="50" cy={headTop + 1} r="8.5" />
              <circle cx="62" cy={headTop + 4} r="7.5" />
              <circle cx="32" cy={headTop + 10} r="5.5" />
              <circle cx="68" cy={headTop + 10} r="5.5" />
            </g>
          )}
          {spec.hair === 'braids' && (
            <g fill={hairCol} stroke="#1C1917" strokeWidth={inkW * 0.75}>
              <path d={`M${50 - dims.rx + 1} ${dims.cy - 6} Q50 ${headTop - 3} ${50 + dims.rx - 1} ${dims.cy - 6} Q50 ${headTop + 9} ${50 - dims.rx + 1} ${dims.cy - 6} Z`} />
              <path d={`M${50 - dims.rx + 4} ${headTop + 2} L${50 - dims.rx - 1} ${dims.cy + 14}`} strokeWidth="2.8" strokeLinecap="round" />
              <path d={`M${50 + dims.rx - 4} ${headTop + 2} L${50 + dims.rx + 1} ${dims.cy + 14}`} strokeWidth="2.8" strokeLinecap="round" />
            </g>
          )}
          {spec.hair === 'dreads' && (
            <g fill={hairCol} stroke="#1C1917" strokeWidth={inkW * 0.7}>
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
              stroke="#1C1917"
              strokeWidth={inkW * 0.85}
            />
          )}
          {spec.hair === 'shaggy-blonde' && (
            <path
              d={`M${50 - dims.rx - 1} ${headTop + 16} Q48 ${headTop + 4} ${50 + dims.rx + 1} ${headTop + 16} Q${50 + dims.rx + 2} ${headTop - 4} 50 ${headTop - 5} Q${50 - dims.rx - 2} ${headTop - 4} ${50 - dims.rx - 1} ${headTop + 16} Z`}
              fill={hairCol}
              stroke="#1C1917"
              strokeWidth={inkW * 0.8}
            />
          )}
          {spec.hair === 'parted-classic' && (
            <path
              d={`M${50 - dims.rx + 1} ${headTop + 16} Q${50 - dims.rx} ${headTop - 2} 42 ${headTop - 3} Q${50 + dims.rx} ${headTop - 2} ${50 + dims.rx - 1} ${headTop + 15} Q50 ${headTop + 7} 40 ${headTop + 11} Z`}
              fill={hairCol}
              stroke="#1C1917"
              strokeWidth={inkW * 0.8}
            />
          )}
          {spec.hair === 'mohawk-fade' && (
            <g fill={hairCol} stroke="#1C1917" strokeWidth={inkW * 0.75}>
              <path d={`M42 ${headTop + 10} L44 ${headTop - 8} Q50 ${headTop - 10} 56 ${headTop - 8} L58 ${headTop + 10} Z`} />
              <path d={`M${50 - dims.rx + 1} ${headTop + 16} Q50 ${headTop + 8} ${50 + dims.rx - 1} ${headTop + 16}`} fill="none" opacity="0.55" />
            </g>
          )}
          {spec.hair === 'dyed-neon' && (
            <path
              d={`M${50 - dims.rx + 2} ${headTop + 13} Q50 ${headTop - 6} ${50 + dims.rx - 2} ${headTop + 13} Q50 ${headTop + 6} ${50 - dims.rx + 2} ${headTop + 13} Z`}
              fill={hairCol}
              stroke="#1C1917"
              strokeWidth={inkW * 0.85}
            />
          )}
          {spec.hair === 'bald' && (
            <ellipse cx="44" cy={headTop + 8} rx="5.5" ry="2.2" fill="#FFFFFF" opacity="0.35" transform="rotate(-16 44 34)" />
          )}

          {/* Optional Headband: sits on the forehead, clear of the brows, and follows the head outline */}
          {acc.has('headband') && (
            <path
              d={headbandPath(spec.face, dims)}
              fill={accent}
              stroke="#1C1917"
              strokeWidth={inkW * 0.75}
              strokeLinejoin="round"
            />
          )}

          {/* Eyebrows */}
          {spec.brow === 'unibrow' ? (
            <path
              d={`M36 ${dims.cy - 6} Q50 ${dims.cy - 9} 64 ${dims.cy - 6}`}
              fill="none"
              stroke="#1C1917"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          ) : spec.brow === 'intense' ? (
            <g stroke="#1C1917" strokeWidth="2.6" strokeLinecap="round">
              <line x1="36" y1={dims.cy - 7} x2="46" y2={dims.cy - 4.5} />
              <line x1="64" y1={dims.cy - 7} x2="54" y2={dims.cy - 4.5} />
            </g>
          ) : spec.brow === 'arched' ? (
            <g fill="none" stroke="#1C1917" strokeWidth="2.3" strokeLinecap="round">
              <path d={`M36 ${dims.cy - 6} Q41 ${dims.cy - 10} 46 ${dims.cy - 6.5}`} />
              <path d={`M54 ${dims.cy - 6.5} Q59 ${dims.cy - 10} 64 ${dims.cy - 6}`} />
            </g>
          ) : spec.brow === 'chill' ? (
            <g stroke="#1C1917" strokeWidth="2.2" strokeLinecap="round">
              <line x1="37" y1={dims.cy - 5.5} x2="45" y2={dims.cy - 5.5} />
              <line x1="55" y1={dims.cy - 5.5} x2="63" y2={dims.cy - 5.5} />
            </g>
          ) : (
            <g stroke="#1C1917" strokeWidth="2.3" strokeLinecap="round">
              <line x1="37" y1={dims.cy - 6.5} x2="46" y2={dims.cy - 5.5} />
              <line x1="63" y1={dims.cy - 6.5} x2="54" y2={dims.cy - 5.5} />
            </g>
          )}

          {/* Eyes */}
          <circle cx="42" cy={dims.cy - 1} r="2.2" fill="#1C1917" />
          <circle cx="58" cy={dims.cy - 1} r="2.2" fill="#1C1917" />

          {/* Optional Goggles (Kareem / Horace Grant / Amar'e) */}
          {acc.has('goggles') && (
            <g fill="#E0F2FE" fillOpacity="0.45" stroke="#1C1917" strokeWidth="2">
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
            stroke="#1C1917"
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
              d={jawPath(spec.face, dims, 1.4)}
              fill="none"
              stroke={hairCol}
              strokeWidth="3"
              strokeLinecap="round"
            />
          )}
          {(spec.beard === 'full-beard' || spec.beard === 'mega-beard') && (
            <g fill={hairCol}>
              <path
                d={beardPath(spec.face, dims, spec.beard === 'mega-beard' ? 12 : 2)}
                stroke="#1C1917"
                strokeWidth={inkW * 0.6}
                strokeLinejoin="round"
              />
              <path d={`M42.5 ${dims.cy + 11} Q46 ${dims.cy + 8.4} 50 ${dims.cy + 9.4} Q54 ${dims.cy + 8.4} 57.5 ${dims.cy + 11} Q50 ${dims.cy + 11.2} 42.5 ${dims.cy + 11} Z`} />
            </g>
          )}

          {/* Mouth */}
          {mouthStyle === 'grin' && (
            <path
              d={`M42 ${dims.cy + 12.5} Q50 ${dims.cy + 19.5} 58 ${dims.cy + 12.5} Z`}
              fill="#FFFFFF"
              stroke="#1C1917"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          )}
          {mouthStyle === 'tongue' && (
            <g>
              <path
                d={`M43 ${dims.cy + 12.5} Q50 ${dims.cy + 16} 57 ${dims.cy + 12.5}`}
                fill="none"
                stroke="#1C1917"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d={`M50 ${dims.cy + 13.5} L55 ${dims.cy + 18.5} A3.2 3.2 0 0 1 49.5 ${dims.cy + 20} Z`}
                fill="#E11D48"
                stroke="#1C1917"
                strokeWidth="1.4"
              />
            </g>
          )}
          {mouthStyle === 'mouthguard' && (
            <g>
              <path
                d={`M43 ${dims.cy + 13} Q50 ${dims.cy + 16.5} 57 ${dims.cy + 13}`}
                fill="none"
                stroke="#1C1917"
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
                stroke="#1C1917"
                strokeWidth="1.4"
                transform={`rotate(12 54 ${dims.cy + 14})`}
              />
            </g>
          )}
          {mouthStyle === 'intense' && (
            <path
              d={`M43 ${dims.cy + 15.5} Q50 ${dims.cy + 11.5} 57 ${dims.cy + 15.5}`}
              fill="none"
              stroke={spec.beard === 'goatee' ? '#FFFFFF' : '#1C1917'}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
          {mouthStyle === 'smirk' && (
            <path
              d={`M44 ${dims.cy + 14} Q51 ${dims.cy + 15.5} 57 ${dims.cy + 11.8}`}
              fill="none"
              stroke={spec.beard === 'goatee' ? '#FFFFFF' : '#1C1917'}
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
              stroke={spec.beard === 'goatee' ? '#FFFFFF' : '#1C1917'}
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          )}

          {/* Curved gouache bust fade at bottom matching Set 2 portraits */}
          <path d="M0 95 Q50 103 100 95 L100 102 L0 102 Z" className="hd-portrait-svg-bg" />
        </g>
      </svg>
    </div>
  );
}
