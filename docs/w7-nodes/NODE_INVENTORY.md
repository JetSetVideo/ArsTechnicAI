# Node inventory (generated from lib/pipeline/catalog.ts — 52 node types)

| type | stage | title | execution | inputs (id:type) | outputs (id:type) | params |
|---|---|---|---|---|---|---|
| moodboard-import | concept | Import References | import |  | images:image-set | 3 |
| moodboard-gen | concept | Generate Moodboard | banana-image | refs:image-set* | images:image-set | 13 |
| palette-extract | concept | Palette | local | image:image | palette:palette | 8 |
| style-dna | concept | Style DNA | manual | refs:image-set, palette:palette | style:style | 7 |
| script-import | script | Import Script | import |  | script:script | 2 |
| logline-gen | script | Logline & Premise | banana-text | concept:text | logline:text | 7 |
| script-gen | script | Write Script | banana-text | scripts:script*, logline:text, moodboard:image-set | script:script | 16 |
| dialogue-polish | script | Polish Dialogue | banana-text | script:script | script:script | 4 |
| prompt-craft | script | Prompt Lab | banana-text | script:script, moodboard:image-set, style:style | prompts:text | 6 |
| script-breakdown | script | Scene Breakdown | banana-text | script:script | scenes:data | 1 |
| character-profile | world | Character | manual | script:script | character:character | 12 |
| character-sheet-gen | world | Character Sheet | banana-image | character:character, style:style, ref:image | sheet:image | 14 |
| location-profile | world | Location | manual | script:script | location:location | 7 |
| location-plate-gen | world | Location Plates | banana-image | location:location, style:style, refs:image-set* | plate:image | 18 |
| prop-design | world | Prop Design | banana-image | style:style, refs:image-set* | prop:image | 13 |
| model3d-import | world | Import 3D Model | import |  | model:3d | 6 |
| shotlist-gen | storyboard | Shot List | banana-text | script:script, scenes:data | shotlist:shotlist | 3 |
| storyboard-frame | storyboard | Storyboard Frames | banana-image | shotlist:shotlist, characters:character*, location:location, style:style, refs:image-set* | frame:image | 14 |
| animatic | storyboard | Animatic | compose | frames:image*, shotlist:shotlist, scratch:audio | animatic:video | 4 |
| image-import | visual | Import Image | import |  | image:image | 1 |
| sketch-gen | visual | Rough Sketch | banana-image | prompt:text, script:script, style:style | sketch:image | 10 |
| keyframe-gen | visual | Key Visual | banana-image | prompt:text, sketch:image, board:image, characters:character*, location:location, models:3d*, style:style, palette:palette, refs:image-set* | image:image | 17 |
| image-edit | visual | AI Edit | banana-image-edit | image:image, reference:image | image:image | 6 |
| image-expand | visual | Resize | expand | image:image, prompt:text | image:image | 35 |
| upscale | visual | Upscale | nb3 | image:image | image:image | 1 |
| color-grade | visual | Color Grade | banana-image-edit | image:image, palette:palette | image:image | 10 |
| video-import | motion | Import Video | import |  | video:video | 3 |
| image-to-video | motion | Animate Image | banana-image-edit | image:image, endImage:image | video:video | 10 |
| motion-direction | motion | Motion Direction | banana-text | shotlist:shotlist, frame:image | spec:data | 2 |
| frame-interpolate | motion | Interpolate | local | video:video | video:video | 2 |
| stabilize | motion | Stabilize | local | video:video | video:video | 2 |
| audio-import | audio | Import Audio | import |  | audio:audio | 3 |
| dialogue-tts | audio | Dialogue / VO | banana-text | script:script, character:character | audio:audio | 7 |
| music-gen | audio | Music | banana-text | script:script | audio:audio | 9 |
| sfx-gen | audio | SFX & Ambience | banana-text | shotlist:shotlist | audio:audio | 5 |
| audio-mix | audio | Mix | compose | dialogue:audio*, music:audio*, sfx:audio* | mix:audio | 7 |
| sequence | assembly | Sequence | compose | clips:video*, mix:audio, shotlist:shotlist | timeline:timeline | 6 |
| montage-notes | assembly | Edit Notes | banana-text | timeline:timeline | notes:text | 2 |
| subtitle-gen | assembly | Subtitles | banana-text | script:script, timeline:timeline | subtitles:subtitle | 6 |
| caption-style | assembly | Caption Style | manual | subtitles:subtitle | subtitles:subtitle | 9 |
| overlay-text | assembly | Titles & Overlays | manual | timeline:timeline | overlay:data | 5 |
| format-profile | delivery | Format Profile | compose | timeline:timeline | format:format | 7 |
| transcode | delivery | Transcode | local | format:format* | file:video | 7 |
| thumbnail-gen | delivery | Thumbnail | banana-image | keyframe:image, style:style | thumbnail:image | 12 |
| publish | delivery | Publish | manual | file:video, thumbnail:image, subtitles:subtitle |  | 5 |
| nb3-edit | visual | Masked Edit | nb3 | image:image, mask:mask, prompt:text | image:image | 7 |
| nb3-layers | visual | Split Layers | nb3 | image:image | image:image | 4 |
| nb3-cutout | visual | Cut Out | nb3 | image:image | image:image | 3 |
| nb3-svg | visual | Layered SVG | nb3 | image:image, prompt:text | image:image | 6 |
| nb3-depth | visual | Depth & Maps | nb3 | image:image | image:image | 5 |
| light-room | visual | Light Room | nb3 | image:image, reference:image | image:image | 7 |
| camera-angle | visual | Camera Angle | nb3 | image:image, refs:image*, character:character* | image:image | 7 |

## Port types
outputs: 3d, audio, character, data, format, image, image-set, location, palette, script, shotlist, style, subtitle, text, timeline, video
inputs: 3d, audio, character, data, format, image, image-set, location, mask, palette, script, shotlist, style, subtitle, text, timeline, video

## Output types no input accepts

## Input types no output feeds
- mask
