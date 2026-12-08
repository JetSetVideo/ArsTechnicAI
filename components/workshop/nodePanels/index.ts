// Imports every lane's panel module once (side effect: registerNodePanel calls). PARENT-owned.
import './Nb3NodePanels';
import './LightRoomPanel';
import './CameraAnglePanel';
import './ResizePanel';

export { nodePanelFor } from './registry';
