import { SoundId } from '@/constants/SoundId';
import { ZoneId } from '@/constants/ZoneId';
import BoatModel from '@/models/BoatModel';
import StormModel from '@/models/StormModel';
import ZoneModel from '@/models/ZoneModel';
import { MathUtils } from 'three';
import type { FolderApi } from 'tweakpane';
import type AudioEmitter from './AudioEmitter';
import AudioLoop, { type AudioGetBuffer } from './AudioLoop';

export type AudioCreateEmitter = (id: SoundId) => AudioEmitter;

interface AudioHazardsParams {
    fogBellLevel: number;
    fogBellDistance: number;
    fogBellHeight: number;
    fogBellOrbitSpeed: number;
    heartbeatStartTime: number;
    heartbeatMinGain: number;
    heartbeatMaxGain: number;
    heartbeatMaxRate: number;
}

export default class AudioHazards {
    private static readonly _DEFAULT_PARAMS: AudioHazardsParams = {
        fogBellLevel: 1,
        fogBellDistance: 35,
        fogBellHeight: 1,
        fogBellOrbitSpeed: 4,
        heartbeatStartTime: 25,
        heartbeatMinGain: 0.35,
        heartbeatMaxGain: 1,
        heartbeatMaxRate: 1.35,
    };

    private readonly _params: AudioHazardsParams = { ...AudioHazards._DEFAULT_PARAMS };
    private readonly _createEmitter: AudioCreateEmitter;
    private readonly _heartbeat: AudioLoop;
    private _fogBell: AudioEmitter | null = null;
    private _fogBellAngle = Math.random() * Math.PI * 2;

    constructor(
        context: AudioContext,
        output: AudioNode,
        getBuffer: AudioGetBuffer,
        createEmitter: AudioCreateEmitter
    ) {
        this._createEmitter = createEmitter;
        this._heartbeat = new AudioLoop(context, output, SoundId.STORM_HEARTBEAT, getBuffer);
    }

    private _generateEmitters(): void {
        this._fogBell = this._createEmitter(SoundId.FOG_BELL);
    }

    public update(dt: number, isActive: boolean): void {
        if (!this._fogBell) this._generateEmitters();
        if (!isActive) {
            this._silence();
            return;
        }
        this._updateFogBell(dt);
        this._updateHeartbeat();
    }

    private _silence(): void {
        if (this._fogBell) this._fogBell.drive(0, 0, 0, 0);
        this._heartbeat.update(0, 1);
    }

    private _updateFogBell(dt: number): void {
        if (!this._fogBell) return;
        const { fogBellLevel, fogBellDistance, fogBellHeight, fogBellOrbitSpeed } = this._params;
        this._fogBellAngle += MathUtils.degToRad(fogBellOrbitSpeed) * dt;
        this._fogBell.drive(
            ZoneModel.getBoatWeight(ZoneId.FOG) * fogBellLevel,
            BoatModel.x + Math.sin(this._fogBellAngle) * fogBellDistance,
            fogBellHeight,
            BoatModel.z + Math.cos(this._fogBellAngle) * fogBellDistance
        );
    }

    private _updateHeartbeat(): void {
        const { heartbeatStartTime, heartbeatMinGain, heartbeatMaxGain, heartbeatMaxRate } = this._params;
        const remaining = StormModel.remainingTime;
        if (heartbeatStartTime <= 0 || remaining <= 0 || remaining > heartbeatStartTime) {
            this._heartbeat.update(0, 1);
            return;
        }
        const urgency = 1 - remaining / heartbeatStartTime;
        this._heartbeat.update(
            MathUtils.lerp(heartbeatMinGain, heartbeatMaxGain, urgency),
            MathUtils.lerp(1, heartbeatMaxRate, urgency)
        );
    }

    public setupDebug(folder: FolderApi): void {
        const hazardsFolder = folder.addFolder({ title: 'Hazards', expanded: false });
        hazardsFolder.addBinding(this._params, 'fogBellLevel', { min: 0, max: 3, step: 0.01 });
        hazardsFolder.addBinding(this._params, 'fogBellDistance', { min: 5, max: 150, step: 1 });
        hazardsFolder.addBinding(this._params, 'fogBellHeight', { min: 0, max: 20, step: 0.5 });
        hazardsFolder.addBinding(this._params, 'fogBellOrbitSpeed', { min: 0, max: 45, step: 0.5 });
        hazardsFolder.addBinding(this._params, 'heartbeatStartTime', { min: 0, max: 120, step: 1 });
        hazardsFolder.addBinding(this._params, 'heartbeatMinGain', { min: 0, max: 2, step: 0.01 });
        hazardsFolder.addBinding(this._params, 'heartbeatMaxGain', { min: 0, max: 2, step: 0.01 });
        hazardsFolder.addBinding(this._params, 'heartbeatMaxRate', { min: 0.5, max: 2, step: 0.01 });
    }
}
