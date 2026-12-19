// Imports every lane's panel module once (side effect: registerNodePanel calls). PARENT-owned.
import './Nb3NodePanels';
import './LightRoomPanel';
import './CameraAnglePanel';
import './ResizePanel';
import './EditNodePanels'; // after LightRoomPanel: wraps it with the Quick setup
// W10 (stubs by lane core; lanes fill their own file)
import './ImportNodePanel';
import './PromptPanel';
import './SketchPanel';
import './AnnotatePanel';
import './GeneratePanel';
// R13 (stub by lane core; lane UI fills it)
import './FilmPanel';
// R14 (stubs by lane core; BIBLE-PANEL / SHEET+STYLE fill them) — CharacterBiblePanel is the ONLY registrar of character-profile (R15 CH-4)
import './CharacterBiblePanel';
import './StyleDnaPanel';
import '../voice/DialoguePanel';
// R19 CUT-UI — the Cut card: panel (large-view editor), sentence face, facts subtitle (registers itself)
import '../cut/CutPanel';

export { nodePanelFor } from './registry';
