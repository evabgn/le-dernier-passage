import { KrakenEyeState } from '@/constants/KrakenEyeState';
import { KrakenPhase } from '@/constants/KrakenPhase';
import { ZoneId } from '@/constants/ZoneId';
import BoatModel from '@/models/BoatModel';
import HullModel from '@/models/HullModel';
import LighthouseModel from '@/models/LighthouseModel';
import ZoneModel from '@/models/ZoneModel';
import { Action } from '@benjos/cookware';
import { MathUtils } from 'three';
import type { FolderApi } from 'tweakpane';

interface KrakenParams {
    firstClosedDuration: number;
    warningDuration: number;
    openDuration: number;
    reactionTime: number;
    speedMargin: number;
    lampTurnLimit: number;
    lampTurnResponse: number;
    eyeAhead: number;
    eyeFollow: number;
    openResponse: number;
    closeResponse: number;
    glimmer: number;
    pulseDecay: number;
    swallowProgress: number;
}

class KrakenModel {
    private static readonly _WARNING_BEATS: number = 3;
    private static readonly _DEFAULT_PARAMS: KrakenParams = {
        firstClosedDuration: 2,
        warningDuration: 2.4,
        openDuration: 6,
        reactionTime: 0.6,
        speedMargin: 0.4,
        lampTurnLimit: 12,
        lampTurnResponse: 3,
        eyeAhead: 6,
        eyeFollow: 2,
        openResponse: 8,
        closeResponse: 3,
        glimmer: 0.12,
        pulseDecay: 4,
        swallowProgress: 0.8,
    };

    private readonly _params: KrakenParams = { ...KrakenModel._DEFAULT_PARAMS };
    private _phase: KrakenPhase = KrakenPhase.DORMANT;
    private _eyeState: KrakenEyeState = KrakenEyeState.CLOSED;
    private _eyeTime = 0;
    private _eyeDuration = 0;
    private _beat = 0;
    private _openness = 0;
    private _pulse = 0;
    private _eyeX = 0;
    private _eyeZ = 0;
    private _eyeTargetX = 0;
    private _eyeTargetZ = 0;
    private _eyeHeading = 0;
    private _hasSeized = false;
    private _lampTurn = 0;
    public readonly onPhaseChange = new Action<[KrakenPhase]>();
    public readonly onEyeBeat = new Action<[number]>();
    public readonly onEyeOpen = new Action();
    public readonly onEyeClose = new Action();
    public readonly onSeize = new Action();

    public reset(): void {
        this._phase = KrakenPhase.DORMANT;
        this._hasSeized = false;
        this._lampTurn = 0;
        this._openness = 0;
        this._pulse = 0;
        this._setEyeState(KrakenEyeState.CLOSED, this._params.firstClosedDuration);
        this._placeEye();
    }

    private _getLighthouseDistance(): number {
        return Math.hypot(LighthouseModel.x - BoatModel.x, LighthouseModel.z - BoatModel.z);
    }

    private _updatePhase(): void {
        if (this._phase !== KrakenPhase.DORMANT) return;
        if (ZoneModel.currentZone === ZoneId.KRAKEN || this._getLighthouseDistance() <= ZoneModel.krakenRadius)
            this._startWatch();
    }

    private _setPhase(phase: KrakenPhase): void {
        this._phase = phase;
        this.onPhaseChange.execute(phase);
    }

    private _startWatch(): void {
        this._setEyeState(KrakenEyeState.CLOSED, this._params.firstClosedDuration);
        this._placeEye();
        this._setPhase(KrakenPhase.WATCH);
    }

    private _setEyeState(state: KrakenEyeState, duration: number): void {
        this._eyeState = state;
        this._eyeTime = 0;
        this._eyeDuration = duration;
        this._beat = 0;
    }

    private _updateEye(dt: number, lampTurnSpeed: number): void {
        this._eyeTime += dt;
        this._lampTurn = MathUtils.damp(this._lampTurn, lampTurnSpeed, this._params.lampTurnResponse, dt);
        if (this._eyeState === KrakenEyeState.WARNING) this._updateBeats();
        if (this._eyeState === KrakenEyeState.OPEN) this._watchBoat();
        if (this._eyeTime >= this._eyeDuration) this._nextEyeState();
    }

    private _updateBeats(): void {
        const beatDuration = this._eyeDuration / KrakenModel._WARNING_BEATS;
        while (this._beat < KrakenModel._WARNING_BEATS && this._eyeTime >= this._beat * beatDuration) {
            this._pulse = 1;
            this.onEyeBeat.execute(this._beat);
            this._beat++;
        }
    }

    private _watchBoat(): void {
        if (this._hasSeized || this._eyeTime < this._params.reactionTime) return;
        if (BoatModel.speed > this.speedLimit || this.isLampMoving) this._seize();
    }

    private _seize(): void {
        this._hasSeized = true;
        HullModel.wreck();
        this.onSeize.execute();
    }

    private _nextEyeState(): void {
        const { warningDuration, openDuration } = this._params;
        switch (this._eyeState) {
            case KrakenEyeState.CLOSED:
                this._setEyeState(KrakenEyeState.WARNING, warningDuration);
                break;
            case KrakenEyeState.WARNING:
                this._setEyeState(KrakenEyeState.OPEN, openDuration);
                this.onEyeOpen.execute();
                break;
            case KrakenEyeState.OPEN:
                this._leave();
                break;
        }
    }

    private _leave(): void {
        this._setEyeState(KrakenEyeState.CLOSED, Infinity);
        this.onEyeClose.execute();
        this._setPhase(KrakenPhase.GONE);
    }

    private _placeEye(): void {
        this._eyeHeading = BoatModel.heading;
        this._updateEyeTarget();
        this._eyeX = this._eyeTargetX;
        this._eyeZ = this._eyeTargetZ;
    }

