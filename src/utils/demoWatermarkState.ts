let demoWatermarkActive = false;

export function setDemoWatermarkActive(active: boolean): void {
  demoWatermarkActive = Boolean(active);
}

export function isDemoWatermarkActive(): boolean {
  return demoWatermarkActive;
}
