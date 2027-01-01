const SUFFIX = /\s+(?:Jr\.?|Sr\.?|II|III|IV)$/i;

/** "Jaren Jackson Jr." -> "Jackson Jr.", "Kemba Walker" -> "Walker". */
export function lastNameOf(name: string): string {
  const suffix = name.match(SUFFIX)?.[0] ?? '';
  return name.slice(0, name.length - suffix.length).trim().split(' ').at(-1) + suffix;
}

/** Everything before the last name; empty for one-word names. */
export function firstNameOf(name: string): string {
  return name.slice(0, name.length - lastNameOf(name).length).trim();
}
