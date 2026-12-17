// R14 lane BIBLE-PANEL — registers the Character Bible inspector + card face for `character-profile`
// (docs/r14-assets/CONTRACT.md §5). R15 CH-4: the ONLY module that registers this type (the W10 panel is deleted;
// its pure helpers live in lib/pipeline/characterLegacy.ts). `cardRun: false` (D2): the card has no Run button — the
// toolbar runs it.
import { CHARACTER_TYPE } from '@/lib/pipeline/characterRefs';
import { BibleCardFace } from '../bible/BibleCardFace';
import { BiblePanel } from '../bible/BiblePanel';
import { registerNodePanel } from './registry';

registerNodePanel(CHARACTER_TYPE, { Panel: BiblePanel, replaceForm: true, ownsRun: true, Card: BibleCardFace, cardRun: false }, 'nodePanels/CharacterBiblePanel');
