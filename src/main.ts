import './style.css';
import { SIM_DT, getTimeOfDay } from './core/clock';
import { createGameState, type NewGameOptions } from './sim/spawn';
import { Simulation } from './sim/sim_loop';
import { serializeGameState, deserializeGameState } from './sim/save_load';
import { nearestTalkableNpc } from './sim/ai/npc_trade';
import { IsoRenderer } from './view/iso_renderer';
import { InputController } from './view/input';
import { HudOverlay } from './view/ui/hud_overlay';
import { BodyDiagramUi } from './view/ui/body_diagram_ui';
import { InventoryUi } from './view/ui/inventory_ui';
import { CharacterUi } from './view/ui/character_ui';
import { MenuUi } from './view/ui/menu_ui';
import { WorldMapUi } from './view/ui/world_map_ui';
import { SoundDirector } from './view/audio/sound_director';

/** App entry point: fixed-step Sim -> View loop, input, UI and quick save/load. */

const SAVE_KEY = 'zombiecity.quicksave.v1';
const MUTE_KEY = 'zombiecity.muted';
const MAX_STEPS_PER_FRAME = 8;
/** While asleep, time runs 40x faster (a night passes in ~12 real seconds), capped per frame. */
const SLEEP_TIME_SCALE = 40;
const SLEEP_STEPS_PER_FRAME = 120;
const UI_INTERVAL = 1 / 8;

class Game {
  renderer = new IsoRenderer();
  audio = new SoundDirector();
  sim: Simulation | null = null;
  input!: InputController;
  hud!: HudOverlay;
  body!: BodyDiagramUi;
  inv!: InventoryUi;
  char!: CharacterUi;
  menu!: MenuUi;
  map!: WorldMapUi;
  private mapRefresh = 0;
  paused = false;
  private acc = 0;
  private uiTimer = 0;
  private fps = 60;

