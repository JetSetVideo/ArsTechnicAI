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
import './CharacterPanel';
// R13 (stub by lane core; lane UI fills it)
import './FilmPanel';

export { nodePanelFor } from './registry';
