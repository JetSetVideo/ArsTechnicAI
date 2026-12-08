import { describe, expect, it } from 'vitest';
import {
  buildLibrary,
  canvasesToAdopt,
  canvasPictureFiles,
  displayCover,
  entriesForProject,
  mergeProjectPictures,
  picturesFromNodes,
  placeFromPath,
} from '../../lib/pipeline/canvasPictures';
import type { FileNode } from '../../types';
import type { Asset } from '../../types';

const asset = (over: Partial<Asset>): Asset => ({
  id: 'a1',
  name: 'file.png',
  type: 'image',
  path: '/projects/untitled-project/generated/file.png',
  createdAt: 1,
  modifiedAt: 2,
  ...over,
});

describe('picturesFromNodes', () => {
  it('keeps images that are on the node and skips empty variants', () => {
    const pictures = picturesFromNodes([{
      id: 'n1',
      title: 'Import Image',
      params: { file: 'data:image/png;base64,AAA' },
      variants: [
        { id: 'v1', label: 'Take 1', image: 'data:image/png;base64,AAA', updatedAt: 10 },
        { id: 'v2', image: 'hello', updatedAt: 11 },
        { id: 'v3', label: 'Take 2', image: 'data:image/png;base64,BBB', updatedAt: 12 },
      ],
    }]);
    expect(pictures.map((picture) => picture.variantId)).toEqual(['v1', 'v3']);
    expect(pictures[0].nodeTitle).toBe('Import Image');
    expect(pictures[0].name).toBe('Take 1');
  });

  it('reads a moodboard picture stored on files', () => {
    const pictures = picturesFromNodes([{
      id: 'n1',
      title: 'Import References',
      params: { files: 'data:image/png;base64,BOARD' },
      variants: [],
    }]);
    expect(pictures).toHaveLength(1);
    expect(pictures[0].src).toBe('data:image/png;base64,BOARD');
    expect(pictures[0].nodeTitle).toBe('Import References');
  });

  it('uses a file on the node when no variant already has it', () => {
    const pictures = picturesFromNodes([{
      id: 'n1',
      title: 'Import Image',
      params: { file: '/generated/plate.png' },
      variants: [],
    }]);
    expect(pictures).toHaveLength(1);
    expect(pictures[0].name).toBe('plate.png');
    expect(pictures[0].src).toBe('/generated/plate.png');
  });
});

describe('canvasesToAdopt', () => {
  const canvas = (id: string, pictures: number) => ({
    projectId: id,
    projectName: id === 'cbb' ? 'Untitled Project' : 'Named',
    updatedAt: 50,
    pictures: Array.from({ length: pictures }, (_, index) => ({
      nodeId: `n${index}`,
      nodeTitle: 'Import Image',
      variantId: 'v',
      name: 'Import Image',
      src: `data:image/png;base64,${id}${index}`,
      updatedAt: 50,
    })),
  });

  it('lists a pictured canvas this browser has never seen', () => {
    expect(canvasesToAdopt(['already'], [], [canvas('already', 1), canvas('cbb', 2), canvas('empty', 0)]))
      .toEqual([{ id: 'cbb', name: 'Untitled Project', modifiedAt: 50 }]);
  });

  it('does not bring back a project this browser deleted', () => {
    expect(canvasesToAdopt([], ['cbb'], [canvas('cbb', 2)])).toEqual([]);
  });
});

describe('mergeProjectPictures', () => {
  const folder = (name: string, path: string, children: FileNode[] = []): FileNode => ({
    id: path, name, type: 'folder', path, children,
  });
  const roots = [
    folder('Projects', '/projects', [
      folder('Projet Pelletier', '/projects/projet-pelletier', [
        folder('Generated', '/projects/projet-pelletier/generated'),
        folder('Exports', '/projects/projet-pelletier/exports'),
      ]),
    ]),
  ];
  const shot = {
    nodeId: 'n1', nodeTitle: 'Import Image', variantId: 'v', name: 'v1',
    src: 'data:image/png;base64,SHOT', updatedAt: 5,
  };

  it('puts the canvas picture in the project folder and drops the empty placeholders', () => {
    const [projects] = mergeProjectPictures(roots, [{ id: 'pelletier', name: 'Projet Pelletier' }], [{
      projectId: 'pelletier', projectName: 'Projet Pelletier', updatedAt: 5, pictures: [shot],
    }], null);
    const project = projects.children?.[0];
    expect(project?.id).toBe('project-folder:pelletier');
    expect(project?.name).toBe('Projet Pelletier');
    expect(project?.children?.map((child) => child.name)).toEqual(['Import Image']);
    expect(project?.children?.[0].asset?.thumbnail).toBe('data:image/png;base64,SHOT');
  });

  it('prefers the picture currently on the open canvas', () => {
    const [projects] = mergeProjectPictures(
      roots,
      [{ id: 'pelletier', name: 'Projet Pelletier' }],
      [{ projectId: 'pelletier', projectName: 'Projet Pelletier', updatedAt: 1, pictures: [shot] }],
      {
        id: 'pelletier',
        name: 'Projet Pelletier',
        path: '/projects/projet-pelletier',
        pictures: [{ ...shot, src: 'data:image/png;base64,LIVE', nodeTitle: 'Import Image' }],
      },
    );
    expect(projects.children?.[0].children?.[0].asset?.thumbnail).toBe('data:image/png;base64,LIVE');
  });

  it('names a canvas file from the node, not from a version label', () => {
    const files = canvasPictureFiles('/projects/projet-pelletier', 'pelletier', 'Projet Pelletier', [shot]);
    expect(files[0].name).toBe('Import Image');
    expect(files[0].path).toContain('/~canvas/');
  });
});

