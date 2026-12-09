// Imports every lane's panel module once (side effect: registerNodePanel calls). PARENT-owned.
import './Nb3NodePanels';
import './LightRoomPanel';
import './CameraAnglePanel';
import './ResizePanel';
import './EditNodePanels'; // after LightRoomPanel: wraps it with the Quick setup

export { nodePanelFor } from './registry';
