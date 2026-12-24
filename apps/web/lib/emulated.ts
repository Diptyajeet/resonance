let answer: Promise<boolean> | undefined;

/**
 * True when the browser offers WebGPU without a graphics card, by doing its work on the
 * processor. That took 14 seconds to show a piece where WebGL took 2.
 */
export const webgpuIsEmulated = (): Promise<boolean> =>
  (answer ??= (async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    return adapter?.info.isFallbackAdapter ?? false;
  })().catch(() => false));
