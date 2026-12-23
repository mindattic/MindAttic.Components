import type { LaunchInfo, MindatticDesktopApi } from '@mindattic/electron-bridge/preload';

/**
 * The launch part of `window.mindattic.desktop` for renderer tests, answering as Main does: `launchInfo()` gives the
 * latest launch, and `relay` plays a second launch, whose `tour` stays the first launch's.
 *
 *   const launch = new FakeLaunch({ argv: ['D:\\Pics'], workingDirectory: 'D:\\' });
 *   launch.relay({ argv: ['more.png'], workingDirectory: 'E:\\' });
 */
export class FakeLaunch implements Pick<MindatticDesktopApi, 'launchInfo' | 'onLaunch'> {
  readonly #listeners = new Set<(info: LaunchInfo) => void>();
  #info: LaunchInfo;

  constructor(info: Partial<LaunchInfo> = {}) {
    this.#info = { args: {}, tour: false, ...info };
  }

  readonly launchInfo = (): Promise<LaunchInfo> => Promise.resolve(this.#info);

  readonly onLaunch = (listener: (info: LaunchInfo) => void): (() => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  /** A second launch hands its command line over. */
  relay(info: Partial<Omit<LaunchInfo, 'tour'>> = {}): void {
    this.#info = { args: {}, ...info, tour: this.#info.tour };
    for (const listener of [...this.#listeners]) listener(this.#info);
  }
}
