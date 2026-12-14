import { createActivitySounds,activityCaptions } from '../../audio/tranquility.ts';
import type { AudioMixer } from './mixer.ts';
import type { EventBus } from '../core/events.ts';
import type { Settings } from '../input/settings.ts';

export function activitySounds(bus:EventBus,mixer:AudioMixer,settings:Settings){
  let sounds:ReturnType<typeof createActivitySounds>|undefined,volume:GainNode|undefined;
  bus.on('settings',s=>{if(volume)volume.gain.setTargetAtTime(s.effects**2,mixer.context.currentTime,.03);});
  bus.on('cafe:sound',cue=>{
    if(settings.captions&&activityCaptions[cue])bus.emit('caption',activityCaptions[cue]);
    if(!settings.effects||typeof AudioContext==='undefined')return;
    try{
      if(!sounds){
        volume=mixer.context.createGain();volume.gain.value=settings.effects**2;volume.connect(mixer.output);
        sounds=createActivitySounds(mixer.context,volume);
      }
      sounds.play(cue);
    }catch{ /* A missing audio device must not interrupt a paid session. */ }
  });
  return {stop(){sounds?.stop();},dispose(){sounds?.dispose();volume?.disconnect();}};
}
