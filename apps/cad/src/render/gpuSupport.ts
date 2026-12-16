// Whether this browser offers WebGPU (an adapter) — asked before any GPU memory is allocated, by Photo preview
// (rayzeePreview.ts) and by the Render dialog's GPU path (RenderDialog.tsx). A browser without WebGPU, or with it
// disabled, blocklisted or crashed, has no navigator.gpu or answers null.
export async function webgpuAvailable(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch { return false; }
}
