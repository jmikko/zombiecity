import type { Renderer } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { isSnowing } from '../sim/world/seasons';
import { outdoorTemperature } from '../sim/world/environment';
import type { TextureBank } from './textures';
import type { LevelNodes } from './tile_layer';
import type { FxLevel } from './fx/fx_layer';
import type { WeatherLayer } from './fx/weather_layer';
import { WetLayer, type WetView } from './fx/wet_layer';
import { FloraWind } from './fx/flora_wind';
import { puddleRain } from './fx/wet_ground';
import { windStrength } from './fx/wind';

/**
 * View-only weather polish on the world layers: wet ground (puddles, darkened
 * roads, ripples) and wind (swaying trees and bushes, autumn leaves). Driven by
 * the living-world weather or the F4 preview; never touches the simulation.
 */
export class ScenePolish {
  private wet: WetLayer;
  private wind: FloraWind;
  private sim: Simulation | null = null;

  constructor(renderer: Renderer, bank: TextureBank, levels: LevelNodes[], fx: FxLevel[]) {
    this.wet = new WetLayer(renderer, fx.map((l) => l.decals));
    this.wind = new FloraWind(renderer, bank, levels.map((l) => l.objects), fx.map((l) => l.fx));
  }

  update(sim: Simulation, dt: number, v: WetView & { weather: WeatherLayer }): void {
    if (sim !== this.sim) { this.sim = sim; this.wet.reset(); this.wind.clear(); }
    const env = sim.state.env;
    const preview = v.weather.mode !== 'clear';
    const snowing = env.living && !preview && isSnowing(env, outdoorTemperature(env, sim.state.clock));
    const rain = v.weather.outdoorRain;
    this.wet.update(sim, dt, v, puddleRain(rain, snowing), preview);
    this.wind.update(dt, v.tileVersion, windStrength(rain, v.weather.storm), v.phase);
  }

  destroy(): void {
    this.wet.destroy();
    this.wind.destroy();
  }
}
