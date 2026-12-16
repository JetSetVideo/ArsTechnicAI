/**
 * Create / Edit Project draft — controlled form state in one reducer (H1-B extraction of ProjectsGrid's 19 draft useStates).
 * Pure parts (`draftFromProject`, `projectDataFromDraft`, `draftReducer`, `suggestedAspectsOf`) are unit-tested;
 * the hook only wires them to React.
 */
import { useReducer } from 'react';
import {
  DRAWING_STYLE_OPTIONS, FORMAT_OPTIONS, INTERNAL_TAGS, SOURCE_TAG,
  aspectsOf, formatsOf, splitLength, splitList, toggleValue,
} from './projectFields';

export interface ProjectDraft {
  name: string;
  logline: string;
  tags: string[];
  tagDraft: string;
  styles: string[];
  drawingStyles: string[];
  genres: string[];
  platforms: string[];
  locations: string[];
  thumbnail: string | undefined;
  runtime: string;
  pages: string;
  characters: string;
  formats: string[];
  aspects: string[];
  sources: string[];
  /** UI only (collapsible sections that are open); not part of the saved record or the dirty check. */
  openSections: string[];
}

/** The fields of a stored project the editor reads (a structural subset of `Project`). */
export interface EditableProject {
  id: string;
  name: string;
  description?: string;
  tags: string[];
  length?: string;
  style?: string;
  genre?: string;
  characters?: string;
  type?: string;
  aspectRatio?: string;
  formats?: string[];
  aspectRatios?: string[];
  platforms?: string[];
  locations?: string[];
  thumbnail?: string;
  createdBy?: string;
  createdOn?: string;
}

export type ListField = 'tags' | 'styles' | 'drawingStyles' | 'genres' | 'platforms' | 'locations' | 'formats' | 'aspects' | 'sources' | 'openSections';
export type TextField = 'name' | 'logline' | 'tagDraft' | 'runtime' | 'pages' | 'characters';

export type DraftAction =
  | { type: 'text'; field: TextField; value: string }
  | { type: 'toggle'; field: ListField; value: string }
  | { type: 'append'; field: ListField; value: string }
  | { type: 'remove'; field: ListField; value: string }
  /** Radio semantics: clicking the chosen value again clears it (stored legacy behaviour). */
  | { type: 'pick'; field: 'runtime' | 'pages'; value: string }
  | { type: 'source'; value: string }
  | { type: 'thumbnail'; value: string | undefined }
  | { type: 'commitTag' };

/** Formats that choose their frame + runtime when picked (RC-J9). Runtime = a LENGTH_OPTIONS value. */
export const FORMAT_PRESETS: Readonly<Record<string, { aspect: string; runtime: string }>> = {
  reel: { aspect: '9:16', runtime: '15s' },
};

export const EMPTY_DRAFT: ProjectDraft = {
  name: '', logline: '', tags: [], tagDraft: '', styles: [], drawingStyles: [], genres: [], platforms: [], locations: [],
  thumbnail: undefined, runtime: '', pages: '', characters: '', formats: [], aspects: [], sources: [], openSections: [],
};

export function draftFromProject(project: EditableProject | null | undefined): ProjectDraft {
  if (!project) return EMPTY_DRAFT;
  const styleList = splitList(project.style);
  const { runtime, pages } = splitLength(project.length);
  return {
    name: project.name,
    logline: project.description || '',
    tags: project.tags.filter((tag) => !INTERNAL_TAGS.has(tag) && !tag.startsWith(SOURCE_TAG)),
    tagDraft: '',
    styles: styleList.filter((style) => !DRAWING_STYLE_OPTIONS.includes(style)),
    drawingStyles: styleList.filter((style) => DRAWING_STYLE_OPTIONS.includes(style)),
    genres: splitList(project.genre),
    platforms: project.platforms ?? [],
    locations: project.locations ?? [],
    thumbnail: project.thumbnail,
    runtime,
    pages,
    characters: project.characters || '',
    formats: formatsOf(project),
    aspects: aspectsOf(project),
    sources: project.tags.filter((tag) => tag.startsWith(SOURCE_TAG)).map((tag) => tag.slice(SOURCE_TAG.length)),
    // Sections that already hold answers open, so nothing saved is hidden.
    openSections: [
      project.tags.some((tag) => tag.startsWith(SOURCE_TAG)) ? 'sources' : '',
      project.style || project.genre || project.characters || project.locations?.length ? 'direction' : '',
      project.platforms?.length ? 'distribution' : '',
      project.tags.some((tag) => !INTERNAL_TAGS.has(tag) && !tag.startsWith(SOURCE_TAG)) ? 'tags' : '',
    ].filter(Boolean),
  };
}