describe('displayCover', () => {
  const pictures = [
    { nodeId: 'n', nodeTitle: 'Key Visual', variantId: 'v', name: 'Key Visual', src: 'data:image/png;base64,NEW', updatedAt: 20 },
    { nodeId: 'n2', nodeTitle: 'Older', variantId: 'v', name: 'Older', src: 'data:image/png;base64,OLD', updatedAt: 5 },
  ];

  it('replaces a cover that is not on the canvas', () => {
    expect(displayCover('/generated/gen_une-jolie-femme.png', pictures)).toBe('data:image/png;base64,NEW');
  });

  it('keeps a cover the canvas still has', () => {
    expect(displayCover('data:image/png;base64,OLD', pictures)).toBe('data:image/png;base64,OLD');
  });
});

describe('placeFromPath', () => {
  it('names the project folder', () => {
    expect(placeFromPath('/projects/untitled-project/generated/shot.png')).toEqual({
      label: 'Generated',
      detail: 'untitled-project',
    });
    expect(placeFromPath('/imports/clip.mp4').label).toBe('Imports');
  });
});

describe('buildLibrary', () => {
  it('lists the folder file and the canvas picture, each with a source', () => {
    const listed = buildLibrary(
      [asset({ thumbnail: '/generated/file.png' })],
      [{
        projectId: 'p1',
        projectName: 'Untitled Project',
        updatedAt: 1,
        pictures: [
          { nodeId: 'n', nodeTitle: 'Import Image', variantId: 'v', name: 'Import Image', src: 'data:image/png;base64,CANVAS', updatedAt: 9 },
          { nodeId: 'n2', nodeTitle: 'File', variantId: 'v', name: 'file.png', src: '/generated/file.png', updatedAt: 8 },
        ],
      }],
      [{ id: 'p1', name: 'Untitled Project' }],
    );
    expect(listed.map((item) => [item.placeLabel, item.placeDetail, item.name])).toEqual([
      ['Generated', 'Untitled Project', 'file.png'],
      ['Canvas', 'Untitled Project', 'Import Image'],
    ]);
  });

  it('treats a canvas copy of a folder file as that file', () => {
    const listed = buildLibrary(
      [asset({
        name: 'gen_a-computer.png',
        path: '/projects/untitled-project/generated/gen_a-computer.png',
      })],
      [{
        projectId: 'old',
        projectName: 'Gone',
        updatedAt: 1,
        pictures: [{
          nodeId: 'n',
          nodeTitle: 'Import Image',
          variantId: 'a',
          name: 'gen_a-computer.png',
          src: 'data:image/jpeg;base64,abc',
          updatedAt: 2,
        }],
      }],
      [{ id: 'live', name: 'Untitled Project' }],
    );
    expect(listed.map((item) => item.placeLabel)).toEqual(['Generated']);
  });

  it('groups versions and marks pictures that are not on a current project', () => {
    const listed = buildLibrary([], [{
      projectId: 'old',
      projectName: 'Gone',
      updatedAt: 1,
      pictures: [
        { nodeId: 'n', nodeTitle: 'Animate Image', variantId: 'a', name: 'v1', src: 'data:image/png;base64,A', updatedAt: 2 },
        { nodeId: 'n', nodeTitle: 'Animate Image', variantId: 'b', name: 'v1', src: 'data:image/png;base64,B', updatedAt: 9 },
      ],
    }], [{ id: 'live', name: 'Untitled Project' }]);
    expect(listed).toHaveLength(1);
    expect(listed[0].placeLabel).toBe('No project');
    expect(listed[0].placeDetail).toBe('Not on a current project');
    expect(listed[0].name).toBe('Animate Image');
    expect(listed[0].metadata?.variationIds).toEqual(['b', 'a']);
    expect(listed[0].metadata?.projectIds).toEqual([]);
  });
});

describe('entriesForProject', () => {
  it('does not borrow another project canvas', () => {
    const entries = entriesForProject('p1', 'Untitled Project', [
      asset({}),
      asset({ id: 'other', path: '/projects/other/generated/x.png', name: 'x.png' }),
    ], [
      { nodeId: 'n', nodeTitle: 'Moodboard', variantId: 'v', name: 'Moodboard', src: 'data:image/png;base64,M', updatedAt: 3 },
    ]);
    expect(entries.map((item) => item.name)).toEqual(['file.png', 'Moodboard']);
    expect(entries[1].placeLabel).toBe('Canvas');
  });
});
