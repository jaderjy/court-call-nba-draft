const digits = ['ab cdef'.replace(' ',''),'bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
/** Display only; clock values remain owned by the game/server. */
export function DigitalReadout({ seconds }: { seconds: number }) {
  const value = String(Math.max(0, Math.ceil(seconds))).padStart(2,'0');
  return <span className="nc-digital-readout" role="img" aria-label={value + ' seconds remaining'}>
    {value.split('').map((n, i) => <span className="nc-digital-digit" aria-hidden="true" key={i}>
      {'abcdefg'.split('').map(segment => <i key={segment} className={'nc-segment nc-segment-' + segment + (digits[Number(n)]?.includes(segment) ? ' is-lit' : '')}/>)}
    </span>)}
  </span>;
}