export function draftReducer(state: ProjectDraft, action: DraftAction): ProjectDraft {
  switch (action.type) {
    case 'text':
      return state[action.field] === action.value ? state : { ...state, [action.field]: action.value };
    case 'toggle': {
      const next = { ...state, [action.field]: toggleValue(state[action.field], action.value) };
      // R13 FX-WIRE RC-J9: picking a format with a preset (Reel → 9:16 · 0:15) CHOOSES its frame and runtime when
      // none is chosen yet, so the project's Film gets that frame and target (DF3). Unpicking never clears them.
      const preset = action.field === 'formats' && next.formats.includes(action.value) ? FORMAT_PRESETS[action.value] : undefined;
      if (!preset) return next;
      return {
        ...next,
        aspects: next.aspects.length > 0 ? next.aspects : [preset.aspect],
        runtime: next.runtime || preset.runtime,
      };
    }
    case 'append':
      return { ...state, [action.field]: [...state[action.field], action.value] };
    case 'remove':
      return { ...state, [action.field]: state[action.field].filter((item) => item !== action.value) };
    case 'pick':
      return { ...state, [action.field]: state[action.field] === action.value ? '' : action.value };
    case 'source':
      // "Start empty" stands alone: it clears the others, and they clear it.
      return {
        ...state,
        sources: action.value === 'empty'
          ? (state.sources.includes('empty') ? [] : ['empty'])
          : toggleValue(state.sources.filter((id) => id !== 'empty'), action.value),
      };
    case 'thumbnail':
      return { ...state, thumbnail: action.value };
    case 'commitTag': {
      const value = state.tagDraft.trim();
      if (!value || state.tags.includes(value) || INTERNAL_TAGS.has(value) || value.startsWith(SOURCE_TAG)) return state;
      return { ...state, tags: [...state.tags, value], tagDraft: '' };
    }
    default:
      return state;
  }
}

/** Frames suggested by the chosen formats while no frame is chosen (ghost chips). */
export function suggestedAspectsOf(formats: string[], aspects: string[]): string[] {
  if (aspects.length > 0) return [];
  return Array.from(new Set(formats
    .map((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.aspect)
    .filter((aspect): aspect is string => !!aspect)));
}

/** Everything the user can change (openSections excluded): drives the "Unsaved" dot and the backdrop guard. */
export function draftSnapshot(draft: ProjectDraft): string {
  return JSON.stringify([
    draft.name, draft.logline, draft.tags, draft.tagDraft, draft.styles, draft.drawingStyles, draft.genres, draft.platforms,
    draft.locations, draft.thumbnail, draft.runtime, draft.pages, draft.characters, draft.formats, draft.aspects, draft.sources,
  ]);
}

/** The record written on Create / Save (same shape and order of precedence as the W2 designer's handleSaveProject). */
export function projectDataFromDraft(
  draft: ProjectDraft,
  ctx: { existing?: { name: string; createdBy?: string; createdOn?: string }; defaultName: string; creator: string; hardware: string },
) {
  const pendingTag = draft.tagDraft.trim();
  const otherTags = pendingTag && !draft.tags.includes(pendingTag) ? [...draft.tags, pendingTag] : draft.tags;
  const mainFormat = FORMAT_OPTIONS.find((option) => option.id === draft.formats[0]);
  const suggested = suggestedAspectsOf(draft.formats, draft.aspects);
  return {
    name: draft.name.trim() || ctx.existing?.name || ctx.defaultName,
    description: draft.logline.trim(),
    tags: [...otherTags, ...draft.sources.map((source) => `${SOURCE_TAG}${source}`)],
    length: [draft.runtime, draft.pages].filter(Boolean).join(' · '),
    style: [...draft.styles, ...draft.drawingStyles].join(', '),
    genre: draft.genres.join(', '),
    characters: draft.characters,
    // Multi-select (W2). `type` / `aspectRatio` = the first (main) choice for older readers.
    formats: draft.formats,
    aspectRatios: draft.aspects,
    type: mainFormat?.type ?? 'generic',
    aspectRatio: draft.aspects[0] ?? suggested[0] ?? '16:9',
    platforms: draft.platforms,
    locations: draft.locations,
    thumbnail: draft.thumbnail,
    createdBy: ctx.existing?.createdBy || ctx.creator,
    createdOn: ctx.existing?.createdOn || ctx.hardware,
  };
}

/** One reducer per open modal; the modal is keyed per open, so a new open is always a fresh draft (frontend-8). */
export function useProjectDraft(project: EditableProject | null | undefined) {
  return useReducer(draftReducer, project, draftFromProject);
}
