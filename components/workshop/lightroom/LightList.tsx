// The rig as rows: swatch, number, summary, on/off, duplicate, delete.
import React from 'react';
import { Copy, Eye, EyeOff, Trash2 } from 'lucide-react';
import { LIGHT_TYPE_LABEL, canAdd, type LightSource } from '@/lib/lightroom/lights';
import { colorShort, displayHex } from '@/lib/lightroom/color';
import s from './LightRoom.module.css';

const softWord = (v: number) => (v < 0.2 ? 'hard' : v < 0.5 ? 'crisp' : v < 0.8 ? 'soft' : 'very soft');

export interface LightListProps {
  lights: LightSource[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
}

export const LightList: React.FC<LightListProps> = ({ lights, selectedId, onSelect, onToggle, onDuplicate, onRemove }) => (
  <ul className={s.list} aria-label="Lights" data-light-list>
    {lights.map((l, i) => (
      <li key={l.id} className={`${s.row} ${l.id === selectedId ? s.rowSel : ''} ${l.on ? '' : s.rowOff}`} data-light-row={l.id}>
        <button type="button" className={s.rowMain} onClick={() => onSelect(l.id)} aria-current={l.id === selectedId}>
          <span className={s.swatch} style={{ background: displayHex(l.color) }} aria-hidden>{i + 1}</span>
          <span className={s.rowText}>{l.label || LIGHT_TYPE_LABEL[l.type]} · {colorShort(l.color)} · {l.power} · {softWord(l.softness)}</span>
        </button>
        <button type="button" className={s.iconBtn} onClick={() => onToggle(l.id)} aria-label={`${l.on ? 'Turn off' : 'Turn on'} light ${i + 1}`} aria-pressed={l.on}
          title={l.on ? 'On — click to turn off (off lights are not sent)' : 'Off — click to turn on'}>
          {l.on ? <Eye size={12} /> : <EyeOff size={12} />}
        </button>
        <button type="button" className={s.iconBtn} onClick={() => onDuplicate(l.id)} aria-label={`Duplicate light ${i + 1}`}
          disabled={!canAdd(lights)} title="Duplicate (⌘D)"><Copy size={12} /></button>
        <button type="button" className={s.iconBtn} onClick={() => onRemove(l.id)} aria-label={`Delete light ${i + 1}`} title="Delete (Del)">
          <Trash2 size={12} />
        </button>
      </li>
    ))}
  </ul>
);