  async boot(): Promise<void> {
    const host = document.getElementById('game') as HTMLElement;
    const ui = document.getElementById('ui') as HTMLElement;
    await this.renderer.init(host);
    this.input = new InputController(this.renderer.app.canvas);
    const send = this.input.command.bind(this.input);
    this.hud = new HudOverlay(ui);
    this.body = new BodyDiagramUi(ui, send);
    this.inv = new InventoryUi(ui, send);
    this.char = new CharacterUi(ui);
    this.map = new WorldMapUi(ui);
    this.menu = new MenuUi(ui, (o) => this.start(o), () => this.quickLoad());
    this.input.onHotkey = (code) => this.hotkey(code);
    // Browsers only allow audio after a user gesture.
    const unlock = (): void => this.audio.unlock();
    window.addEventListener('keydown', unlock);
    window.addEventListener('mousedown', unlock);
    try { if (localStorage.getItem(MUTE_KEY) === '1') this.audio.engine.setMuted(true); } catch { /* storage blocked */ }
    this.input.onWheel = (d) => { this.renderer.zoom = Math.max(0.5, Math.min(2.2, this.renderer.zoom * (d > 0 ? 0.9 : 1.1))); };
    this.renderer.app.ticker.add((t) => this.frame(t.deltaMS / 1000));
    const params = new URLSearchParams(location.search);
    const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e6);
    const mp = params.get('map');
    const map = mp === 'test' || mp === 'neighborhood' ? mp : 'county';
    if (params.has('autostart')) this.start({ seed, map, occupation: params.get('occupation') ?? 'unemployed', traits: [] });
    else this.menu.showNewGame({ seed, map, hasSave: this.hasSave() });
  }

  start(opts: NewGameOptions): void {
    this.attach(new Simulation(createGameState(opts)));
  }

  private attach(sim: Simulation): void {
    this.sim = sim;
    this.renderer.bind(sim);
    this.audio.bind(sim);
    this.inv.close();
    sim.bus.on('CONTAINER_SEARCHED', (e) => { if (e.actorId === sim.state.player.actor.id) this.inv.show(e.containerId); });
    this.acc = 0;
  }

  private hasSave(): boolean {
    try { return localStorage.getItem(SAVE_KEY) !== null; } catch { return false; }
  }

  quickSave(): void {
    if (!this.sim || this.sim.state.gameOver) return;
    try {
      localStorage.setItem(SAVE_KEY, serializeGameState(this.sim.state));
      this.sim.bus.emit('MESSAGE', { text: 'Game saved (F9 to load).', tone: 'good' });
    } catch (err) {
      this.sim.bus.emit('MESSAGE', { text: `Save failed: ${String(err)}`, tone: 'danger' });
    }
  }

  quickLoad(): boolean {
    let json: string | null = null;
    try { json = localStorage.getItem(SAVE_KEY); } catch { /* storage blocked */ }
    if (!json) { this.sim?.bus.emit('MESSAGE', { text: 'No quick save found.', tone: 'warn' }); return false; }
    this.attach(new Simulation(deserializeGameState(json)));
    this.menu.hide();
    this.sim?.bus.emit('MESSAGE', { text: 'Quick save loaded.', tone: 'good' });
    return true;
  }

  private hotkey(code: string): boolean {
    if (this.menu.open && code !== 'F9') return false;
    switch (code) {
      case 'KeyH': this.body.toggle(); return true;
      case 'KeyI': if (this.inv.open) this.inv.close(); else this.inv.show(null); return true;
      case 'KeyC': this.char.toggle(); return true;
      case 'KeyT': {
        const npc = this.sim && nearestTalkableNpc(this.sim.state);
        if (npc) this.inv.showTrade(npc.actor.id);
        else this.sim?.bus.emit('MESSAGE', { text: 'Nobody to talk to nearby.', tone: 'info' });
        return true;
      }
      case 'F2': this.renderer.debug.enabled = !this.renderer.debug.enabled; return true;
      case 'F4': {
        const mode = this.renderer.weather.cycle();
        this.sim?.bus.emit('MESSAGE', { text: `Weather (view only): ${mode} (F4).`, tone: 'info' });
        return true;
      }
      case 'F5': this.quickSave(); return true;
      case 'F9': this.quickLoad(); return true;
      case 'KeyP': this.paused = !this.paused; return true;
      case 'KeyM': this.map.toggle(); this.mapRefresh = 0; return true;
      case 'KeyN': {
        const muted = this.audio.toggleMute();
        try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* storage blocked */ }
        this.sim?.bus.emit('MESSAGE', { text: muted ? 'Sound muted (N).' : 'Sound on (N).', tone: 'info' });
        return true;
      }
      case 'Slash': this.hud.showHelp = !this.hud.showHelp; return true;
      case 'Escape': this.body.toggle(false); this.inv.close(); this.char.toggle(false); this.map.toggle(false); return true;
      default: return false;
    }
  }

  private frame(dt: number): void {
    const sim = this.sim;
    this.fps = this.fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
    if (!sim) return;
    const running = !this.paused && !this.menu.open && !sim.state.gameOver;
    if (running) {
      const sleeping = sim.state.player.sleeping;
      this.acc += Math.min(dt, 0.25) * (sleeping ? SLEEP_TIME_SCALE : 1);
      const cap = sleeping ? SLEEP_STEPS_PER_FRAME : MAX_STEPS_PER_FRAME;
      let steps = 0;
      while (this.acc >= SIM_DT && steps < cap) {
        const a = sim.state.player.actor;
        const m = this.input.mouseScreen;
        sim.step(this.input.buildIntent(this.renderer.screenToWorldAt(m.x, m.y, a.pos.z)));
        this.acc -= SIM_DT;
        steps++;
      }
      if (steps === cap) this.acc = 0;
    }
    this.renderer.render(sim, dt);
    this.audio.update(dt);
    this.uiTimer -= dt;
    if (this.uiTimer <= 0) {
      this.uiTimer = UI_INTERVAL;
      const debug = this.renderer.debug.enabled;
      this.hud.update(sim, { debug, renderer: this.renderer.rendererName, fps: this.fps, paused: this.paused, perf: debug ? this.renderer.perfLine() : undefined });
      this.body.update(sim);
      this.inv.update(sim);
      this.char.update(sim);
      this.mapRefresh -= UI_INTERVAL;
      this.map.update(sim, this.mapRefresh <= 0);
      if (this.mapRefresh <= 0) this.mapRefresh = 2;
      if (sim.state.gameOver && !this.menu.open) {
        const t = getTimeOfDay(sim.state.clock);
        this.menu.showGameOver(sim.state.gameOver, `You survived until day ${t.day}, ${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}.`);
      }
    }
  }
}

const game = new Game();
(globalThis as unknown as { __zc: Game }).__zc = game;
game.boot().catch((err) => {
  document.body.insertAdjacentHTML('beforeend', `<pre class="fatal">Failed to start: ${String(err)}</pre>`);
  throw err;
});
