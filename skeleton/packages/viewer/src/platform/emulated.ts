/**
 * Desktop emulation (`?emulate`): installs the IWER WebXR runtime with a
 * synthetic room (@iwer/sem), then runs the real WebXR adapter against it.
 * Loaded only when requested, as a separate chunk.
 */
import type { CapabilityRequest } from '../capabilities.ts';
import { WebXRAdapter } from './webxr.ts';

/** Phone-like viewpoint: standing, looking slightly down. */
const EYE_HEIGHT_M = 1.45;
const PITCH_DOWN_RAD = (35 * Math.PI) / 180;
export const EMULATED_ROOM = 'sunlit_living_room';

export async function createEmulatedAdapter(request: CapabilityRequest): Promise<WebXRAdapter> {
  const { XRDevice, metaQuest3 } = await import('iwer');
  const device = new XRDevice(metaQuest3);
  // Force: on a phone or Quest browser a native navigator.xr already exists.
  device.installRuntime({ forceInstall: true });
  device.stereoEnabled = false;
  device.position.set(0, EYE_HEIGHT_M, 0);
  device.quaternion.set(-Math.sin(PITCH_DOWN_RAD / 2), 0, 0, Math.cos(PITCH_DOWN_RAD / 2));

  let room: string;
  try {
    const { SyntheticEnvironmentModule } = await import('@iwer/sem');
    device.installSEM(SyntheticEnvironmentModule);
    await device.sem?.loadDefaultEnvironment(EMULATED_ROOM);
    room = EMULATED_ROOM;
  } catch (err) {
    console.warn(
      '[hauntkit] synthetic environment unavailable; hit-test will not find surfaces',
      err,
    );
    room = 'failed';
  }
  (window as Window & { __hkDevice?: unknown }).__hkDevice = { device, room };
  return new WebXRAdapter(request, { kind: 'emulated' });
}
