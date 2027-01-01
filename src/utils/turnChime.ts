import { local } from './browserStorage';

const KEY = 'hd_turn_chime_v1';

export const isTurnChimeOn = () => local.getItem(KEY) !== 'off';
export const setTurnChimeOn = (on: boolean) => local.setItem(KEY, on ? 'on' : 'off');
