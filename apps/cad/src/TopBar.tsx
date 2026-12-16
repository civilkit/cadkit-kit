// The dialogs and sheets over the workspace (TopBar), moved from main.tsx's JSX return.
import { Icon, InlineName, Ribbon, Slot, commandToItem, Tip } from '@kit/ui';
import { EXPORT_KINDS } from './commands';
import { ExportMenu } from './ExportMenu';
import { meshesOf } from './meshes/meshDoc';
import { SKETCH_TAB, activeRibbonTab } from './toolbarModel';
import { t } from './i18n';
import { reloadGuarded, rememberUpdated } from './updateCheck';
import { UpdateNotice } from './UpdateNotice';
import { files, store } from './appContext';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { CodeMode } from './ScriptPanel';
import type { Command, RibbonEntry, RibbonGroup, TreeDrop } from '@kit/ui';
import type { PartDoc } from '@ck/part-model';
import type { MeshQuality } from './ExportMenu';
import type { RefMeshExport } from './meshes/meshExport';
import type { InstallEvent } from './installPrompt';
import type { JSX } from 'preact';
import type { TreeActions } from './treeCommands';
import type { MenuItem } from './menuModel';
import type { Workspace } from '@kit/store';

export interface TopBarProps {
  anyDirty: () => boolean;
  codeMode: CodeMode;
  commands: Command[];
  doc: PartDoc | null;
  drawingOpen: boolean;
  exportChord: string;
  exportOpen: boolean;
  exportQuality: MeshQuality;
  exportRefMeshes: RefMeshExport;
  exportVisible: boolean;
  fileIds: Set<string>;
  guardedAll: (go: () => void | Promise<void>) => void;
  installEv: InstallEvent | null;
  isDirty: () => boolean;
  lay: { docked: JSX.Element[]; floating: JSX.Element | null; };
  left: JSX.Element | null;
  phone: boolean;
  phoneBar: JSX.Element;
  ribbonCommands: Command[];
  ribbonLayout: Record<string, { id: string; entries: RibbonEntry[]; }[]> | { Sketch: RibbonGroup[]; };
  scriptPanel: JSX.Element;
  setDrawingOpen: Dispatch<StateUpdater<boolean>>;
  setExportChord: Dispatch<StateUpdater<string>>;
  setExportOpen: Dispatch<StateUpdater<boolean>>;
  setExportQuality: (q: MeshQuality) => void;
  setExportRefMeshes: (v: RefMeshExport) => void;
  setExportVisible: (v: boolean) => void;
  setInstallEv: Dispatch<StateUpdater<InstallEvent | null>>;
  setPalette: Dispatch<StateUpdater<boolean>>;
  setSettings: Dispatch<StateUpdater<boolean>>;
  setTab: Dispatch<StateUpdater<string>>;
  setUpdate: Dispatch<StateUpdater<{ version?: string; } | null>>;
  showChat: () => void;
  showToolsHandle: boolean;
  sideHidden: boolean;
  sketching: { id: string; name: string; plane?: string; } | null;
  tab: string;
  tabStrip: JSX.Element | null;
  tabsInTop: boolean;
  ti: { actions: TreeActions; selected: string[]; treeProps: { selectedIds: string[]; dependents: string[]; onSelect: (id: string, mods?: { ctrl: boolean; shift: boolean; }) => void; renaming: string | null; onRenamingChange: Dispatch<StateUpdater<string | null>>; onRename: (id: string, name: string) => undefined; onRenameFolder: (name: string, to: string) => undefined; onDropOn: (drag: TreeDrop, target: TreeDrop) => undefined; onContextMenu: (target: TreeDrop, x: number, y: number, acts?: { rollbackHere?(): void; collapseAllFolders(): void; }) => void; onRefContextMenu: (id: string, x: number, y: number) => void; onRenamePart: (name: string) => void; rollback: number | null; onRollback: (count: number | null) => Promise<void>; onRemove: (id: string) => undefined; onToggleSuppress: (id: string) => undefined; onToggleFolder: (ids: string[], name: string) => undefined; }; menu: { x: number; y: number; items: MenuItem[]; } | null; runMenu: (id: string) => void; closeMenu: () => void; topRename: { active: boolean; begin: () => void; end: () => void; commit: (name: string) => void; }; onBodyDouble: (face: string) => void; };
  toggleLeftPanel: () => void;
  update: { version?: string; } | null;
  ws: Workspace;
}

