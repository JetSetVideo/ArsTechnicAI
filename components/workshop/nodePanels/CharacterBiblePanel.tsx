// R14 lane BIBLE-PANEL — registers the Character Bible inspector + card face for `character-profile`
// (docs/r14-assets/CONTRACT.md §5). Imported AFTER CharacterPanel in ./index.ts, so it replaces the W10 panel; the W10
// helpers in CharacterPanel.tsx (writeCharacter, syncCharacterVersion) stay for legacy callers and tests.
import { CHARACTER_TYPE } from '@/lib/pipeline/characterRefs';
import { BibleCardFace } from '../bible/BibleCardFace';
import { BiblePanel } from '../bible/BiblePanel';
import { registerNodePanel } from './registry';

registerNodePanel(CHARACTER_TYPE, { Panel: BiblePanel, replaceForm: true, ownsRun: true, Card: BibleCardFace });
