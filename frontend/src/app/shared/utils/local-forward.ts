import { PortForwardDto } from '../models';

/** A finished forward, as the backend takes it. */
export interface LocalForwardInput {
  LocalPort: number;
  RemotePort: number;
}

/** One reported room port with its switch in the Connect dialog. */
export interface PortChoice {
  localPort: number;
  remotePort: number;
  on: boolean;
}

function isPort(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value < 65536;
}

/**
 * The room's reported ports as switches, off unless this session already
 * forwarded them. A reported number that is no real port is left out.
 */
export function portChoicesFor(
  reported: PortForwardDto[] | undefined,
  remembered: LocalForwardInput[],
): PortChoice[] {
  return (reported ?? [])
    .filter((forward) => isPort(forward.Port) && isPort(forward.TargetPort))
    .map((forward) => ({
      localPort: forward.Port,
      remotePort: forward.TargetPort,
      on: remembered.some(
        (rememberedForward) =>
          rememberedForward.LocalPort === forward.Port &&
          rememberedForward.RemotePort === forward.TargetPort,
      ),
    }));
}

/** The switched-on ports, as the backend takes them. */
export function forwardsOf(choices: PortChoice[]): LocalForwardInput[] {
  return choices
    .filter((choice) => choice.on)
    .map((choice) => ({ LocalPort: choice.localPort, RemotePort: choice.remotePort }));
}

const forwardsByRoom = new Map<string, LocalForwardInput[]>();

/** The ports last forwarded for a room, kept for this session only and never written to disk. */
export function rememberedForwards(room: { name: string; playhouse: string }): LocalForwardInput[] {
  return forwardsByRoom.get(`${room.playhouse}/${room.name}`) ?? [];
}

export function rememberForwards(
  room: { name: string; playhouse: string },
  forwards: LocalForwardInput[],
): void {
  forwardsByRoom.set(`${room.playhouse}/${room.name}`, forwards);
}
