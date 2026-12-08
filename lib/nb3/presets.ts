// Nano Banana 3 — prompt starters shared by the inspector "Banana 3" tab and the Masked Edit node.

/** Prompt starters for the interactive edits the model page shows. */
export const EDIT_PRESETS: { label: string; text: string }[] = [
  { label: 'Move light', text: 'Move the main light source to the upper right; let shadows, highlights and reflections follow naturally.' },
  { label: 'Fix shadows', text: 'Elements were moved: re-cast every shadow, reflection and contact shadow so they match the new positions. Change nothing else.' },
  { label: 'Swap text', text: 'Change the text "OLD" to "NEW", keeping the same layout, typography, size, colour and perspective.' },
  { label: 'Wrap graphic', text: 'Wrap the graphic naturally around the surface of the object, following its curvature, folds and lighting.' },
  { label: 'Reflective', text: 'Make the selected object glass-like and reflective, with physically correct refraction of what is behind it.' },
  { label: 'Remove', text: 'Remove the painted object completely and rebuild the background seamlessly.' },
];
