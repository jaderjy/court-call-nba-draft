export interface BoardPlayer {
  id: string;
  name: string;
  /** Board label, when the usual initial and surname is too long for a row. */
  label?: string;
  team: string;
  pos: string;
  ppg: number;
  rpg: number;
  apg: number;
  color: string;
  accent: string;
  jersey: string;
}

/** Twenty catalog players for the homepage board. Copied so the full catalog stays out of the first download. */
export const HOME_BOARD: BoardPlayer[] = [
  { id: 'lebron-james', name: 'LeBron James', team: 'LAL', pos: 'SF', ppg: 27.1, rpg: 7.5, apg: 7.4, color: '#552583', accent: '#FDB927', jersey: '23' },
  { id: 'michael-jordan', name: 'Michael Jordan', team: 'CHI', pos: 'SG', ppg: 30.1, rpg: 6.2, apg: 5.3, color: '#CE1141', accent: '#111111', jersey: '23' },
  { id: 'stephen-curry', name: 'Stephen Curry', team: 'GSW', pos: 'PG', ppg: 24.8, rpg: 4.7, apg: 6.4, color: '#1D428A', accent: '#FFC72C', jersey: '30' },
  { id: 'kobe-bryant', name: 'Kobe Bryant', team: 'LAL', pos: 'SG', ppg: 25, rpg: 5.2, apg: 4.7, color: '#552583', accent: '#FDB927', jersey: '24' },
  { id: 'nikola-jokic', name: 'Nikola Jokic', team: 'DEN', pos: 'C', ppg: 21.5, rpg: 10.9, apg: 7.2, color: '#0E2240', accent: '#FEC524', jersey: '15' },
  { id: 'shaquille-oneal', name: 'Shaquille O\'Neal', team: 'LAL', pos: 'C', ppg: 23.7, rpg: 10.9, apg: 2.5, color: '#552583', accent: '#FDB927', jersey: '34' },
  { id: 'larry-bird', name: 'Larry Bird', team: 'BOS', pos: 'SF', ppg: 24.3, rpg: 10, apg: 6.3, color: '#007A33', accent: '#BA9653', jersey: '33' },
  { id: 'magic-johnson', name: 'Magic Johnson', team: 'LAL', pos: 'PG', ppg: 19.5, rpg: 7.2, apg: 11.2, color: '#552583', accent: '#FDB927', jersey: '32' },
  { id: 'kevin-durant', name: 'Kevin Durant', team: 'PHX', pos: 'SF', ppg: 27.3, rpg: 7, apg: 4.4, color: '#1D1160', accent: '#E56020', jersey: '35' },
  { id: 'giannis-antetokounmpo', name: 'Giannis Antetokounmpo', label: 'Giannis', team: 'MIL', pos: 'PF', ppg: 23.8, rpg: 9.9, apg: 5, color: '#00471B', accent: '#EEE1C6', jersey: '34' },
  { id: 'victor-wembanyama', name: 'Victor Wembanyama', label: 'Wembanyama', team: 'SAS', pos: 'C', ppg: 22.8, rpg: 10.8, apg: 3.8, color: '#4B555C', accent: '#111111', jersey: '1' },
  { id: 'luka-doncic', name: 'Luka Doncic', team: 'DAL', pos: 'PG', ppg: 28.6, rpg: 8.7, apg: 8.3, color: '#00538C', accent: '#B8C4CA', jersey: '77' },
  { id: 'allen-iverson', name: 'Allen Iverson', team: 'PHI', pos: 'PG', ppg: 26.7, rpg: 3.7, apg: 6.2, color: '#006BB6', accent: '#ED174C', jersey: '3' },
  { id: 'tim-duncan', name: 'Tim Duncan', team: 'SAS', pos: 'PF', ppg: 19, rpg: 10.8, apg: 3, color: '#4B555C', accent: '#111111', jersey: '21' },
  { id: 'hakeem-olajuwon', name: 'Hakeem Olajuwon', team: 'HOU', pos: 'C', ppg: 21.8, rpg: 11.1, apg: 2.5, color: '#CE1141', accent: '#111111', jersey: '34' },
  { id: 'wilt-chamberlain', name: 'Wilt Chamberlain', team: 'PHI', pos: 'C', ppg: 30.1, rpg: 22.9, apg: 4.4, color: '#006BB6', accent: '#ED174C', jersey: '13' },
  { id: 'shai-gilgeous-alexander', name: 'Shai Gilgeous-Alexander', label: 'SGA', team: 'OKC', pos: 'PG', ppg: 24.2, rpg: 4.8, apg: 5.1, color: '#007AC1', accent: '#EF3B24', jersey: '2' },
  { id: 'dirk-nowitzki', name: 'Dirk Nowitzki', team: 'DAL', pos: 'PF', ppg: 20.7, rpg: 7.5, apg: 2.4, color: '#00538C', accent: '#B8C4CA', jersey: '41' },
  { id: 'kawhi-leonard', name: 'Kawhi Leonard', team: 'LAC', pos: 'SF', ppg: 20.1, rpg: 6.4, apg: 3.1, color: '#C8102E', accent: '#1D428A', jersey: '2' },
  { id: 'anthony-edwards', name: 'Anthony Edwards', team: 'MIN', pos: 'SG', ppg: 23.9, rpg: 5.3, apg: 4.2, color: '#0C2340', accent: '#78BE20', jersey: '5' },
];
