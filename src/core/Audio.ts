import { Howl, Howler } from 'howler';
export class Audio {
    private bed: Howl | null = null;
    private click: Howl | null = null;
    private muted = false;
    start(): void { if (!this.bed) {
        this.bed = new Howl({ src: [`${import.meta.env.BASE_URL}audio/rain.wav`], loop: true, volume: .2, preload: false });
        this.click = new Howl({ src: [`${import.meta.env.BASE_URL}audio/tick.wav`], volume: .15, preload: false });
        this.bed.load();
        this.click.load();
        this.bed.once('load', () => { if (!this.muted)
            this.bed?.play(); });
    }
    else if (!this.muted && !this.bed.playing())
        this.bed.play(); }
    tick(): void { if (!this.muted && this.click?.state() === 'loaded')
        this.click.play(); }
    toggle(): boolean { this.muted = !this.muted; Howler.mute(this.muted); if (!this.muted)
        this.start(); return this.muted; }
}
