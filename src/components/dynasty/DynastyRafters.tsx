// Arena behind the $15 Dynasty header: stands, scoreboard, roof steel and real title banners.
// The picture is a render of our own 3D model in scripts/art/dynasty-arena.html.
export function DynastyRafters() {
  return (
    <picture className="dv-rafters-bg" aria-hidden="true">
      <source media="(max-width: 820px)" srcSet="/night-court/dynasty-arena-phone.webp" width={1400} height={890} />
      <img src="/night-court/dynasty-arena.webp" width={2400} height={890} alt="" decoding="async" />
    </picture>
  );
}
