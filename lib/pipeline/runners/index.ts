// Imports every lane's runner module once (side effect: registerRunner calls).
// PARENT-owned. Each lane owns exactly its own file below.
import './nb3';
import './lightRoom';
import './cameraAngle';
import './resize';
import './editNodes';
// W10 (stubs by lane core; lanes fill their own file)
import './prompt';
import './generate';
import './character';
// R13 (lane core)
import './film';
// R14 (lane core; SHEET+STYLE owns both files from now)
import './styleDna';
import './characterSheet';
import './dialogueTts'; // VOICE fills it
// R19 (lane CUT-ENGINE)
import './cut';
