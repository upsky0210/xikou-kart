// Render-only settings. Physics always advances at the configured fixed step.
export const RENDER=Object.freeze({
  low:.7, medium:.9, high:1.5, auto:1.25,
  sampleSeconds:1.25, minFps:42, ratioStep:.2, minRatio:.65,
  detailRatio:.85, nearHigh:21, nearMedium:9, nearAuto:11, hysteresis:3,
  waveMs:80,
});
