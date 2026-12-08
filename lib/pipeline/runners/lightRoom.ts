// Runner for the Light Room node — OWNER: W7 lane `lightroom`.
// The run itself lives in lib/lightroom/run.ts (dependency-injected, unit-tested).
import { registerRunner } from '@/lib/pipeline/runners';
import { runLightRoom } from '@/lib/lightroom/run';

registerRunner('light-room', (ctx) => runLightRoom(ctx));