    private _updateEyeTarget(): void {
        const eyeAhead = this._hasSeized ? 0 : this._params.eyeAhead;
        this._eyeTargetX = BoatModel.x + Math.sin(this._eyeHeading) * eyeAhead;
        this._eyeTargetZ = BoatModel.z + Math.cos(this._eyeHeading) * eyeAhead;
    }

    private _updateEyeLook(dt: number): void {
        const { openResponse, closeResponse, glimmer, pulseDecay, eyeFollow } = this._params;
        const target = this._getOpennessTarget(glimmer);
        const response = target > this._openness ? openResponse : closeResponse;
        this._openness = MathUtils.damp(this._openness, target, response, dt);
        this._pulse = Math.max(0, this._pulse - pulseDecay * dt);
        this._eyeHeading = MathUtils.damp(this._eyeHeading, BoatModel.heading, eyeFollow, dt);
        this._updateEyeTarget();
        this._eyeX = MathUtils.damp(this._eyeX, this._eyeTargetX, eyeFollow, dt);
        this._eyeZ = MathUtils.damp(this._eyeZ, this._eyeTargetZ, eyeFollow, dt);
    }

    private _getOpennessTarget(glimmer: number): number {
        if (this._hasSeized) return BoatModel.sinkProgress < this._params.swallowProgress ? 1 : 0;
        if (this._phase !== KrakenPhase.WATCH) return 0;
        if (this._eyeState === KrakenEyeState.OPEN) return 1;
        if (this._eyeState === KrakenEyeState.WARNING) return glimmer * this._pulse;
        return 0;
    }

    public update(dt: number, lampTurnSpeed: number): void {
        this._updatePhase();
        if (this._phase === KrakenPhase.WATCH) this._updateEye(dt, lampTurnSpeed);
        this._updateEyeLook(dt);
    }

    public dismiss(dt: number): void {
        if (this._eyeState !== KrakenEyeState.CLOSED) this._setEyeState(KrakenEyeState.CLOSED, Infinity);
        this._phase = KrakenPhase.DORMANT;
        this._updateEyeLook(dt);
    }

    public drag(dt: number): void {
        if (this._phase !== KrakenPhase.WATCH) {
            this.dismiss(dt);
            return;
        }
        this._hasSeized = true;
        this._updateEyeLook(dt);
    }

    public setupDebug(folder: FolderApi): void {
        const krakenFolder = folder.addFolder({ title: 'Kraken Model', expanded: false });
        krakenFolder.addBinding(this, 'phase', { readonly: true });
        krakenFolder.addBinding(this, 'eyeState', { readonly: true });
        krakenFolder.addBinding(this, 'lampTurn', { readonly: true });
        krakenFolder.addBinding(this._params, 'firstClosedDuration', { min: 0, max: 15, step: 0.1 });
        krakenFolder.addBinding(this._params, 'warningDuration', { min: 0.3, max: 6, step: 0.1 });
        krakenFolder.addBinding(this._params, 'openDuration', { min: 0.5, max: 20, step: 0.1 });
        krakenFolder.addBinding(this._params, 'reactionTime', { min: 0, max: 3, step: 0.05 });
        krakenFolder.addBinding(this._params, 'speedMargin', { min: 0, max: 3, step: 0.05 });
        krakenFolder.addBinding(this._params, 'lampTurnLimit', { min: 1, max: 90, step: 1 });
        krakenFolder.addBinding(this._params, 'lampTurnResponse', { min: 0.5, max: 20, step: 0.5 });
        krakenFolder.addBinding(this._params, 'eyeAhead', { min: -20, max: 20, step: 0.5 });
        krakenFolder.addBinding(this._params, 'eyeFollow', { min: 0.05, max: 10, step: 0.05 });
        krakenFolder.addBinding(this._params, 'openResponse', { min: 0.5, max: 30, step: 0.5 });
        krakenFolder.addBinding(this._params, 'closeResponse', { min: 0.5, max: 30, step: 0.5 });
        krakenFolder.addBinding(this._params, 'glimmer', { min: 0, max: 1, step: 0.01 });
        krakenFolder.addBinding(this._params, 'pulseDecay', { min: 0.5, max: 20, step: 0.5 });
        krakenFolder.addBinding(this._params, 'swallowProgress', { min: 0, max: 1, step: 0.01 });
    }

    public get phase(): KrakenPhase {
        return this._phase;
    }

    public get eyeState(): KrakenEyeState {
        return this._eyeState;
    }

    public get isWatching(): boolean {
        return this._phase === KrakenPhase.WATCH && this._eyeState === KrakenEyeState.OPEN;
    }

    public get isPresent(): boolean {
        return this._phase === KrakenPhase.WATCH;
    }

    public get lampTurn(): number {
        return this._lampTurn;
    }

    public get isLampMoving(): boolean {
        return this._lampTurn > this._params.lampTurnLimit;
    }

    public get lampDanger(): number {
        return MathUtils.clamp(this._lampTurn / this._params.lampTurnLimit, 0, 1);
    }

    public get hasSeized(): boolean {
        return this._hasSeized;
    }

    public get eyeOpenness(): number {
        return this._openness;
    }

    public get eyePulse(): number {
        return this._pulse;
    }

    public get eyeX(): number {
        return this._eyeX;
    }

    public get eyeZ(): number {
        return this._eyeZ;
    }

    public get speedLimit(): number {
        return BoatModel.minSpeed + this._params.speedMargin;
    }

    public get eyeAhead(): number {
        return this._params.eyeAhead;
    }

    public get eyeHeading(): number {
        return this._eyeHeading;
    }
}

export default new KrakenModel();
