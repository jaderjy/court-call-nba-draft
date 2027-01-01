import { useState } from 'react';
import { X } from 'lucide-react';
import { MAX_LOBBY_PRESETS, pickPresetSettings, type LobbyPreset } from '../../shared/lobbyPresets.js';
import { MODE_META, type RoomSettings } from '../types';
import { useAuth } from '../utils/authContext';

/** A signed-in host's own lobby setups, saved to their account. */
export function LobbyPresets({ settings, onApply }: { settings: RoomSettings; onApply: (patch: Partial<RoomSettings>) => void }) {
  const { user, profile, setSessionData } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;
  const presets = profile?.preferences?.lobbyPresets || [];

  const save = async (next: LobbyPreset[]) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/account/preferences', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lobbyPresets: next }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save this preset.');
      setSessionData(user, data.profile);
      setName(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this preset.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-0.5 text-xs text-[var(--text-secondary)]">Your presets:</span>
      {presets.map((preset, index) => (
        <span key={index} className="inline-flex items-center gap-0.5">
          <button type="button" className="hd-preset-btn min-h-[32px] px-3 py-1 text-[11.5px] font-medium" onClick={() => onApply(preset.settings)}>
            {preset.name}
          </button>
          <button type="button" disabled={saving} aria-label={`Delete preset ${preset.name}`} title="Delete preset"
            className="hd-icon-btn flex h-8 w-8 items-center justify-center" onClick={() => void save(presets.filter((_, other) => other !== index))}>
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      {presets.length < MAX_LOBBY_PRESETS && (name === null ? (
        <button type="button" className="ledger-link min-h-[32px] text-xs" onClick={() => setName(MODE_META[settings.mode].title.slice(0, 24))}>
          Save this setup
        </button>
      ) : (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) void save([...presets, { name: name.trim(), settings: pickPresetSettings(settings) }]);
        }}>
          <input type="text" autoFocus maxLength={24} value={name} onChange={(event) => setName(event.target.value)} aria-label="Preset name"
            className="hd-input w-44 px-3 py-1.5 text-xs" />
          <button type="submit" disabled={saving || !name.trim()} className="hd-preset-btn min-h-[32px] px-3 py-1 text-[11.5px] font-medium">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="ledger-link min-h-[32px] text-xs" onClick={() => setName(null)}>Cancel</button>
        </form>
      ))}
      {error && <p role="alert" className="basis-full text-xs text-[var(--accent-led-red)]">{error}</p>}
    </div>
  );
}