export function TopBar(props: TopBarProps) {
  const { anyDirty, codeMode, commands, doc, drawingOpen, exportChord, exportOpen, exportQuality, exportRefMeshes, exportVisible, fileIds, guardedAll, installEv, isDirty, lay, left, phone, phoneBar, ribbonCommands, ribbonLayout, scriptPanel, setDrawingOpen, setExportChord, setExportOpen, setExportQuality, setExportRefMeshes, setExportVisible, setInstallEv, setPalette, setSettings, setTab, setUpdate, showChat, showToolsHandle, sideHidden, sketching, tab, tabStrip, tabsInTop, ti, toggleLeftPanel, update, ws } = props;
  return (
    <>
      {phone ? phoneBar : <div class="topbar">
        <Tip label={sideHidden ? t('app.nav.show') : t('app.nav.hide')} keys="[" side="bottom"><button class={'rb-btn tb-icon tb-nav' + (sideHidden ? ' nav-off' : '')} data-testid="nav-toggle" aria-label={sideHidden ? t('app.nav.show') : t('app.nav.hide')} aria-expanded={!sideHidden} onClick={toggleLeftPanel}><Icon name="panel-left" size={18} /></button></Tip>
        {showToolsHandle ? <button class="rb-btn show-tools" data-testid="show-tools" onClick={() => store.setWorkspace({ ribbon: 'compact' })}><Icon name="tools" size={18} />{t('app.showTools')}</button> : null}
        <Tip label={t('cmd.new-part')} keys="Ctrl+N" side="bottom"><button class="rb-btn tb-icon tb-new" aria-label={t('cmd.new-part')} onClick={() => commands.find((c) => c.id === 'new-part')!.run()}><Icon name="new-part" size={18} /></button></Tip>
        <Tip label={t('cmd.open')} side="bottom"><button class="rb-btn tb-icon" aria-label={t('cmd.open')} onClick={() => commands.find((c) => c.id === 'open')!.run()}><Icon name="open" size={18} /></button></Tip>
        <Tip label={t('cmd.save')} side="bottom"><button class="rb-btn tb-icon" aria-label={t('cmd.save')} disabled={!doc} onClick={() => commands.find((c) => c.id === 'save')!.run()}><Icon name="save" size={18} /></button></Tip>
        <ExportMenu items={EXPORT_KINDS.flatMap((k) => { const c = commands.find((x) => x.id === `export-${k}`)!; if (k === '3mf') { const pp = commands.find((x) => x.id === 'print-plate'); return pp ? [c, pp] : [c]; } if (k === 'glb') { const rn = commands.find((x) => x.id === 'export-render'); return rn ? [c, rn] : [c]; } return [c]; })} open={exportOpen && !!doc} onOpenChange={setExportOpen} keys="Ctrl+E" disabled={!doc} visibleOnly={{ on: exportVisible, onChange: setExportVisible }} meshQuality={{ quality: exportQuality, chord: exportChord, onQuality: setExportQuality, onChord: setExportChord }} refMeshes={doc && meshesOf(doc).length ? { value: exportRefMeshes, onChange: setExportRefMeshes } : undefined} />
        <Slot id="file-more" variant="icon" side="bottom" menu icon="more" title={t('app.fileMore')} items={['save-as', 'embed-geometry', 'recover-versions', 'import-step', 'mesh-to-solid', 'import-skp-hidden', 'rotate-skp', 'toggle-left-panel', 'reset-layout'].flatMap((id) => { const c = commands.find((x) => x.id === id); return c ? [commandToItem(c)] : []; })} />
        <Tip label={t('cmd.samples')} side="bottom"><button class="rb-btn tb-icon" aria-label={t('cmd.samples')} onClick={() => commands.find((c) => c.id === 'samples')!.run()}><Icon name="samples" size={18} /></button></Tip>
        {ti.topRename.active && doc
          ? <InlineName class="doc-name" value={doc.name} onCommit={ti.topRename.commit} onCancel={ti.topRename.end} />
          : null}
        {tabsInTop ? tabStrip
          : <b class="doc-name" hidden={ti.topRename.active && !!doc} onDblClick={() => { if (doc) ti.topRename.begin(); }}>{files.partName ?? doc?.name ?? t('app.noPart')}{isDirty() ? <span class="doc-dirty" title={t('app.discard.modified')}> •</span> : null}</b>}
        {update ? <UpdateNotice version={update.version} dirty={anyDirty()} onReload={() => reloadGuarded({ anyDirty, guard: (go) => guardedAll(go), reload: () => { rememberUpdated(update.version); location.reload(); } })} onLater={() => setUpdate(null)} /> : null}
        <div class="mode-tabs" role="tablist" aria-label={t('drawing.title')}>
          <button role="tab" aria-selected={!drawingOpen} class="rb-btn" onClick={() => setDrawingOpen(false)}>{t('drawing.tab.part')}</button>
          <button role="tab" aria-selected={drawingOpen} class="rb-btn" disabled={!doc} onClick={() => setDrawingOpen(true)}>{t('drawing.tab.drawing')}</button>
        </div>
        {installEv ? <button class="rb-btn install-btn" title={t('app.install.text')} onClick={() => { const ev = installEv; setInstallEv(null); void ev.prompt().then(() => ev.userChoice).catch(() => { /* closed without choosing */ }); }}>{t('app.install.action')}</button> : null}
        <button class="search-btn" onClick={() => setPalette(true)}><span class="search-label">{t('app.search')}</span> <kbd>F</kbd></button>
        <Tip label={t('chat.open')} side="bottom"><button class="rb-btn tb-icon" aria-label={t('chat.open')} data-testid="open-chat" onClick={showChat}><Icon name="chat" size={18} /></button></Tip>
        <Tip label={t('app.settings.title')} side="bottom"><button class="rb-btn tb-icon" aria-label={t('app.settings.title')} onClick={() => setSettings(true)}><Icon name="settings" size={18} /></button></Tip>
      </div>}
      {phone || tabsInTop ? null : tabStrip}
      {ws.ribbon !== 'off' && !phone ? <div class={'ribbon-wrap ' + ws.ribbon}><Ribbon commands={ribbonCommands} activeTab={activeRibbonTab(tab, !!sketching)} onTab={setTab} labels={ws.toolLabels} layout={ribbonLayout} hidden={fileIds} onlyTab={sketching ? SKETCH_TAB : undefined} tabLabel={(x) => (x === SKETCH_TAB && sketching ? t('app.sketch.editing', { name: sketching.name }) : undefined)} caption={(c) => t('rb.' + c.id, undefined, c.label)} /></div> : null}
      {ws.leftPanel === 'docked' ? left : null}
      {lay.docked}
      {codeMode === 'full' && !phone ? <div class="code-pane" data-mode={codeMode} data-testid="code-pane">{scriptPanel}</div> : null}
    </>
  );
}
