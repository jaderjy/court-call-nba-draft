// Arena rafters behind the $15 Dynasty header: roof steel, work lights, and real title seasons as plain banners.
// Drawn in SVG from type and team colors. No logos and no image files.
type Banner = [city: string, year: number, cloth: string, trim: string];

const NEAR: Banner[] = [
  ['Portland', 1977, '#8E1B2A', '#D9DEE6'],
  ['Houston', 1994, '#A3182C', '#E7C15A'],
  ['Dallas', 2011, '#1B4F9C', '#C5CED8'],
  ['Boston', 1986, '#0B6B3A', '#F1F5F9'],
  ['Chicago', 1996, '#A8152F', '#F1F5F9'],
  ['Los Angeles', 1987, '#4B2A7B', '#F0B93A'],
  ['San Antonio', 2003, '#23282F', '#C5CED8'],
  ['Cleveland', 2016, '#6B1F34', '#E7B54A'],
  ['Golden State', 2017, '#1D428A', '#F2BE3E'],
  ['Denver', 2023, '#14294B', '#F0B93A'],
  ['Detroit', 1989, '#1D42BA', '#E2E8F0'],
  ['Milwaukee', 2021, '#124A2C', '#EEE1C6'],
  ['Oklahoma City', 2025, '#0A6EB4', '#F07B3F'],
  ['Boston', 2024, '#0B6B3A', '#F1F5F9'],
  ['Chicago', 1991, '#A8152F', '#F1F5F9'],
  ['San Antonio', 1999, '#23282F', '#C5CED8'],
  ['Los Angeles', 2000, '#4B2A7B', '#F0B93A'],
  ['New York', 1970, '#1B5FA8', '#F58426'],
  ['Milwaukee', 1971, '#124A2C', '#EEE1C6'],
];
const FAR: Banner[] = [
  ['New York', 1973, '#1B5FA8', '#F58426'],
  ['Philadelphia', 1983, '#1D4F9E', '#E2E8F0'],
  ['Miami', 2013, '#7A1230', '#F0B93A'],
  ['Toronto', 2019, '#8E1228', '#D9DEE6'],
  ['Boston', 2008, '#0B6B3A', '#F1F5F9'],
  ['Los Angeles', 2010, '#4B2A7B', '#F0B93A'],
  ['Chicago', 1998, '#A8152F', '#F1F5F9'],
  ['Miami', 2006, '#7A1230', '#F0B93A'],
  ['San Antonio', 2014, '#23282F', '#C5CED8'],
  ['Seattle', 1979, '#0C5A3C', '#E7C15A'],
  ['Houston', 1995, '#A3182C', '#E7C15A'],
  ['Detroit', 2004, '#1D42BA', '#E2E8F0'],
  ['Washington', 1978, '#1B3E7A', '#E2E8F0'],
  ['Golden State', 2022, '#1D428A', '#F2BE3E'],
];

const W = 1920;

function Truss({ y, h, bay, weight, tone }: { y: number; h: number; bay: number; weight: number; tone: string }) {
  const bays = Math.ceil(W / bay);
  let web = '';
  for (let i = 0; i < bays; i++) {
    const x = i * bay;
    web += `M${x} ${y + h}L${x + bay / 2} ${y}L${x + bay} ${y + h}M${x + bay / 2} ${y}V${y + h}`;
  }
  return (
    <g stroke={tone} fill="none">
      <path d={web} strokeWidth={weight * 0.55} />
      <path d={`M0 ${y}H${W}M0 ${y + h}H${W}`} strokeWidth={weight} />
      <path d={`M0 ${y + h + weight * 0.4}H${W}`} stroke="#9FB2CC" strokeOpacity=".28" strokeWidth="1" />
    </g>
  );
}

