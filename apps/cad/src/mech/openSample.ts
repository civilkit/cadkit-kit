// The Suspension section's one-click sample: load the bundled double wishbone and come back to the panel that asked for it.
interface SampleEntry { id: string; title: string; url: string }
export interface SampleDeps {
  list(): Promise<SampleEntry[] | undefined>;
  read(url: string): Promise<string>;
  load(text: string): Promise<unknown>;
  note(entry: SampleEntry): void;
  showPanel(): void;
}

export async function openSuspensionSample(d: SampleDeps): Promise<void> {
  const x = (await d.list())?.find((e) => e.id === 'suspension-double-wishbone');
  if (!x) return;
  await d.load(await d.read(x.url));
  d.note(x);
  d.showPanel();   // loading a file leaves the Motion tab
}
