/**
 * A phone does not quit: it goes to the background and comes back. The Android build dispatches
 * 'background' and 'foreground' here; the desktop never does (it pushes when it quits).
 */
export const lifecycle = new EventTarget()