function Banners({ list, top, w, h, drop }: { list: Banner[]; top: number; w: number; h: number; drop: number }) {
  const gap = W / list.length;
  return list.map(([city, year, cloth, trim], i) => {
    const x = i * gap + (gap - w) / 2;
    const y = top + drop;
    const mid = x + w / 2;
    return (
      <g key={`${city}${year}`}>
        <path d={`M${x + 8} ${top}V${y}M${x + w - 8} ${top}V${y}`} stroke="#7688A3" strokeOpacity=".55" />
        <rect x={x - 3} y={y - 3} width={w + 6} height="4" rx="2" fill="#7F8FA8" />
        <rect x={x} y={y} width={w} height={h} fill={cloth} />
        <rect x={x + 5} y={y + 6} width={w - 10} height={h - 12} fill="none" stroke={trim} strokeOpacity=".75" strokeWidth="1.5" />
        <g fill={trim} textAnchor="middle" fontFamily="var(--font-display), sans-serif" fontWeight="800">
          <text x={mid} y={y + h * 0.25} fontSize={w * 0.15} textLength={city.length > 9 ? w - 22 : undefined} lengthAdjust="spacingAndGlyphs">{city.toUpperCase()}</text>
          <text x={mid} y={y + h * 0.6} fontSize={w * 0.42}>{year}</text>
          <text x={mid} y={y + h * 0.82} fontSize={w * 0.135} letterSpacing=".5">CHAMPIONS</text>
        </g>
        <rect x={x} y={y} width={w} height={h} fill="url(#dv-cloth)" />
      </g>
    );
  });
}

export function DynastyRafters() {
  return (
    <div className="dv-rafters-bg" aria-hidden="true">
      <svg viewBox={`0 0 ${W} 640`} preserveAspectRatio="xMidYMin slice" focusable="false">
        <defs>
          {/* Soft vertical folds, then shade toward the hem */}
          <linearGradient id="dv-fold" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity=".34" />
            <stop offset=".2" stopColor="#fff" stopOpacity=".1" />
            <stop offset=".42" stopColor="#000" stopOpacity=".16" />
            <stop offset=".66" stopColor="#fff" stopOpacity=".08" />
            <stop offset="1" stopColor="#000" stopOpacity=".38" />
          </linearGradient>
          <pattern id="dv-cloth" width="1" height="1" patternContentUnits="objectBoundingBox">
            <rect width="1" height="1" fill="url(#dv-fold)" />
          </pattern>
          <linearGradient id="dv-beam" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#DCE9FF" stopOpacity=".17" />
            <stop offset="1" stopColor="#7FA8E8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="dv-roof" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#1A2740" />
            <stop offset=".5" stopColor="#0E1626" />
            <stop offset="1" stopColor="#090D16" />
          </linearGradient>
          <filter id="dv-soft"><feGaussianBlur stdDeviation="1.1" /></filter>
          <filter id="dv-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="7" /></filter>
        </defs>

        <rect width={W} height="640" fill="url(#dv-roof)" />
        {/* Roof beams running away from the viewer */}
        <g stroke="#31415D" strokeOpacity=".5">
          {Array.from({ length: 17 }, (_, i) => <path key={i} d={`M${i * 120} 0L${W / 2 + (i * 120 - W / 2) * 0.72} 64`} strokeWidth="3" />)}
        </g>

        <g filter="url(#dv-soft)" opacity=".5">
          <Truss y={10} h={16} bay={52} weight={3} tone="#3A4B68" />
          <Banners list={FAR} top={26} w={50} h={76} drop={8} />
        </g>

        {[240, 600, 960, 1320, 1680].map((x) => (
          <g key={x}>
            <path d={`M${x - 14} 36L${x - 190} 600H${x + 190}L${x + 14} 36Z`} fill="url(#dv-beam)" />
            <ellipse cx={x} cy="37" rx="26" ry="9" fill="#CFE0FF" filter="url(#dv-glow)" />
          </g>
        ))}

        <Truss y={4} h={28} bay={64} weight={4} tone="#4A5D7E" />
        {[240, 600, 960, 1320, 1680].map((x) => <rect key={x} x={x - 16} y="31" width="32" height="7" rx="2" fill="#EAF2FF" />)}
        <g className="dv-rafters-near"><Banners list={NEAR} top={34} w={74} h={104} drop={10} /></g>
      </svg>
    </div>
  );
}
