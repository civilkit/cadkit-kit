import { PLANE_IDS, isPlaneId, planeName, planeTag, setPlaneUp, viewPlaneIds, type PlaneId } from './planeNames';
import { withSmoothEdges } from './smoothEdges';
import { sketchTarget, lastSketchPlane } from './sketchTarget';
import { render, type ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createBrowserKernel } from '@ck/kernel-client/browser';
import { Session, type EditOp } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { signal, effect } from '@preact/signals-core';
import { appBuild, appVersion, buildText, loadAppVersion, versionLink } from './appVersion';
import { WhatsNewCallout } from './WhatsNewCallout';
import { availableLocales, locale as localeSignal, PSEUDO, setLocale } from '@kit/i18n';
import { BODY, createStore, meshPointName, MODE_FILTER, type DisplayLayer, type PickFilterKind, type SelectionMode, type Workspace } from '@kit/store';
import { toBodyMode } from './select/actions';
import { summarize } from './select/actions';
import { summaryText } from './select/summary';
import { SelectionList, chipsOf } from './select/SelectionList';
import { useRevealInTree } from './useRevealInTree';
import { isBodyName } from './select/model';
import { FilterMenu } from './select/FilterMenu';
import { Viewport, markerStyleFor } from '@kit/viewport';
import { autoCutFlip, cutProblem, editorFixes } from './editorFixes';
import { defaultExtrudeOp, KERNEL_SUPPORTS_NEW_BODY, nextBodyName } from './extrudeOp';
import { featureLabel, loftMoveAfter, pipeCutNotice } from './featureCreators';
import { blendSpanFromFaces } from './procSurfaceRules';
import { tangentChainOn, chainSelection, chainRefs, edgeRuns, noRoundEdges } from './roundChain';
import { refLight, type RefWorld } from './refHover';
import { faceNames, pickValue, LIST_PATHS, hasPointEntities, holeOps, revolveOps, type FeatureActions } from './featureCommands';
import { selectionInField } from './listPick';
import { annotate, gridCapture, expandFocus, rectangleAxisLocks, layoutDimensions, placementsOf, placementFromPointer, setDimPlacement, resetDimPlacement, applySnapConstraints, boxSelect, conflictingGeometry, constraintTargets, definitionMap, deleteEntity, fullyDefine, makeDriven, makeDriving, replaceCandidates, withoutConstraint, refAnnotations, refDimsOf, shownValue, removeDimension, removeRefDim, toggleRadiusDiameter, markNewAsConstruction, setConstruction, entityDims, entityShape, pickEntity, withPickedEntity, pointDims, removeConstraintById, setConstraintValue, setEntityDim, setPointDim, snapAt, alignSourceAt, toolById, OFFSET_FACE_KEY, sketchReferenceEdges, buildModelSnaps, attachModelSnap, constrainTypedPoint, newPointAt, opensCoordBox, coordBoxText, EMPTY_MODEL_SNAPS, type TypedPoint, type ExtrusionSpan, type ModelSnaps, type FieldSpec, type PanelSpec, type SnapHit, type ToolEnv, type ToolEvent, type ToolOutput, describeFree, freeParts, suggestionsFor, applySuggestion, tooltipItems, effectiveMarkMode, freedomHighlight, withoutSuggestion, type FreeItem, type Suggestion } from '@kit/sketch';
import type { SketchPreviewShape, UpAxis, ViewBody } from '@kit/viewport';
import {
  errorText, PanelBoundary, BusyOverlay, CommandPalette, type Command, Drawer, FeatureEditor, FeatureTree, HistoryLog, Icon, InlineName, Inspector, Ribbon, Slot, commandToItem, StatusBar, Tip, Toast, NotificationHistory, VarsContext, Sheet, BottomNav,
  type HistoryFilter, type SheetSnap, ToolTray, SPLIT_FRACTION, BROWSE_FRACTION,
} from '@kit/ui';
import { setIconSet, SignKey, OverlayHost, ProblemsContext, type Problem, type IconSet } from '@kit/ui';
import { navHidden, railMode, restoreHandles, undoRedoVisible } from './chromeModel';
import { CmdHint, PhoneEditBar } from './PhoneEdit';
import { ToolGrid } from './ToolGrid';
import { visibleCategories } from './phoneTools';
import { createWebPlatform, fileText } from '@kit/platform';
import { Controller, type ViewEdge, type ViewSink } from './controller';
import { opsFromDraftFor } from './pressPullDraft';
import { TabSet } from './tabs/tabSet';
import { StartCard } from './StartHereCard';
import { safeArea, watchSafeInsets } from './safeInsets';
import { showStartCard, isStartDismissed, dismissStart, resetStartDismissal, viewportContentRev, startDismissed } from './startContent';
import { TabStrip, type TabInfo } from './tabs/TabStrip';
import { importTarget, tabChangeBlocked } from './tabs/importTab';
import { DocSwitcher } from './tabs/DocSwitcher';
import { DiagnosticsCard, DiagnosticsWarnings } from './DiagnosticsCard';
import { INFO_WARNING, warningEntries, warningTips } from './featureWarnings';
import { ViewNav } from './ViewNav';
import { newBreakage, type DiagRoot, type Diagnosis } from './errorSummary';
import { composeMessage, maxSizeOf, maxSizeText, summaryLine, userReason } from './diagnosticsText';
import { previewChecking } from './previewState';
import { dxfToSketch, svgToSketch } from '@kit/io';
import { importDxfIntoSketch, importErrorNotice } from './dxfSketch';
import { importSvgIntoSketch, svgErrorNotice } from './svgSketch';
import { bodiesOfFeature, EXTRACT_KEYS, planExtract, planFolderExport, REFUSAL_KEYS, type ExtractRefusal, type FolderFormat } from './folderExport';
import { fileStem, exportCkpart, exportGlb, exportObj, exportThreeMf, exportStlBodies, exportSketchDxf, exportScript, exportStep, exportStl, exportViewsDxf, meshRequest, type ExportNotice, type ExportResult } from './exportFiles';
import { buildUrdfInputFromDoc, exportUrdf } from './exportUrdf';
import { exportUsdz } from './exportUsdz';
import { exportHtmlViewer } from './exportHtmlViewer';
import { exportPrintPlate3mf, type PlateBodyInput, type PlateLayoutResult } from './printPlate';
import { PrintPlateDialog } from './PrintPlateDialog';
import { RenderDialog } from './render/RenderDialog';
import { renderInputOf, type RenderInput } from './render/renderInput';
import { PhotoPreview } from './render/PhotoPreview';
import { RenderPanel } from './render/RenderPanel';
import { photoPreviewOn, setPhotoPreview } from './render/photoSettings';
import { buildCommands, matchShortcut, EXPORT_KINDS, MESH_EXPORT_KINDS, type ExportKind } from './commands';
import { useTreeInteraction } from './useTreeInteraction';
import { treeKey } from './treeCommands';
import { ExportMenu, MESH_QUALITIES, type MeshQuality } from './ExportMenu';
import { ContextMenu } from './ContextMenu';
import { HISTORY_FOLDER } from './historyFolder';
import { toEntries, type Rejection } from './history';
import { editSummaries } from './timelineDiff';
import { CheckPanel } from './CheckPanel';
import { useDesignCheck } from './useDesignCheck';
import { InspectPanel, scrollMassIntoView } from './inspect/InspectPanel';
import { useInspect } from './inspect/useInspect';
import { SectionBar } from './inspect/SectionBar';
import { sketchSectionPlane, sectionChipShown } from './inspect/sectionEdit';
import { addsMaterial, junctionFilletOps } from './junction';
import { QuickMeasure, useQuickMeasure } from './inspect/QuickMeasure';
import { LibraryDialog, type SampleEntry } from './LibraryDialog';
import { HubDialog } from './hub/HubDialog';
import { HubRegistryStore } from './hub/registry';
import { partItem } from './library/entries';
import { DiscardDialog } from './DiscardDialog';
import { KnurlExportAsk, KnurlExportFailed } from './KnurlExportDialog';
import { BakeCache, idbBakeBackend } from './bakeCache';
import { chooseKnurlExport, type BakeRun } from './knurlExport';
import { mayBeSlow } from './exportKnurl';
import { KNURL_BAKE_SECONDS, loadExportPrefs, saveExportPrefs, type ExportPrefs } from './exportPrefs';
import { FileManager } from './files/fileManager';
import { PREVIEW_MIN_CHARS } from './files/stepPreview';
import { PreviewTree } from './files/PreviewTree';
import { seemsZUp } from './files/importOrient';
import { importTimingsLine } from './files/importTimings';
import { SKP_DEFAULT_ORIENT, nextSkpOrient, skpImportOpts, skpNotices, type SkpOrient } from './files/skpImport';
import { stripThumbnail } from './files/docThumb';
import { createSaveThumbs } from './files/saveThumb';
import { makeDocThumbnail } from './files/docThumb';
import { whenIdle } from './library/thumbs';
import { browserKV } from './files/storage';
import { withCacheCap } from './kernelCaps';
import { createKernelRouter, chipOf, readEmbeddedKernel } from './kernelService';
import { packText, unpackDoc, warmPackCache, problemKey, packDocCached, assetSize, lightDoc } from './files/assets';
import { createAutosaver, clearAutosave, AUTOSAVE_ASSET_BUDGET, readAutosave, pickRestorable, pruneSlots, touchBeat, dropBeat, newTabId, slotKey, BEAT_EVERY, isTabs, sessionParts, type Autosave, type AutosaveTabs } from './files/autosave';
import { cleanSigAfterSave, mayClearAutosave } from './files/saveState';
import { RestoreDialog, RecoverDialog, SaveAsDialog, DropOverlay } from './files/FileDialogs';
import { ImportReportDialog } from './files/ImportReportDialog';
import { PyImportNotesDialog, type PyImportNotes } from './files/PyImportNotesDialog';
import { pyImportNotice } from './files/pycadNotice';
import { allSolid, importSummary, needsRepair, parseParts, parseRepairReport, repairOp, repairSummary, type ImportPart } from './files/importReport';
import { partOfStep, VOLUME_TOLERANCE } from './files/sldprtImport';
import { stepExportColors, stepImportAppearance } from './files/stepAttrs';
import { createSnapshots, idbBackend, featureCount } from './files/snapshots';
import { createViewCache, createBuildId, findView, keepSnapshot, idbViewBackend, embedSnapshot, checkEmbedded, takeEmbedded, shouldEmbed, readEmbedMode, toggledEmbedMode, embedModeAfterSaveAs, capEmbedded, sayTooBigOnce, type EmbedMode, type ViewData, type ViewRejection } from './files/viewCache';
import { cachedChip } from './files/cachedChip';
import { createAgentLink } from './agentLink/link';
import { ChatPanel } from './chat/ChatPanel';
import { chatDot } from './chat/connectModel';
import { createChatSession } from './chat/chatSession';
import { turnCard } from './chat/turnCard';
import { hiddenByDocument, sketchesToHide } from './sketchAutoHide';
import { suggestMates, blockedMates } from './assembly/mateSuggest';
import { mateEditorOpen } from './assembly/state';
import { mateFeature, newDraft, draftProblem } from './assembly/mateKinds';
import { claudeCodeProvider } from './chat/claudeCode';
import { dragHasFiles, planDrop } from './files/drop';
import { dropKind, partNameOf, OPEN_ACCEPT, IMPORT_ACCEPT, type DropKind } from './files/names';
import { importFcstd, resolveReferences, fcstdResolvers } from '@kit/fcstd';
import { importPyCadWithPreview, bodyCount, bodiesMade, looksLikePyCad, reportText, PyError, runPyCadLive, type Feat } from '@kit/pycad';
import { detectScriptLang } from './scriptLang';
import { previewViewData, pyPreview, storedPyPreview, wantPyPreview } from './files/pycadPreview';
import { importAec } from '@kit/aec';
import { importIpt } from '@kit/ipt';
import { importSolidcraft, kernelResolvers, kernelStepTools, type ScPart } from '@kit/solidcraft';
import { importNoteLines } from './files/importNotes';
import type { RecentEntry } from './files/recent';
import { DisplayMenu } from './DisplayMenu';
import { createAnalysisStore } from './analysisState';
import { AnalysisLegend } from './AnalysisControls';
import { ContinuityBar } from './ContinuityBar';
import { createContinuityStore } from './continuityState';
import { useContinuity } from './useContinuity';
import { NetBar } from './NetBar';
import { createNetStore } from './netState';
import { useNetEdit } from './useNetEdit';
import { FaceDots, FaceHistoryPopover } from './FaceHistoryUi';
import { createFaceHistoryStore } from './faceHistoryState';
import { createShaderStore } from './shaderPresets';
import { ViewRail, type LayerSet, type RailLayer, RAIL_LAYERS } from './ViewRail';
import type { StdViewId } from './ViewMenu';
import { addView, LAYER_KEYS, mergeViewField, readSavedViews, removeView, renameView, sameCamera, updateView, type SavedView, type ViewLayers, type ViewSnapshot } from './savedViews';
import { loadViewState, saveViewState } from './viewPersist';
import { displayPanel, toggleDisplayPanel } from './displayPanelState';
import { appearanceTarget } from './appearanceTarget';
import { DEFAULT_WIRE, defaultWireDiameter, helixData, helixShape, nextIds, normalPlane, wireOps, type WireOptions } from './helixWire';
import { HelixWirePanel } from './HelixWirePanel';
import { anchorsOf, buildFaceHistory, dotsFor } from './faceHistory';
import { createLookStore, effectiveAppearance, componentAppearances, componentKey, anyHidden, LOOK_KEY } from './look';
import { VariablesPanel } from './VariablesPanel';
import { BodiesPanel } from './BodiesPanel';
import { folderBodyRefs, moveGroupOps, combineBodyOps, copyBodyOps, freeBodyName, removeBodyOps, renameBodyOps, usedBodyNames, type BodyTarget, type CombineOp } from './bodyOps';
import { bodyShapes, faceMoments, faceVolumes, hideOthers, soloAll, matchLumps, listBodies, readBodyFields, resolveFaceLooks, rowOfName, setHidden, showAll, splitBodies, viewSpec, withViewportDefaults, withLook, withLooks, withName, seeThrough, withoutOpacity, type BodyLookSpec, type BodyRow, visibleMesh } from './bodies';
import { ScriptPanel, type CodeMode } from './ScriptPanel';
import { isTextEntry, scriptOwnsKey, viewKeysActive } from './keyGuard';
import { runsInPlace } from './scriptTarget';
import { shouldWarnOnUnload } from './urlFlags';
import { evaluate as evaluateScript, runScript } from '@kit/script';
import { scopeOf } from './variables';
import { valueOf } from '@kit/ui';
import { MaterialEditor, type MaterialChoice } from './MaterialEditor';
import { findMaterial, loadUseColour, appearanceOfMaterial, boardLook } from './materials';
import { HoleEditor } from './HoleEditor';
import { CornerHolesPanel, plateFromOutline, type PlateInfo } from './CornerHolesPanel';
import { KnurlWizard } from './KnurlWizard';
import { ScrewWizard } from './ScrewWizard';
import { DEFAULT_SCREW, screwIssue, screwOps, type ScrewParams } from './screw';
import { WasherWizardHost } from './wizards/WasherWizardHost';
import { SpringWizard } from './SpringWizard';
import { CaseWizard } from './CaseWizard';
import { PluginPanel } from './PluginPanel';
import { pluginOps, runOfFolder, type PluginSel } from './pluginRun';
import { addCurvesToDraft, draftCurves, draftPicked, previewShapes } from './sketchPluginBridge';
import { MoveGroupDialog } from './MoveGroupDialog';
import { builtinRegistry, checkParams, contextOf, defaultsOf, PluginManager, type ReadResult, type Values } from '@kit/plugin';
import { wasmGenerators, wasmReaders, runSandboxed, isRelease, convertRelease } from '@kit/plugin-wasm';
import { idbPluginStore, thirdPartyEnabled } from './pluginStore';
import { PLUGIN_API_VERSION } from './pluginRun';
import { DEFAULT_CASE, caseIssue, caseOps, type CaseParams } from './case';
import { TrayWizard } from './TrayWizard';
import { DEFAULT_TRAY, trayIssue, trayOps, type TrayParams } from './tray';
import { DEFAULT_SPRING, springIssue, springOps, type SpringParams } from './spring';
import { InsertWizard, NutWizard, StandoffWizard } from './FastenerWizards';
import { seatParams } from './heatSetSeat';
import { planNutPocket, nutPocketScript } from './nutPocket';
import { bodyNames, fastenerIssue, fastenerOps, openFastener as newFastener, type FastenerWizardState } from './fasteners';
import { DEFAULT_WASHER, type WasherParams } from './washer';
import { FastenHoleWizard } from './FastenHoleWizard';
import { TeardropDialog, type TeardropChoice } from './TeardropDialog';
import { planTeardrop, teardropScript } from './teardrop';
import { wizardGroupName } from './wizardGroup';
import { applyTeardrop } from './teardropApply';
import './teardrop/strings';
import { allHoles, HoleIndex, patternHoles, readFastenHole, type FastenHole } from './fastenHole';
import { fastenOps, type FastenTarget } from './fasten';
import { BearingWizard } from './BearingWizard';
import { BikeWizard } from './BikeWizard';
import { BikeFrameWizard } from './BikeFrameWizard';
import { bikeFrameIssue, bikeFrameOps, DEFAULT_BIKE_FRAME, type BikeFrameParams } from './bikeFrame';
import { HelpButton, HelpHost } from './HelpButton';
import { ShortcutSheet } from './ShortcutSheet';
import { matchCombo } from './keymap';
import { applyKeymap, getBindings, keyOf, subscribeKeymap } from './keymapStore';
import { currentTopic } from './helpMap';
import { FramePanel } from './frame/FramePanel';
import { rotatedEnd, skeletonJoints, skeletonSegments, toSketch2, type GeomJoint } from './frame/frameGeom';
import { adoptFrameLibraries, loadStoredLibrary } from './frame/frameUserLib';
import { Sketch3dPanel, type Sketch3dHost, type Sketch3dResult } from './sketch3d/Sketch3dPanel';
import { draftOf as sk3dDraftOf, emptyDraft as sk3dEmpty, normalPlane as sk3dNormalPlane, sketch3dCurves, sketch3dOps, type Draft3, type P3 as P3d, type SnapCandidate } from './sketch3d/model';
import { MeshPanel } from './meshes/MeshPanel';
import { MeshImportDialog } from './meshes/MeshImportDialog';
import { ImportKindDialog, readChoice, type ImportKind } from './files/ImportKindDialog';
import { RecogniseDialog, type Outcome, type Stage } from './recognise/RecogniseDialog';
import { analyseStep } from './recognise/analyse';
import { rebuildDropping } from './recognise/rebuild';
import { ORIGINAL_BODY } from './referenceBody';
import { recogniseInBrowser } from './recognise/quiddityClient';
import './recognise/strings';
import { orientOf, SKP_MESH_MAX_FACES, SKP_ROT, skpMeshRecord } from './files/skpMesh';
import { refMeshBodies, type RefMeshExport } from './meshes/meshExport';
import { UnderlayPanel, type Calibration } from './UnderlayPanel';
import { MAX_UNDERLAY_BYTES, UNDERLAY_ACCEPT, UNDERLAY_KEY, calibrated, mimeOfName, newUnderlay, pruneUnderlays, readImage, shapeOf, underlayFor, underlaysOf, withUnderlay, withoutUnderlay, type Underlay } from './underlay';
import { meshesOf, bytesToBase64Async, matRuns, nextMeshId, matrixOf, decode as decodeMesh, pickMeshes, nearestOnMeshes, projectAlong, allWorldBox, worldBox, MESH_KEY, type MeshRec } from './meshes/meshDoc';
import { buildMeshRecord, guessUnit, meshNoteLines, probeMesh, type MeshKind, type MeshProbe } from './meshes/meshImport';
import { planeThrough, type PlaneKind } from './meshes/meshEdit';
import { treeMeshRows } from './meshes/meshTree';
import { meshSolidBody, meshSolidMeshes, useMeshSolid } from './meshes/useMeshSolid';
import type { StlUnit } from '@kit/io';
import { frameDrawing, refreshTables } from './frame/frameDrawing';
import { sanitizeDrawing } from './drawing/model';
import { DEFAULT_FRAME, ensureForDocument, ensureProfiles, frameProfileIds, regionLoaded, regionOfId, partMaterialFor, type FrameReport, jointFaces, jointOfFace, frameFeature, frameOps, freeId, paramsFromFeature, readFrames, skeletons, type FrameParams } from './frame/frameLib';
import { bikeIssue, bikeOps, DEFAULT_BIKE, type BikeParams } from './bikeGear';
import { bearingIssue, bearingOps, DEFAULT_BEARING, seatOnFace, type BearingParams } from './bearing';
import { knurlDependents, knurlOwner, knurlReplaceOps, paramsFromCosmetic, replaceCosmetic, type KnurlOwner } from './knurlEdit';
import { DEFAULT_KNURL, cosmeticToCutOps, knurlCosmetic, knurlIssue, knurlOps, knurlTarget, readCosmeticKnurls, startParams, type KnurlParams } from './knurl';
import { DEFAULT_CORNER, faceOutline, readCornerHoles, withCornerHoles, type CornerRecord, type Pt as HolePt } from './cornerHoles';
import { holeDiameter, loadHolePrefs, newHole, newHoleOnFace } from './holeData';
import { optionsFor } from './FeatureOptions';
import { asSurfaceOp, closeWithLineOp, joinGapsOp, openProfile, thinOf } from './thinRules';
import { ThreadEditor } from './ThreadEditor';
import { followedFaces, type ThreadEntry } from './patternThreads';
import { GearEditor } from './GearEditor';
import { gearCommitOps, gearOwner, readGear, type GearParams } from './gearData';
import { PropellerWizard } from './PropellerWizard';
import { MarineWizard } from './MarineWizard';
import { DEFAULT_MARINE, MarineError, marineErrors, marineOps, marineOthers, marineOwner, marinePlan, marineSpacings, type MarineParams } from './marineData';
import { ImpellerWizard } from './ImpellerWizard';
import { DEFAULT_IMPELLER, ImpellerError, impellerErrors, impellerOps, impellerOwner, impellerPlan, impellerStationsTried, type ImpellerParams } from './impellerData';
import { DEFAULT_PROP, PropError, freePrefix, propErrors, propOps, propOwner, propPlan, type PropParams } from './propData';
import { defineVariable, readVars } from './variables';
import { dimensionMenu } from './sketchDimMenu';
import { dimTabOrder, nextDim } from './dimTab';
import { featureMemory, applyExtrudeMemory, memoryOp, recallFor } from './featureMemory';
import { cylinderOfFace, cylindersOfFaces, faceExtent, holeWallFaces, isHoleWall, loadThreadPrefs, threadGroup, threadOpsForFaces } from './threadData';
import { planeRefOf, redefinePlaneOps, redefineSelf, type SketchPlaneRef } from './redefinePlane';
import { holeThreadEditOps, linkedThreads, type HoleThread } from './holeThread';
import type { ThreadEntryLike } from './handles/threadHandle';
import { SketchToolStrip, SketchRailSections, sketchRibbonGroups } from './SketchToolStrip';
import { addedSummary } from './fullyDefineMsg';
import { SketchFreedomList } from './SketchFreedom';
import { constraintsStartFolded } from './dofPopover';
import { tooltipText } from './freedomText';
import { ToolRail } from './ToolRail';
import { selectionKind } from './menuModel';
import { pluginDocContext, selectionItems } from './pluginDoc';
import { addPick, clearPicks, designChanged, docSketches, mergeViewPicks, pickHighlightKeys, pickPlan, profileItem, sketchItem, toggleViewPicks, type DesignRev } from './pluginPicks';
import { pluginPoseMaps, readPluginJoints } from './pluginMotion';
import { useSheet } from './sheet/useSheet';
import { applyCornerPick, cornerSelectionKeep } from './sheet/options';
import { flangeActions, setSpanPicked } from './sheet/flangeActions';
import { legFrame, nearestOnPolyline, patchSpanPoints, profileOf, segBounds, spanOf } from './sheet/flangeShape';
import { freeFeatureNumber, outlineCandidates } from './sheet/flangeSketch';
import { legGeometry } from './sheet/legGeometry';
import { tabForSheetChange } from './sheet/model';
import { RIBBON_LAYOUT, pluginCommandId, withGearIds, withPluginSlots, slotGroup, SKETCH_TAB, activeRibbonTab, docKindOf, tabForKindChange, idleDuringEdit, isFileCommand, sketchChrome, type DocKind } from './toolbarModel';
import { CoordBox } from './CoordBox';
import { installOpenHook } from './openHook';
import { SketchFields, KeyboardPrimer, nextSeed, seedsField, armKeyboardPrime, primeSketchKeyboard, tabIntoFields, seedFirstFieldNow } from './SketchFields';
import { TextPanel } from './TextPanel';
import { PatternPanel } from './PatternPanel';
import { EquationPanel } from './EquationPanel';
import { makeFontsApi } from './textFonts';
import { webFontSource } from './fonts';
import { markOffsetsOf, setMarkOffset, resetMarkOffset, withMarkOffsets, takesOffset } from '@kit/sketch';
import { parseHandlePoint, isPathCurve, isText, patchText, textFields, textNotes, textOutlineOf, type TextPatch } from '@kit/sketch';
import { equationFields, equationSpec, isEquation, patchEquation, type EquationFields, type EquationResult } from '@kit/sketch';
import { SketchReadout, ModelReadout, CursorLabel, readout, clearReadout } from './sketchReadout';
import { uppForPercent } from './sketchStatus';
import { DEFAULT_SKETCH_PREFS, constrainsFromGuides, escapeCancelsSketch, lookChipNeeded, reopenNeedsFit, reopenNeedsOrient, loadSketchPrefs, saveSketchPrefs, toToolSettings, type SketchPrefs } from './sketchPrefs';
import { SketchAnnotations, type AnnotationItem } from './SketchAnnotations';
import { separateMarks, visibleChips } from './annotChips';
import { placeTip } from './tipPlace';
import { useSketchSessionGone, useEditorGone } from './sessionGone';
import { projectShape, labelBox } from './dimGraphics';
import { SketchBar, SketchNotes, type SketchControls } from './SketchBar';
import { SketchConstraintList } from './SketchConstraintList';
import { SketchReportSheet, SketchReportWindow } from './SketchReport';
import { sketchReport } from './reportData';
import { SettingsDialog } from './SettingsDialog';
import { applyTheme, asTheme, type Theme } from './theme';
import { loadIconSet, chooseIconSet } from './iconSetPref';
import { t } from './i18n';
import { importLine, type SldprtStage, progress, progressFraction, progressText, startProgress } from './regenProfile';
import { withKernelProgress } from './kernelProgress';
import { featureRows, refRows, treeKnurlRows } from './treeModel';
import { useSubdNotes } from './useSubdNotes';
import { watchForUpdate, runningBundle, fetchVersion, shouldWatch, reloadGuarded, decideUpdate, rememberUpdated, takeUpdated, updateServiceWorker, type UpdateWatch } from './updateCheck';
import { loadAutoUpdate, saveAutoUpdate } from './updatePrefs';
import { UpdateNotice } from './UpdateNotice';
import { runsInstalled, registerServiceWorker, watchInstall, type InstallEvent } from './installPrompt';
import { installDismissGuard } from './dismissGuard';
import { useSignals } from './useSignals';
import { useHandles } from './useHandles';
import { useSubdEdit } from './useSubdEdit';
import { problemDetails, withDetail } from './refusalDetail';
import { planeDefaultName } from './featureLabels';
import { offsetDistance, offsetPlaneFeature } from './sketchOffset';
import { reconcileSkip } from './patternRules';
import { opensInEditSubd } from './subd/edit';
import type { DepthArrowCtx } from './handles/depthArrow';
import { profileCentre } from './handles/sizeBox';
import { registerShapeSelect, selectShapeFeature } from './shapeSelect';
import { CatalogPanel, CatalogGhost } from './catalog/CatalogPanel';
import type { LibraryActions } from './library/LibraryBrowser';
import { useCatalog } from './catalog/useCatalog';
import { libraryRegistry } from './library';
import { makeThumbRenderer } from './library/renderThumb';
import { liveSources } from './library/insert';
import { insertPart, openText, downloadName } from './library/actions';
import { catalogActive, catalogPlane, setShapeSelector } from './catalog/state';
import { useTriBall } from './triball/useTriBall';
import { PieHost } from './PieRing';
import { loadPiePrefs, savePiePrefs, type PiePrefs } from './piePrefs';
import { openPie, setPiesEnabled } from './pieState';
import { docUpAxis, loadNavPrefs, saveNavPrefs, upAxisToShow, type NavPrefs } from './navPrefs';
import { loadMassPrefs, saveMassPrefs, setMassPrefs, type MassPrefs } from './massPrefs';
import { cacheSize, clearOnlineCache, library as onlineLibrary, online, setOnlineEnabled, startOnlineTextures } from './onlineRuntime';
import { loadTriPrefs, saveTriPrefs, type TriPrefs } from './triball/triballPrefs';
import { createMotionStore } from './motion/store';
import { trailColour, trailPick } from './motion/trailPick';
import { motionDocKey } from './motion/docKey';
import { MotionTimeline } from './motion/MotionTimeline';
import { AssemblyPanel, type AsmHost, type Section as AsmSection } from './assembly/AssemblyPanel';
import { createAssemblyState } from './assembly/state';
import { DrawingWorkspace } from './drawing/DrawingWorkspace';
import { drawingHistory } from './drawing/history';
import { layoutHandles, layoutStyle, resetLayout } from './useLayout';
import { resetPageZoom, watchPageZoom } from './pageZoom';
import { asLayoutPref, effectiveWorkspace, LAYOUT_KEY, migrateEditorCard, layout, layoutPref, narrowTablet, phoneViewport, watchViewport } from './layoutMode';
import { makeDrawingHost } from './drawing/host';
import { displayBody, poseKeyOfName } from './assembly/display';
import { componentOfName, insertIds, isExploded } from './assembly/model';
import { faceOwner, viewOwner, componentNames } from './treeActions';
import './tokens.css';
import './app.css';
import './toolbar.css';

import { sketchTools, sketchShapes, shapeAtPoint, sketchOpenChains, nextExtrudeTarget, defaultCutRegions, defaultShapeIds, toggleRegion, withExactEdges } from '@kit/sketch';
import { defaultThickness } from './thinRules';

/** Calls `children` with the hovered name and redraws only itself when that changes, so a pointer move does not redraw App. */
/** The "Start here" card, re-rendered on its own when the free middle of the canvas moves (safeArea changes with every frame of a window drag; the app does not re-render for it). */
import {
  agentLink, analysisStore, app, applyMeshes, askMotionKernel, asmState, ATTACH_MODEL_TAGS, autosaver, base, bodyRowsFor, bodyViewNow, busyNote, chatSession, continuityStore, controller, faceHistoryStore, netStore, files, fontsApi, hlNames, hubStore, importing, kernelBuild, kernelRouter, lookStore, meshesShown, motionState, newTabRec, OBJECT_SNAPS_OFF, pickBlocked, platform, pluginJointValues, pluginManager, read, refreshExactCurvature, refreshMeshes, rejections, savedIconSet, savedTheme, shaderStore, shownBody, siteLinks, SKETCH_LIVE_IDS, sketch3dHost, snapshots, startupAutosave, store, tabId, TabRec, tabSet, textEditRef, timed, viewCache, write,
} from './appContext';
import { useWizards } from './useWizards';
import { useSketchSession, type WizardsLate } from './useSketchSession';
import { useFileActions, type FileLate } from './useFileActions';
import { useFeatureEditor, type FeatureLate } from './useFeatureEditor';
import { useSavedViews, savedViewsNow, type ViewsLate } from './useSavedViews';
function SafeStartCard(p: Omit<Parameters<typeof StartCard>[0], 'centerX'>) {
  useSignals(() => { safeArea.value; });
  return <StartCard {...p} centerX={safeArea.value.centerX} />;
}

function HoverScope({ children }: { children: (hover: string | null) => ComponentChildren }) {
  useSignals(() => { store.hover.value; });
  return <>{children(store.hover.value)}</>;
}
function App() {
  const host = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState('Home');
  const [theme, setTheme] = useState<Theme>(savedTheme);
  const [iconSet, setIconSetState] = useState<IconSet>(savedIconSet);
  const [guard, setGuard] = useState<(() => void) | null>(null);
  const [guardSave, setGuardSave] = useState<(() => Promise<void>) | null>(null);   // what Save does in the unsaved-changes dialog when it is not the file save (a component tab: write back)
  const [update, setUpdate] = useState<{ version?: string } | null>(null);   // a newer build was published while this tab was open
  const updateWatch = useRef<UpdateWatch | null>(null);
  const anyDirtyRef = useRef<() => boolean>(() => false);
  const [alertsOpen, setAlertsOpen] = useState(false);   // the notification history (the status-bar chip and the More menu open it)
  useEffect(() => { if (alertsOpen) store.alerts.markRead(); }, [alertsOpen, store.alerts.history.value]);   // what is on screen in the history counts as read
  const [installEv, setInstallEv] = useState<InstallEvent | null>(null);   // the browser can install the site as an app: the top bar then shows an Install button (see installPrompt.ts)
  const cleanSig = useRef<string | null>(null);
  const sigCache = useRef(new WeakMap<object, string>());
  /** The picture written into a file on Save: kept outside the document, so it never counts as a change or a history step. */
  const saveThumbs = useMemo(() => createSaveThumbs({ render: makeThumbRenderer(controller), hasSolid: () => controller.hasSolid(), idle: whenIdle }), []);
  const [refSel, setRefSel] = useState<string | null>(null);
  const [refHover, setRefHover] = useState<string | null>(null);
  const [ortho, setOrthoState] = useState<boolean>(() => { try { return localStorage.getItem('cad.ortho') === '1'; } catch { return false; } });
  const [codeMode, setCodeMode] = useState<CodeMode>('tab');   // the code editor in the left tab, beside the model (split) or over it (full)
  const [leftTab, setLeftTabState] = useState<'Outliner' | 'Features' | 'Editor' | 'Catalog' | 'Variables' | 'Script' | 'Bodies' | 'Chat' | 'Render'>('Features');
  const [asmSection, setAsmSection] = useState<AsmSection>('parts');
  const [drawerTab, setDrawerTab] = useState('history');
  /** Phone: which sheet is open (tree, properties or editor, diagnostics and the rest of the drawer) and how high it stands. */
  const [sheet, setSheet] = useState<'tree' | 'props' | 'diag' | 'motion' | null>(null);
  // one sheet at a time on a narrow screen (SPEC 3.5): the Display panel is a bottom sheet under 600 px, so it and the left column's sheet close each other
  useEffect(() => { if (sheet && displayPanel.peek()) displayPanel.value = false; }, [sheet]);
  useEffect(() => displayPanel.subscribe((open) => { if (open && typeof matchMedia === 'function' && matchMedia('(max-width: 599.98px)').matches) setSheet(null); }), []);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('half');
  const [navH, setNavH] = useState(56);
  /** Phone: the tool strip (the ribbon's tools in one row above the bottom bar) is open, and the document list of the top bar. */
  const [tray, setTray] = useState(false);
  const [phoneCat, setPhoneCat] = useState<string | null>(null);   // the open category grid of a phone's bottom bar
  const [docList, setDocList] = useState(false);
  const skpOrient = useRef<SkpOrient>(SKP_DEFAULT_ORIENT);   // the last SketchUp orientation chosen this session
  const skpShown = useRef<{ bytes: Uint8Array; file: string; hidden: boolean; /** set when it went into the part as a reference mesh */ meshId?: string } | null>(null);   // the SketchUp file on screen, for Flip orientation
  /** The STEP file imported last (its text and the imported body's mesh), kept so Recognise features can look at it. */
  const lastStep = useRef<{ text: string; name: string; positions: ArrayLike<number>; box: { min: number[]; max: number[] } } | null>(null);
  const [recogOpen, setRecogOpen] = useState(false);
  const [kindDlg, setKindDlg] = useState<{ kind: ImportKind; name: string; text?: string; bytes?: Uint8Array; hidden: boolean } | null>(null);   // STEP / SketchUp: a saved thing or view only?
  const measureRef = useRef(false);   // the Measure tool is on: picks add up instead of replacing
  const [histFilter, setHistFilter] = useState<HistoryFilter>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [autoPick, setAutoPickState] = useState(() => { try { return localStorage.getItem('cad.autopick') !== '0'; } catch { return true; } });   // hover and click take the corner, edge or face nearest the pointer
  const autoPickRef = useRef(autoPick);
  autoPickRef.current = autoPick;
  const startSketchRef = useRef<(plane: PlaneId) => void>(() => {});   // the viewport callbacks are created once
  const subdActiveRef = useRef(false);   // Edit SubD is on: a click on the body does not select it or leave the mode
  const editingIdRef = useRef<string | null>(null);   // read by the viewport callbacks, which are created once
  // a feature (a new Plane after OK, a clicked plane) and a Front / Top / Right row are never both selected: the Plane tool reads ONE base from the tree
  useEffect(() => { if (selectedId) setRefSel(null); }, [selectedId]);
  const [editingId, setEditingId] = useState<string | null>(null);
  editingIdRef.current = editingId;
  // the plugin manager lives at module level (below), because the agent link needs its registry too
  const pluginRegistry = pluginManager.registry;
  const [hubOpen, setHubOpen] = useState(false);
  const [, setPluginTick] = useState(0);   // the manager registered or removed generators
  useEffect(() => { void pluginManager.load().then(() => setPluginTick((n) => n + 1)); }, [pluginManager]);   // installed plugins are there from the start, so their menu entries are too
  // Convert mesh to solid: a preview on a kernel tag of its own, drawn beside the part (meshes/useMeshSolid.ts); closing it leaves the part as it was
  const meshSolid = useMeshSolid({
    doc: () => controller.document(),
    kernel: () => controller.meshSolidKernel(),
    pickFile: async () => { const f = await platform.openFile({ accept: ['.stl', '.obj', '.glb', '.3mf'] }); return f ? { name: f.name, bytes: f.bytes ?? new TextEncoder().encode(f.text) } : null; },
    notify: (text, level) => store.notify(text, level),
    refresh: () => refreshMeshes(),
    setHandles: (specs) => app.viewport?.setHandles(specs, null),
    worldPerPixel: (p) => app.viewport?.worldPerPixel(p) ?? 1,
    centreOn: (p) => { const c = app.viewport?.cameraState(); if (!c) return; const d = [p[0] - c.target[0], p[1] - c.target[1], p[2] - c.target[2]]; app.viewport?.setCameraState({ ...c, pos: [c.pos[0] + d[0], c.pos[1] + d[1], c.pos[2] + d[2]], target: [p[0], p[1], p[2]] }); },
    showEditor: () => {
      if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
      closeMeshPanel(); revealLeft();
      setEditingId(null); setEditingMaterial(false); setDraft({}); setPreviewHint(null); setPropWiz(null); setImpWiz(null); setKnurlWiz(null); setScrewWiz(null); setWasherWiz(null); setBearingWiz(null); setBikeWiz(null); setFrameWiz(null); setSk3dWiz(null);
      setLeftTab('Editor');
    },
    unit: () => readout.unit.value,
    apply: (patch, reason) => controller.applyDocPatch(patch, reason),
    hideMesh: (id) => saveMeshes(meshesOf(controller.document()).map((m) => (m.id === id ? { ...m, visible: false } : m))),
  });
  const [pickingPath, setPickingPath] = useState<string | null>(null);
  const [holeCorner, setHoleCorner] = useState<{ plate: PlateInfo; rec: CornerRecord } | null>(null);   // the Corner holes control of the open Hole-on-face sketch
  const holeSketchRef = useRef(false);   // the sketch being drawn is for a hole: Point tool, and a hole is added on confirm
  const [picked, setPicked] = useState<{ path: string; value: unknown; once?: boolean } | null>(null);
  useEffect(() => { if (picked?.once) setPicked(null); }, [picked]);   // a one-click fix lands in the draft once; later typing in that field is not overridden
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const draftRef = useRef(draft);
  draftRef.current = draft;
  /** Set while an edge or face list field of the open editor is active: the viewport's picks go to it (see listPick.ts). */
  const listPickRef = useRef<((names: string[], addOnly: boolean) => void) | null>(null);
  const pluginPickRef = useRef<((names: string[], addOnly: boolean) => void) | null>(null);
  const cornerPickRef = useRef(false);   // a sheet corner's corners field is picking: a click or tap on a vertex adds it or takes it out, no modifier key
  const listSelRef = useRef<{ path: string | null; sel: string[] }>({ path: null, sel: [] });
  const cornerSelRef = useRef<string[]>([]);   // the vertices selected while a sheet corner's corners field is picking
  const pickQueueRef = useRef<Promise<void>>(Promise.resolve());   // list picks apply in order, each after the body it is read on is ready
  const [, setBeforeVer] = useState(0);   // bumped when beforeRef is filled, so the edge list regroups its runs
  const beforeRef = useRef<{ id: string; edges: ViewEdge[] } | null>(null);   // the edges of the body the edited feature is applied to (edgesBeforeCached)
  const [previewHint, setPreviewHintRaw] = useState<string | null>(null);
  // the live preview's failure: its cause/consequence sort, and whether it is breakage the committed model did not have
  const [previewDiag, setPreviewDiag] = useState<{ d: Diagnosis; fresh: DiagRoot[] } | null>(null);
  /** Guidance that is not an error (nothing picked yet, a value limited to what the model allows): the hint stays a plain note, never the alert icon. */
  const neutralHint = (h: string): boolean => h === t('ui.editor.pickEdgesNote') || h.startsWith(t('tip.limited', { h: '\u0000' }).split('\u0000')[0]);
  useEffect(() => { controller.refusalToastQuiet = !!editingId; return () => { controller.refusalToastQuiet = false; }; }, [editingId]);
  const [problemPoke, setProblemPoke] = useState(0);   // a refused confirm opens the editor's problem popover
  const [previewIsChecking, setPreviewIsChecking] = useState(previewChecking.peek());
  useEffect(() => previewChecking.subscribe(setPreviewIsChecking), []);
  const setPreviewHint = (h: string | null) => { setPreviewHintRaw(h); if (h === null) setPreviewDiag(null); };
  const onPreviewResult = (r: { ok: boolean; hint?: string; diagnosis?: Diagnosis | null; stale?: boolean }) => {
    if (r.stale) return;   // a newer preview is on its way: an older answer must not replace what is shown
    setPreviewHint(r.ok ? null : (r.hint ?? null));
    if (!r.ok && r.diagnosis?.roots.length) setPreviewDiag({ d: r.diagnosis, fresh: newBreakage(r.diagnosis, controller.diagnosis()) });
  };
  const [sketching, setSketching] = useState<{ id: string; name: string; plane?: string } | null>(null);
  const [offsetFace, setOffsetFace] = useState<string | null>(null);   // 'At an offset...' on the Sketch on this face chip: the face the offset sketch plane is made from
  const [offsetVal, setOffsetVal] = useState('-5');
  const [lookChip, setLookChip] = useState(false);   // the 'Look normal (N)' chip of the sketch bar: shown when a sketch is entered with the view angled to its plane
  const [sketchHint, setSketchHint] = useState<string | null>(null);
  // Per-sketch mode: new geometry from the draw tools is made as construction (dashed, never extruded). UI state, not saved.
  const [constructionMode, setConstructionMode] = useState(false);
  const constructionModeRef = useRef(false);
  // For the project tool: what was selected in the 3D view before the sketch opened, and the pointer's pick radius in sketch units.
  const projectSelRef = useRef<string[]>([]);
  const toolTolRef = useRef(0);
  constructionModeRef.current = constructionMode;
  // The viewport is constructed once, so its sketch callbacks read these refs
  // instead of closing over state from the render they were created in.
  const sketchMoveRef = useRef<((pointId: string, u: number, v: number) => void) | null>(null);
  const sketchDragEndRef = useRef<(() => void) | null>(null);
  const sketchConfirmRef = useRef<(() => void) | null>(null);
  const sketchingRef = useRef(false);
  const lastPressOnCanvas = useRef(false);   // the last pointer press was on the 3D canvas (which takes no focus)
  const scriptTabRef = useRef(false);   // the Script tab is showing (read by the key handler)
  const ctxMenuRef = useRef<((n: string | null, x: number, y: number, m: import('@kit/viewport').PickMode) => void) | null>(null);
  const sketchCancelRef = useRef<((fromKey?: boolean) => void) | null>(null);
  // Sketch tools: the active tool, its state and its last output live in refs because the viewport and the
  // key handler are created once; the React state below only drives what is drawn.
  const [sketchToolId, setSketchToolId] = useState<string | null>(null);
  const [toolOut, setToolOut] = useState<{ fields: FieldSpec[]; panel?: PanelSpec; x: number; y: number; pending?: string[]; snapLabel?: string; snapModel?: boolean } | null>(null);
  const dwellRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; fired: boolean }>({ timer: null, fired: false });
  const sketchToolRef = useRef<string | null>(null);
  /** Characters typed while no typed-entry field had focus yet (see the digit branch of the sketch keys), and the seed the fields component puts in the first field. */
  const seedBufRef = useRef('');
  /** When the last seeded key came (ms): a buffer older than SEED_STALE_MS is an earlier entry and is dropped, not extended. */
  const seedAtRef = useRef(0);
  /** The coordinate box (a first point typed as x,y) and the typed point waiting for the tool to make its point (then it gets its dimensions). */
  const [coordBox, setCoordBox] = useState<{ initial: string } | null>(null);
  // the picture to trace on the open sketch (underlay.ts, UnderlayPanel.tsx) and its calibration (two clicks, then the real distance)
  const [underlayOpen, setUnderlayOpen] = useState(false);
  const [calib, setCalibState] = useState<Calibration | null>(null);
  const calibRef = useRef<Calibration | null>(null);
  const pendingTypedRef = useRef<TypedPoint | null>(null);
  /** typed variables / expressions of committed tool fields, by value (x1e6): put on the dimension the tool creates */
  const typedExprRef = useRef(new Map<string, string>());
  /** The kind of pointer behind the last sketch pointer event (a finger or pen lift may need the keyboard raised from the handler itself). */
  const lastPointerTypeRef = useRef<'mouse' | 'pen' | 'touch'>('mouse');
  const [fieldSeed, setFieldSeed] = useState<{ n: number; text: string | null }>({ n: 0, text: '' });
  // Select mode: the picked entity and the size field shown beside it.
  const textPickRef = useRef<string | null>(null);
  const textPickKindRef = useRef<'centre' | 'path'>('centre');   // what the next sketch click gives the text being edited: its arc centre or the curve it follows
  /** The kernel's verdict on the equation curve being edited, for the fields it was asked about (`key`). */
  const eqResultRef = useRef<{ key: string; r: EquationResult | null }>({ key: '', r: null });
  const [entityOut, setEntityOut] = useState<{ fields: FieldSpec[]; x: number; y: number } | null>(null);
  const selEntityRef = useRef<{ kind: 'entity' | 'point'; id: string; x: number; y: number } | null>(null);
  // Hover and constraint highlights, a dimension being edited in place, and a tick that re-projects labels when the camera moves.
  const hoverRef = useRef<{ entity?: string; point?: string; constraint?: string }>({});
  const [sketchPrefs, setSketchPrefs] = useState<SketchPrefs>(loadSketchPrefs);
  const [triPrefs, setTriPrefs] = useState<TriPrefs>(loadTriPrefs);
  const [navPrefs, setNavPrefs] = useState<NavPrefs>(loadNavPrefs);
  const [piePrefs, setPiePrefs] = useState<PiePrefs>(loadPiePrefs);
  setPiesEnabled(piePrefs.enabled);   // the pie store is what the command and the host read
  const changePie = (patch: Partial<PiePrefs>) => { const next = { ...piePrefs, ...patch }; setPiePrefs(next); savePiePrefs(next); };
  setPlaneUp(navPrefs.upAxis);   // plane names follow the view: Z-up calls the horizontal plane Top
  const [massPrefs, setMassPrefsState] = useState<MassPrefs>(() => { const v = loadMassPrefs(); setMassPrefs(v); return v; });
  const changeMass = (patch: Partial<MassPrefs>) => { const next = { ...massPrefs, ...patch }; setMassPrefs(next); setMassPrefsState(next); saveMassPrefs(next); };
  const [exportPrefs, setExportPrefs] = useState<ExportPrefs>(loadExportPrefs);
  const changeExport = (patch: Partial<ExportPrefs>) => { const next = { ...exportPrefs, ...patch }; setExportPrefs(next); saveExportPrefs(next); };
  const [knurlAsk, setKnurlAsk] = useState<{ count: number; resolve(c: 'include' | 'plain' | 'cancel'): void } | null>(null);
  const [knurlFail, setKnurlFail] = useState<{ reason: 'timeout' | 'failed'; message: string; resolve(c: 'plain' | 'cancel'): void } | null>(null);
  /** The 3D ground grid's spacing in mm (0 = automatic: it follows the zoom); kept per browser. */
  const [groundSpacing, setGroundSpacing] = useState<number>(() => { try { const v = Number(localStorage.getItem('cad.groundgrid')); return v > 0 ? v : 0; } catch { return 0; } });
  const changeGroundSpacing = (mm: number) => { setGroundSpacing(mm); try { if (mm > 0) localStorage.setItem('cad.groundgrid', String(mm)); else localStorage.removeItem('cad.groundgrid'); } catch { /* private window */ } };
  useEffect(() => { app.viewport?.setGroundGridSpacing(groundSpacing); }, [app.viewport, groundSpacing]);
  const changeNav = (patch: Partial<NavPrefs>) => { const next = { ...navPrefs, ...patch }; setNavPrefs(next); saveNavPrefs(next); app.viewport?.setNavigation(next); };
  /** A document's own up axis (stamped when it is made, or set by its script) is shown for as long as it is open; an empty document shows the user's saved setting and an older one with content stands up the Y way. Camera only: nothing is saved. */
  /** A new document is stamped with the view's up axis, so it keeps it when it is saved and reopened (its Front and Right planes are the upright ones in a Z-up view). */
  const blankPart = (name: string): PartDoc => ({ ...emptyPart(name), upAxis: app.viewport?.getUpAxis() ?? navPrefs.upAxis } as unknown as PartDoc);
  /** What is written to a file: the document with the up axis the view has now, so a file saved after the view was turned (Y up to Z up, or back) opens the way it was saved. Camera only: the open document is left as it is. */
  const withViewUp = (d: PartDoc): PartDoc => { const up = app.viewport?.getUpAxis(); return up && docUpAxis(d) !== up ? ({ ...d, upAxis: up } as unknown as PartDoc) : d; };
  const showDocUpAxis = (d: unknown, tabUp: UpAxis | null = null): void => {
    const want = upAxisToShow(tabUp, d, loadNavPrefs().upAxis);
    if (want === navPrefs.upAxis) return;
    const next = { ...navPrefs, upAxis: want };
    setNavPrefs(next); app.viewport?.setNavigation(next);
  };
  const triRef = useRef<ReturnType<typeof useTriBall> | null>(null);
  const updatePrefs = (patch: Partial<SketchPrefs>) => { const next = { ...prefsRef.current, ...patch }; setSketchPrefs(next); saveSketchPrefs(next); };
  const prefsRef = useRef(sketchPrefs);
  prefsRef.current = sketchPrefs;
  const [hotConstraint, setHotConstraint] = useState<string | null>(null);
  /** The entity or point under the pointer in Select mode, kept a moment after it leaves so a constraint chip beside it can be reached. */
  const [hoverFocus, setHoverFocus] = useState<string | null>(null);
  const hoverFocusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The constraint chip last clicked on the canvas: Delete removes it. */
  const [selConstraint, setSelConstraint] = useState<string | null>(null);
  /** Show freedom: what can still move (amber in the sketch, listed in the badge's popover) and the constraints that would pin it. */
  const [showFree, setShowFree] = useState(false);
  const [freeState, setFreeState] = useState<{ items: FreeItem[]; suggestions: Suggestion[] } | null>(null);
  const freeSeq = useRef(0);
  /** The constraints attached to the point or entity under the pointer, in a small list that stays put so an item can be clicked. */
  const [conTip, setConTip] = useState<{ target: string; x: number; y: number } | null>(null);
  /** The constraint tooltip keeps clear of the dimension labels: after it is drawn at the pointer, it is moved to the nearest spot no label covers. */
  const placeConTip = (el: HTMLDivElement | null) => {
    const host = el?.offsetParent as HTMLElement | null;
    if (!el || !host || !conTip) return;
    const hb = host.getBoundingClientRect();
    const avoid = [...host.querySelectorAll('.annot')].map((n) => { const r = n.getBoundingClientRect(); return { x: r.left - hb.left, y: r.top - hb.top, w: r.width, h: r.height }; });
    const p = placeTip({ x: conTip.x - 14, y: conTip.y - 16 }, { w: el.offsetWidth, h: el.offsetHeight }, avoid, { w: host.clientWidth, h: host.clientHeight });
    el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  };
  const conTipOver = useRef(false);
  const [reportOpen, setReportOpen] = useState(false);
  /** Starting a sketch with nothing chosen: the three origin planes are drawn in the 3D view to pick from (a click on one, on a flat face or on a datum plane starts the sketch). */
  const [planePick, setPlanePick] = useState(false);
  const planePickRef = useRef(false);
  const redefinePlaneRef = useRef<string | null>(null);   // the sketch whose plane the next plane or face pick replaces (Redefine Sketch Plane)
  planePickRef.current = planePick;
  const startOnFeatureRef = useRef<(id: string) => void>(() => {});
  const [reportSnap, setReportSnap] = useState<SheetSnap>('half');
  // a small tip beside the pointer in Select mode: the value of what is under it, and that it can be edited
  const [hoverTip, setHoverTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [dimMenu, setDimMenu] = useState<{ id: string; type: string; driven: boolean; placed: boolean; x: number; y: number } | null>(null);
  /** A dimension label being dragged: where it would be placed (level and side) until the pointer is let go. */
  const dimDragRef = useRef<{ id: string; place: { level: number; side: 1 | -1 } } | null>(null);
  /** A glyph chip (or a dimension with no drawn shape) being dragged: its offset from the automatic place, in sketch units. */
  const markDragRef = useRef<{ id: string; off: { du: number; dv: number } } | null>(null);
  const [dimEdit, setDimEdit] = useState<{ id: string; x: number; y: number; value: number; expr?: string } | null>(null);
  const dimTabRef = useRef<1 | -1 | 0>(0);   // Tab / Shift+Tab pressed in the dimension box: the next box opens once the value is applied
  const [, viewTick] = useState(0);
  useEffect(() => subscribeKeymap(() => viewTick((n) => n + 1)), []);   // a key was rebound: rebuild the command tables
  // Select mode, several entities: Ctrl or Shift click toggles, a rubber band replaces (or adds with Shift/Ctrl). The transform tools act on these.
  const multiSelRef = useRef<string[]>([]);
  const toolEntitiesRef = useRef<string[]>([]);
  const [boxRect, setBoxRect] = useState<{ x0: number; y0: number; x1: number; y1: number; crossing: boolean } | null>(null);
  const [defining, setDefining] = useState(false);
  const sketchBoxRef = useRef<((ev: import('@kit/viewport').SketchBoxEvent) => void) | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [printPlateDlg, setPrintPlateDlg] = useState<{ bodies: PlateBodyInput[]; partName: string } | null>(null);
  const [renderDlg, setRenderDlg] = useState<RenderInput | null>(null);
  const [exportVisible, setExportVisibleState] = useState<boolean>(() => { try { return localStorage.getItem('cad.export.visible') === '1'; } catch { return false; } });
  const setExportVisible = (v: boolean) => { setExportVisibleState(v); try { localStorage.setItem('cad.export.visible', v ? '1' : '0'); } catch { /* private window */ } };
  const [exportQuality, setExportQualityState] = useState<MeshQuality>(() => { try { const q = localStorage.getItem('cad.export.quality'); return MESH_QUALITIES.includes(q as MeshQuality) ? (q as MeshQuality) : 'normal'; } catch { return 'normal'; } });
  const setExportQuality = (q: MeshQuality) => { setExportQualityState(q); try { localStorage.setItem('cad.export.quality', q); } catch { /* private window */ } };
  // reference meshes in the mesh exports: not kept between sessions (default Not included, as before the choice existed); a ref so the command's enabled test reads it
  const [exportRefMeshes, setExportRefMeshesState] = useState<RefMeshExport>('none');
  const exportRefMeshesRef = useRef<RefMeshExport>('none');
  const setExportRefMeshes = (v: RefMeshExport) => { exportRefMeshesRef.current = v; setExportRefMeshesState(v); };
  const [exportChord, setExportChord] = useState('');   // mm, empty: the quality preset's own chord (not kept between sessions: an absolute tolerance belongs to one part)
  const bodyDoubleRef = useRef<((face: string) => void) | null>(null);
  const treeKeyRef = useRef<(e: KeyboardEvent, onCanvas: boolean) => boolean>(() => false);
  const sketchHoverRef = useRef<((ev: import('@kit/viewport').SketchPointerEvent) => void) | null>(null);
  const sketchDoubleRef = useRef<((ev: import('@kit/viewport').SketchPointerEvent) => void) | null>(null);
  const sketchSelectRef = useRef<((ev: import('@kit/viewport').SketchPointerEvent) => void) | null>(null);
  const toolStateRef = useRef<unknown>(null);
  const lastOutRef = useRef<ToolOutput<unknown> | null>(null);
  const lastPosRef = useRef({ x: 0, y: 0 });
  const sketchPointerRef = useRef<((ev: import('@kit/viewport').SketchPointerEvent) => void) | null>(null);
  const sketchKeyRef = useRef<((e: KeyboardEvent) => boolean) | null>(null);
  const sketchUndoRef = useRef<(() => void) | null>(null);
  const sketchRedoRef = useRef<(() => void) | null>(null);
  /** A finger is drawing with a sketch tool: the tool's state when it went down (a cancelled gesture goes back to it) and whether it became a drag. */
  const touchRef = useRef<{ state: unknown; out: ToolOutput<unknown> | null; dragged: boolean } | null>(null);
  /** A circle was just dragged out by a finger: the entities there were before it, so the new one can be picked and its radius typed. */
  const touchPlaceRef = useRef<Set<string> | null>(null);
  const [samples, setSamples] = useState<SampleEntry[] | null>(null);
  const [restore, setRestore] = useState<Autosave | null>(startupAutosave);
  const [recoverOpen, setRecoverOpen] = useState(false);
  /** The notes of a Python CAD import on screen (opened from the Details link of its notice). */
  const [pyNotes, setPyNotes] = useState<PyImportNotes | null>(null);
  /** The import report on screen (what became of each part of the imported file), with its Repair action. */
  const [importReport, setImportReport] = useState<{ name: string; parts: ImportPart[]; viewOnly: boolean; repair: () => void } | null>(null);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [palette, setPalette] = useState(false);
  const [shortcutSheet, setShortcutSheet] = useState(false);
  const [settings, setSettings] = useState(false);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [, redraw] = useState(0);
  useSignals(() => { progress.value; importing.value; kernelRouter.status.value; kernelRouter.prefs.value; store.busy.value; busyNote.value; store.cached.value; pyPreview.value; store.notices.value; store.alerts.history.value; store.alerts.unread.value; store.featureStatus.value; store.featureWarnings.value; store.mode.value; store.filters.value; store.display.value; store.workspace.value; store.facts.value; store.selection.value; lookStore.look.value; lookStore.hidden.value; analysisStore.opts.value; analysisStore.legend.value; continuityStore.on.value; continuityStore.view.value; continuityStore.whole.value; continuityStore.required.value; netStore.on.value; netStore.view.value; faceHistoryStore.on.value; faceHistoryStore.open.value; shaderStore.body.value; shaderStore.sky.value; asmState.hidden.value; asmState.explode.value; motionState.playing.value; motionState.drivers.value; motionState.motion.value; motionState.studyId.value; pluginJointValues.value; rejections.value; editSummaries.value; viewportContentRev.value; photoPreviewOn.value; startDismissed.value; localeSignal.value; layout.value; layoutPref.value; phoneViewport.value; narrowTablet.value; });   // not viewportInfo or safeArea: they change every frame of a window drag (see phoneViewport, SafeStartCard)
  const stored = store.workspace.value;   // what Settings edits and what is saved; the layout draws a variant of it
  const phone = layout.value === 'phone';
  // on a phone the Motion timeline lives in the bottom sheet (it would sit under the tool tray as an overlay): the Motion tab opens it, another tab closes it
  useEffect(() => { if (phone && tab === 'Motion' && controller.document()) { setTray(false); setSheet('motion'); } else if (sheet === 'motion') setSheet(null); }, [phone, tab]);
  const phoneOrTablet = layout.value !== 'desktop';
  const ws = effectiveWorkspace(stored, layout.value, narrowTablet.value, !!sketching);
  const safeFolded = useRef(false), safeRefresh = useRef<(() => void) | null>(null);

  useEffect(() => {
    const vp = new Viewport(host.current!, {
      onPick: (names, additive, mode) => {
        if (pickBlocked()) return;
        if (subdActiveRef.current) return;   // Edit SubD: a click that misses the cage leaves the solid and the feature alone
        // auto pick: the selection takes the kind of what was clicked, and does not mix kinds
        if (autoPickRef.current && mode !== store.mode.value) { store.mode.value = mode; app.viewport?.setPickMode(mode); additive = false; }
        // an active edge or face list field: a click or tap adds to it or takes out, with or without a modifier key; empty space changes nothing
        if (listPickRef.current) { listPickRef.current(names, false); return; }
        // an active plugin x-solidcraft-selection field: a click toggles the picked body/face/edge directly into the field
        if (pluginPickRef.current) { pluginPickRef.current(names, false); return; }
        if (cornerPickRef.current) {
          const sel = store.selection.value, hit = names.filter((n) => n.startsWith('v:'));
          if (hit.length) store.select([...sel.filter((n) => !hit.includes(n)), ...hit.filter((n) => !sel.includes(n))]);
          return;
        }
        store.select(names, additive || measureRef.current);
        // a click on empty space also lets go of the selected feature: the properties panel and the handles close.
        // An open editor (editingId) keeps its feature, and a measuring click never deselects.
        if (!names.length && !additive && !measureRef.current && !editingIdRef.current) { setSelectedId(null); setRefSel(null); }
      },
      onHover: (n) => { if (!store.cached.value && !pyPreview.value?.failed) store.hover.value = n; },
      onSketchMove: (pointId, u, v) => sketchMoveRef.current?.(pointId, u, v),
      onSketchDragEnd: () => sketchDragEndRef.current?.(),
      onSketchPointer: (ev) => sketchPointerRef.current?.(ev),
      onSketchSelect: (ev) => sketchSelectRef.current?.(ev),
      onSketchHover: (ev) => sketchHoverRef.current?.(ev),
      onSketchDouble: (ev) => sketchDoubleRef.current?.(ev),
      onSketchBox: (ev) => sketchBoxRef.current?.(ev),
      onSketchView: () => viewTick((n) => n + 1),
      onHoverPoint: (p) => { readout.model.value = p; },
      onSketchZoom: (v) => { readout.view.value = v; },
      onPlaneCursor: (c) => { readout.cursor.value = c; if (!c) { readout.snapAt.value = null; readout.snapName.value = null; } },
      onAnalysisLegend: (l) => { analysisStore.legend.value = l; },
      onContextMenu: (n, x, y, m) => ctxMenuRef.current?.(n, x, y, m),
      onBodyDouble: (face) => bodyDoubleRef.current?.(face),
      onEmptyDouble: () => app.viewport?.fit(),
      onBoxSelect: (names, additive, mode) => {
        if (pickBlocked()) return;
        if (autoPickRef.current && mode !== store.mode.value) { store.mode.value = mode; app.viewport?.setPickMode(mode); additive = false; }
        if (!store.filters.value[MODE_FILTER[store.mode.value]]) return;
        if (listPickRef.current) { listPickRef.current(names, true); return; }   // a box adds to an active list field, never takes out
        if (pluginPickRef.current) { pluginPickRef.current(names, true); return; }
        store.select(names, additive);
      },
      onPlaneFeaturePick: (id) => { if (listPickRef.current || pluginPickRef.current) return; if (planePickRef.current) { startOnFeatureRef.current(id); return; } if (!store.filters.value.planes) return; setRefSel(null); store.select([]); setSelectedId(id); },
      // hovering lights a plane up; a plain click on it starts the sketch (while something else is being edited or measured, it only selects)
      onRefPlaneHover: (id) => setRefHover(id),
      onRefPlanePick: (id) => {
        if (!store.filters.value.planes || listPickRef.current || pluginPickRef.current) return;   // an empty-space tap while edges are being picked must not clear them
        if (redefinePlaneRef.current !== null) { startSketchRef.current(id); return; }
        if (!editingIdRef.current && !measureRef.current) { setSelectedId(null); store.select([]); startSketchRef.current(id); return; }
        setRefSel(id); setSelectedId(null); store.select([]);
      },
    });
    app.viewport = vp;
    (window as unknown as { __ckTurntable?: unknown }).__ckTurntable = { start: (secondsPerRev = 12, clockwise = false, loop = false) => vp.turntable({ secondsPerRev, clockwise, loop }), stop: () => vp.stopTurntable(), running: () => vp.turntableRunning };   // the clip recorder (tools/clips/clipkit.mjs turntable) drives one full turn
    (window as unknown as { __ckBench?: unknown }).__ckBench = { camera: () => vp.cameraState(), rebuild: (n?: number) => vp.timeRebuild(n), analysis: (o: Record<string, unknown>) => vp.setAnalysis(o as never) };   // frame-cost measurement (tools/ux/view_tools_bench.mjs)
    vp.setAutoPick(autoPickRef.current);
    // asked for every face of the view on each rebuild (several times: colours, section, hidden bodies): the answers are kept per name
    // until the document's components change (viewOwner runs regexes: 0.2 s per rebuild on a 7500-face assembly without this)
    let ownerDoc: unknown = null, ownerInserts: ReadonlySet<string> = new Set(), ownerKey = '', owners = new Map<string, string | null>();
    vp.setOwnerFn((n) => {
      const d = controller.document();
      if (d !== ownerDoc) {
        ownerDoc = d; ownerInserts = d ? insertIds(d as never) : new Set();
        const key = [...ownerInserts].join(',');
        if (key !== ownerKey || owners.size > 200_000) { ownerKey = key; owners = new Map(); }
      }
      let o = owners.get(n);
      if (o === undefined) { o = viewOwner(n, ownerInserts); owners.set(n, o); }
      return o;
    });
    try { if (localStorage.getItem('cad.ortho') === '1') vp.setOrtho(true); } catch { /* private window */ }
    vp.setNavigation(loadNavPrefs());
    const ro = new ResizeObserver(() => vp.resize());
    ro.observe(host.current!);
    // floating panels cover part of the canvas: the view centre goes to the middle of the free part (see safeInsets.ts)
    const safe = watchSafeInsets(host.current!, { layout: () => layout.value, folded: () => safeFolded.current, apply: (i) => vp.setSafeInsets(i) });
    safeRefresh.current = safe.refresh;
    return () => { safe.stop(); safeRefresh.current = null; ro.disconnect(); vp.dispose(); app.viewport = null; };
  }, []);
  useEffect(() => { safeFolded.current = ws.leftCollapsed; safeRefresh.current?.(); });   // after every render: a panel or editor card opened, closed or folded
  // With edges picked and no editor open, the edges a Fillet or Chamfer would add through the tangent chain are lit as well, so they show before the command runs
  useEffect(() => {
    const sel = store.selection.value;
    const chain = store.mode.value === 'edge' && (!editingId || pickingPath === 'edges') && !sketching && sel.length && tangentChainOn() ? chainSelection(sel, controller.bodyEdges()).extras : [];
    const comp = !editingId && !sketching && selectedId && controller.document()?.features.some((x) => x.id === selectedId && x.type === 'insertPart') ? selectedId : null;
    app.compSel = comp;
    const base = chain.length ? [...sel, ...chain] : sel;
    app.viewport?.setHighlight(comp ? [...new Set([...base, ...hlNames()])] : base);
  }, [store.selection.value, store.mode.value, editingId, pickingPath, sketching, selectedId]);
  // The Plane being edited (or selected in the tree) is drawn as a sheet so its offset can be seen.
  useEffect(() => {
    const id = editingId ?? selectedId;
    const f = id ? controller.document()?.features.find((x) => x.id === id) : undefined;
    app.viewport?.setActivePlane(f?.type === 'plane' ? f.id : null);
  }, [app.viewport, editingId, selectedId]);
  // A sketch selected in the tree (and not being edited) is drawn thicker and blue in the view.
  useEffect(() => {
    const f = !editingId && !sketching && selectedId ? controller.document()?.features.find((x) => x.id === selectedId) : undefined;
    app.viewport?.setSelectedSketch(f?.type === 'sketch' ? f.id : null);
  }, [app.viewport, editingId, selectedId, sketching]);
  // A selection made while a reference field is in the picking state lands in that field's draft. A list field (edges, faces) takes the
  // viewport's picks itself (listPickRef); what other tools add to the selection meanwhile (select a loop, select all) is added to it.
  useEffect(() => {
    if (!pickingPath) return;
    const sel = store.selection.value;
    if (pickingPath === 'span') return;   // two points clicked in the view (flangeActions.pickSpan), not a selection
    if (pickingPath === 'corners') {   // a sheet corner: each vertex picked is added to the corners (and a deselected one taken out) until Done
      const prev = cornerSelRef.current;
      cornerSelRef.current = sel;
      const cur = fieldNow(editingIdRef.current, 'corners');
      const next = applyCornerPick(Array.isArray(cur) ? cur : [], prev, sel);
      if (next) { draftRef.current = { ...draftRef.current, corners: next }; setPicked({ path: 'corners', value: next }); }
      return;
    }
    if (LIST_PATHS.has(pickingPath)) {
      const prev = listSelRef.current;
      listSelRef.current = { path: pickingPath, sel };
      const added = prev.path === pickingPath ? sel.filter((n) => !prev.sel.includes(n)) : [];
      if (added.length) listPickRef.current?.(added, true);
      return;
    }
    const value = pickValue(pickingPath, sel, controller.bodyEdges(), tangentChainOn());
    if (value !== null) { setPicked({ path: pickingPath, value }); setPickingPath(null); }
  }, [store.selection.value, pickingPath]);
  // An edges field is read on the body its feature is applied to (the features before it), not the body on screen, which has the
  // feature applied: an edge the feature shortened or split names the edge it was, and the tangent chain runs on the edges as they were
  // (see listPick.ts). Built once when the editor opens; a pick made before it is ready waits for it.
  useEffect(() => { if (editingId && controller.document()?.features.some((f) => f.id === editingId && (f.type === 'fillet' || f.type === 'chamfer'))) void controller.edgesBeforeCached(editingId).then((edges) => { beforeRef.current = { id: editingId, edges }; setBeforeVer((v) => v + 1); }, () => {}); }, [editingId, controller.revision]);
  const fieldNow = (id: string | null, path: string): unknown => {
    if (draftRef.current[path] !== undefined) return draftRef.current[path];
    const f = id ? controller.document()?.features.find((x) => x.id === id) as unknown as Record<string, unknown> | undefined : undefined;
    return f?.[path];
  };
  // the active list field's current value (the draft, else the feature's) with one pick applied; the selection lights up what is in it
  cornerPickRef.current = pickingPath === 'corners';
  listPickRef.current = pickingPath && LIST_PATHS.has(pickingPath) && editingId ? (names, addOnly) => {
    const path = pickingPath, id = editingId, shown = controller.shownEdges();
    pickQueueRef.current = pickQueueRef.current.then(async () => {
      const r = await controller.pickIntoList(id, path, () => fieldNow(id, path), () => store.selection.value, names, tangentChainOn(), addOnly, shown).catch(() => null);
      if (!r || editingIdRef.current !== id) return;
      draftRef.current = { ...draftRef.current, [path]: r.value };
      listSelRef.current = { path, sel: r.selection };   // this selection change is the pick itself, not something to add again
      setPicked({ path, value: r.value });
      store.select(r.selection);
    });
  } : null;
  // an edge taken out of the field with its chip stops being lit
  useEffect(() => {   // a corner taken out of the sheet corner's field with its chip stops being lit
    if (pickingPath !== 'corners' || !Array.isArray(draft.corners)) return;
    const sel = store.selection.value, keep = cornerSelectionKeep(sel, draft.corners);
    if (keep.length !== sel.length) { cornerSelRef.current = keep; store.select(keep); }
  }, [draft, pickingPath]);
  useEffect(() => {
    if (!pickingPath || !LIST_PATHS.has(pickingPath) || draft[pickingPath] === undefined) return;
    const sel = store.selection.value;
    const before = beforeRef.current?.id === editingId ? beforeRef.current.edges : null;
    const keep = selectionInField(pickingPath, sel, draft[pickingPath], controller.shownEdges(), tangentChainOn(), before);
    if (keep.length !== sel.length) { listSelRef.current = { path: pickingPath, sel: keep }; store.select(keep); }
  }, [draft, pickingPath]);
  useEffect(() => {
    const d = store.display.value;
    for (const k of Object.keys(d)) app.viewport?.setLayerVisible(k, d[k as DisplayLayer]);
    write('cad.display', d);
  }, [store.display.value]);
  const lk = lookStore.look.value, hid = lookStore.hidden.value;
  const partName = controller.document()?.name || 'part';
  // the part's colour: the one picked in Display > Appearance, else the material's (when "Use material colour" is on)
  const [useMatColour, setUseMatColour] = useState<boolean>(() => loadUseColour());
  const [editingMaterial, setEditingMaterial] = useState(false);
  const matColor = findMaterial(controller.document()?.material)?.color ?? null;
  const appearance = effectiveAppearance(lk, partName, appearanceOfMaterial(controller.document()?.material), useMatColour);
  // an assembly shows each component in its own material's colour and finish (and the user's override of it)
  const compParts = ((controller.document()?.features ?? []) as Array<{ type: string; id: string; suppressed?: boolean; part?: { material?: string } }>)
    .filter((f) => f.type === 'insertPart' && f.part).map((f) => ({ id: f.id, material: f.part?.material ?? null }));
  const compKey = compParts.map((c) => c.id + ':' + c.material).join('|') + '|' + JSON.stringify(lk.appearances) + '|' + useMatColour;
  useEffect(() => {
    const vp = app.viewport;
    if (!vp) return;
    vp.setLook({ style: lk.style, ghostOpacity: lk.ghostOpacity, appearance });
    vp.setComponentLooks(compParts.length ? componentAppearances(lk, partName, compParts, appearanceOfMaterial, useMatColour) : null);
    vp.setLighting(lk.light, lk.intensity, lk.reflections);
    vp.setEnvironment(lk.environment?.id ?? null);
    vp.setEdges(lk.edgeWidth, lk.silhouette);
    vp.setStudioEdges(lk.studioEdges ?? 'none');
    vp.setStudioRender(lk.studio === true);
    vp.setBackground(lk.background);
    write(LOOK_KEY, lk);
  }, [lk, partName, appearance.color, appearance.material, compKey]);
  useEffect(() => { app.viewport?.setSky(shaderStore.sky.value); }, [shaderStore.sky.value, app.viewport]);
  useEffect(() => { app.viewport?.setHidden({ body: hid.body, ids: hid.ids }); }, [hid]);
  // hovering a tree row tints what that feature made (soft, apart from the hover and selection colours); the reverse: the row of the face under the pointer
  const [treeHover, setTreeHover] = useState<string | null>(null);
  const [refFeatureHover, setRefFeatureHover] = useState<string | null>(null);   // a card's reference that is a feature (a sketch, a path, a seed) is under the pointer
  const [folderHover, setFolderHover] = useState<string[] | null>(null);
  useEffect(() => { app.viewport?.setFeatureHover(folderHover ?? (treeHover ? [treeHover] : refFeatureHover ? [refFeatureHover] : []), !!folderHover); }, [treeHover, folderHover, refFeatureHover]);
  const viewOwnerOf = (n: string): string | null => { const d = controller.document(); return d ? viewOwner(n, insertIds(d as never)) : null; };
  const compAppearances = compParts.length ? componentAppearances(lk, partName, compParts, appearanceOfMaterial, useMatColour) : new Map<string, import('@kit/viewport').Appearance>();
  const selOwner = store.selection.value.length ? viewOwnerOf(store.selection.value[0]) : null;
  const selComp = selOwner && compAppearances.has(selOwner) ? { id: selOwner, name: ((controller.document()?.features ?? []) as Array<{ id: string; name?: string }>).find((f) => f.id === selOwner)?.name ?? selOwner } : null;
  /** The tree row that owns the face under the pointer; read inside <HoverScope> so a hover redraws only the tree. */
  /** What a card's reference (a chip, a field) stands for in the view now (see refHover.ts). */
  const refWorld = (): RefWorld => ({ canHighlight: (n) => app.viewport?.canHighlight(n) ?? false, featureIds: new Set((doc?.features ?? []).map((f) => String((f as { id?: unknown }).id))), // an edge reference names an edge of the body the feature is applied to: for a Fillet or Chamfer that edge is gone from the body on screen
    edges: beforeRef.current && beforeRef.current.id === editingId && beforeRef.current.edges.length ? beforeRef.current.edges : controller.shownEdges() });
  /** The pointer, the focus or a tap is on a reference of the open card: light it like a model hover; null puts it out. */
  const lightRef = (r: unknown | null): void => {
    const l = r === null ? null : refLight(r, refWorld());
    app.viewport?.setHover(l?.kind === 'name' ? l.name : null, true);
    setRefFeatureHover(l?.kind === 'feature' ? l.id : null);
  };
  const hoverRowOf = (faceHover: string | null) => (!treeHover && faceHover && !sketching ? viewOwnerOf(faceHover) : null);
  // "Hide a sketch once a feature uses it" (Settings, Sketching): the sketch a just-made feature builds from leaves the view; the eye in the tree brings it back
  const hideHintShown = useRef(false);
  const prevFeaturesRef = useRef<Array<Record<string, unknown>> | null>(null);
  const prevDocIdRef = useRef('');
  useEffect(() => {
    const now = (controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>;
    const sameDoc = prevDocIdRef.current === controller.documentId;   // another document has its own F1, F2: its features are never 'added' to this one
    prevDocIdRef.current = controller.documentId;
    const prev = sameDoc ? prevFeaturesRef.current : null;
    prevFeaturesRef.current = now;
    if (!sketchPrefs.hideSketchOnUse) return;
    const hide = sketchesToHide(prev, now);
    if (!hide.length) return;
    const h = lookStore.hidden.value;
    lookStore.hidden.value = { ...h, ids: [...new Set([...h.ids, ...hide])] };
    if (!hideHintShown.current) { hideHintShown.current = true; store.notify(t('app.sketch.hiddenHint'), 'info'); }   // once per session: say why the sketch left the view
  }, [controller.revision]);
  // Suggested mates (F07): two faces of two different parts picked in an assembly, with nothing else going on: a small menu by the pointer lists the mates that fit them
  const lastPointerAt = useRef({ x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2) });   // with no pointer event yet (a selection made by the list or the chat) the menu opens mid-screen, not in the corner
  useEffect(() => {
    const f = (e: PointerEvent): void => { lastPointerAt.current = { x: e.clientX, y: e.clientY }; };
    window.addEventListener('pointerup', f, true);
    return () => window.removeEventListener('pointerup', f, true);
  }, []);
  const [mateMenu, setMateMenu] = useState<{ x: number; y: number; a: string; b: string; c?: string; d?: string; kinds: string[]; blocked: Record<string, string> } | null>(null);
  useEffect(() => {
    const d = controller.document() as unknown as { features?: Array<{ type?: string }> } | null;
    const faces = faceNames(store.selection.value);
    // four flat faces: the first two (the walls of a slot, say) on one part, the last two (the faces to centre) on another: one suggestion, Center between
    if (d && store.selection.value.length === 4 && faces.length === 4 && !sketching && !editingId && !mateEditorOpen.value && store.mode.value === 'face') {
      const ins = insertIds(d as never);
      const model4 = controller.selModel();
      const [w1, w2, p1, p2] = faces;
      const flat = !!model4 && faces.every((f) => model4.faceKind(f).type === 'plane');
      if (ins.size && flat && componentOfName(w1, ins) === componentOfName(w2, ins) && componentOfName(p1, ins) === componentOfName(p2, ins) && componentOfName(w1, ins) !== componentOfName(p1, ins)) {
        const blocked4 = blockedMates(d.features ?? [], w1, p1, ['center'], (x, y) => componentOfName(x, ins) === componentOfName(y, ins));
        setMateMenu({ x: lastPointerAt.current.x + 8, y: lastPointerAt.current.y + 8, a: w1, b: w2, c: p1, d: p2, kinds: ['center'], blocked: blocked4 });
        return;
      }
      // two parts, two faces each, but picked in another order: say how to get the Center option (it needs the two walls first, then the part's two faces)
      if (ins.size && flat) {
        const owners = faces.map((f) => componentOfName(f, ins));
        if (new Set(owners).size === 2 && owners.filter((o) => o === owners[0]).length === 2) store.notify(t('app.mate.centerOrder'), 'info');
      }
    }
    if (!d || store.selection.value.length !== 2 || faces.length !== 2 || sketching || editingId || mateEditorOpen.value || store.mode.value !== 'face') { setMateMenu(null); return; }
    const inserts = insertIds(d as never);
    if (!inserts.size) { setMateMenu(null); return; }
    const [a, b] = faces;
    if (componentOfName(a, inserts) === componentOfName(b, inserts)) { setMateMenu(null); return; }
    const model = controller.selModel();
    if (!model) { setMateMenu(null); return; }
    const kinds = suggestMates(model.faceKind(a), model.faceKind(b));
    const blocked = blockedMates(d.features ?? [], a, b, kinds, (x, y) => componentOfName(x, inserts) === componentOfName(y, inserts));
    setMateMenu(kinds.length ? { x: lastPointerAt.current.x + 8, y: lastPointerAt.current.y + 8, a, b, kinds, blocked } : null);
  }, [store.selection.value, store.mode.value, sketching, editingId]);
  const runMateMenu = (kind: string) => {
    const m = mateMenu;
    setMateMenu(null);
    if (!m) return;
    if (m.blocked[kind]) return;
    const draft = { ...newDraft(kind), refs: { a: m.a, b: m.b, ...(m.c && m.d ? { c: m.c, d: m.d } : {}) } };
    const problem = draftProblem(draft);
    if (problem) { store.notify(t(problem), 'error'); return; }
    void timed(() => controller.commit([{ op: 'add', feature: mateFeature(draft) } as never], 'mate')).then((r) => { if (r.ok) store.select([]); redraw((n) => n + 1); });   // a refused mate keeps the two faces picked, so another kind can be tried
  };
  const toggleHideFeature = (id: string) => {
    const h = lookStore.hidden.value;
    lookStore.hidden.value = { ...h, ids: h.ids.includes(id) ? h.ids.filter((x) => x !== id) : [...h.ids, id] };
  };
  const an = analysisStore.opts.value;
  useEffect(() => { app.viewport?.setAnalysis(an); refreshExactCurvature(); }, [an]);
  // hidden components and the exploded view: only the drawn body changes; the exploded arrangement is kept with the file
  const asmHidden = asmState.hidden.value, asmExplode = asmState.explode.value;
  useEffect(() => {
    controller.setDocExtra('explode', isExploded(asmExplode) ? asmExplode : null);
    if (!app.viewport || !app.lastBody) return;
    app.viewport.setHoldView(true);
    try { app.viewport.setBody(shownBody(app.lastBody)); app.viewport.setHighlight(hlNames()); } finally { app.viewport.setHoldView(false); }
  }, [asmHidden, asmExplode]);
  // Motion trail: the path of a picked point while the study plays is a line over the model; the next vertex or face picked while Trail is on is the point
  useEffect(() => effect(() => {
    const path = motionState.trailPath.value, tg = motionState.trailTarget.value;
    app.viewport?.setTrail(path.length > 1 ? path : null, tg ? trailColour(tg.comp) : undefined);
  }), []);
  useEffect(() => effect(() => {
    if (!motionState.trailPicking.value) return;
    const name = store.selection.value.at(-1), d = controller.document(), mesh = controller.bodyFaces();
    if (!name || !d || !mesh) return;
    const pick = trailPick(name, mesh as never, insertIds(d as never));
    if (pick) { store.select([]); motionState.setTrail(pick.comp, pick.point); }
  }), []);
  // a motion pose changes only the drawn body, so it is followed by a signals effect made once: a playing study does not redraw App per frame.
  // The pose is drawn with matrices only (the body is built once, each frame writes the placements of the parts); when the poses stop for a moment the exact posed body
  // is built, so picking, highlights and sections see the parts where they are.
  useEffect(() => {
    let first = true, settle: ReturnType<typeof setTimeout> | null = null;
    let rest: { lb: ViewBody; d: unknown; key: string; body: ViewBody | null; keyOf: (n: string) => string | null } | null = null;
    const exact = () => {
      settle = null;
      if (!app.viewport || !app.lastBody) return;
      app.viewport.setHoldView(true);
      try { app.viewport.setBody(shownBody(app.lastBody)); app.viewport.setHighlight(hlNames()); } finally { app.viewport.setHoldView(false); }
    };
    const stop = effect(() => {
      const pose = motionState.pose.value;
      pluginJointValues.value;
      if (first) { first = false; return; }
      if (!app.viewport || !app.lastBody) return;
      if (settle) { clearTimeout(settle); settle = null; }
      const d = controller.document();
      const plugin = d ? readPluginJoints((d as unknown as { pluginRuns?: Record<string, { meta?: Record<string, unknown> }> }).pluginRuns).length > 0 && Object.values(pluginJointValues.value).some((v) => Math.abs(v) > 1e-12) : false;
      if (pose && pose.size > 0 && d && !plugin && !isExploded(asmState.explode.value)) {
        const key = [...pose.keys()].sort().join('|') + '#' + [...asmState.hidden.value].sort().join('|');
        if (!rest || rest.lb !== app.lastBody || rest.d !== d || rest.key !== key) {
          const body = shownBody(app.lastBody, true), inserts = insertIds(d as never);
          rest = { lb: app.lastBody, d, key, body, keyOf: (n) => poseKeyOfName(n, inserts, pose, d as never) };
        }
        if (rest.body && app.viewport.setPosed(rest.body, pose, rest.keyOf)) { settle = setTimeout(exact, 300); return; }
      }
      rest = null;
      exact();
    });
    return () => { stop(); if (settle) clearTimeout(settle); };
  }, []);
  useEffect(() => {
    write('cad.workspace', stored);
    app.viewport?.setHighlightWidth(stored.lineWidth);
    const r = document.documentElement.style;
    r.setProperty('--alpha', String(stored.opacity));
    r.setProperty('--blur', `${stored.blur}px`);
    requestAnimationFrame(() => app.viewport?.resize());
  }, [stored]);
  useEffect(() => { requestAnimationFrame(() => app.viewport?.resize()); }, [layout.value]);
  useEffect(() => { const n = document.querySelector<HTMLElement>('.bottom-nav'); if (n) setNavH(n.offsetHeight); }, [phone, phoneViewport.value]);
  useEffect(() => { if (!phone) { setSheet(null); setTray(false); } }, [phone]);
  useEffect(() => { setSheetSnap('half'); }, [sheet]);   // each sheet opens at its own first snap, not wherever the last one was left

  const fileLate = useRef<Partial<FileLate>>({});
  const {
    addTab, addThread, answerKnurl, anyDirty, applySelection, beginPlanePick, boxOn, canExport, check, chooseAutoPick, chooseEmbed,
    chooseKnurl, closeTab, doSave, dropFiles, edit, editComponent, editFolderRun, embedFor, embedMode, embedNow, embedOpt, exportAs,
    exportFolder, extractFolder, finishEditingPart, finishSave, folderRun, gotoStep, guarded, guardedAll, hideSelected, hideTarget,
    importDxf, importSkpBytes, importSkpMesh, importStepFeature, importStepText, importSvg, inspect, isDirty, load, markClean, moveDelta,
    moveFolder, moveFolderDrag, openByKind, openDrawer, openInspect, openPrintPlate, openRecent, openRecognised, openRender, planeLabel,
    repairImport, restoreSession, revealLeft, rotateSkp, runRecognise, selectedFace, selectedPlaneFeature, setFilter, setLeftTab, setMode,
    settleSketch, showNotices, showWarning, sketchAtOffset, sketchFromDxf, sketchFromSvg, sketchHere, sketchHereTip, switchTab, tabDirty,
    toggleBox, toggleDrawer, toggleLeftPanel, toggleProjection, toggleSheet,
  } = useFileActions({
    anyDirtyRef, blankPart, changeExport, changeNav, cleanSig, draft, editingId, editingIdRef, exportChord, exportQuality,
    exportRefMeshesRef, exportVisible, host, knurlAsk, knurlFail, lastStep, leftTab, matColour: useMatColour, measureRef, meshSolid, navPrefs, offsetFace, ortho,
    pluginRegistry, redraw, refSel, saveThumbs, scriptTabRef, selectedId, setAutoPickState, setDraft, setDrawerTab, setDrawingOpen,
    setEditingId, setEditingMaterial, setGuard, setGuardSave, setImportReport, setKindDlg, setKnurlAsk, setKnurlFail, setLeftTabState,
    setOffsetFace, setOrthoState, setPhoneCat, setPicked, setPickingPath, setPlanePick, setPreviewHint, setPrintPlateDlg, setPyNotes,
    setRecogOpen, setRefSel, setRenderDlg, setSamples, setSaveAsOpen, setSelectedId, setSheet, setTray, showDocUpAxis, sigCache,
    sketchingRef, skpOrient, skpShown, triRef, viewTick, withViewUp,
    late: fileLate.current,
  });

  // filled where the tree is built (the row menu runs after that)
  const selectGroupFacesRef = useRef<(ids: string[]) => void>(() => {});
  const selectBodiesRef = useRef<(id: string) => void>(() => {});
  const refMenuRef = useRef<(id: string) => { items: { id: string; label: string; enabled: boolean }[]; run(id: string): void } | null>(() => null);
  const ti = useTreeInteraction({ controller, store, viewport: () => app.viewport, selectedId, setSelectedId, setRefSel, redraw: () => redraw((n) => n + 1), edit, startEditing: (id) => startEditing(id), rows: () => rows, isHidden: (id) => hid.ids.includes(id), toggleHide: (id) => toggleHideFeature(id), selectFaces: (id) => selectGroupFacesRef.current([id]), selectBodies: (id) => selectBodiesRef.current(id), canFastenHole: (id) => holeFacesOfFeature(id).length > 0, fastenHole: (id) => openFasten(holeFacesOfFeature(id)), refMenu: (id) => refMenuRef.current(id), exportFolder: (name, ids, format) => void exportFolder(name, ids, format), extractFolder: (name, ids) => void extractFolder(name, ids), moveFolder: (name, ids) => moveFolder(name, ids), moveFolderDrag: (name, ids) => void moveFolderDrag(name, ids), hasFolderRun: (name) => !!folderRun(name), editFolderRun: (name, ids) => editFolderRun(name, ids), redefinePlane: (id) => startRedefinePlane(id) });
  bodyDoubleRef.current = ti.onBodyDouble;
  treeKeyRef.current = (e, onCanvas) => treeKey(e, ti.actions, onCanvas);
  const featureActions: FeatureActions = {
    context: () => ({ doc: controller.document(), selection: store.selection.value, mode: store.mode.value, box: controller.bodyBox(), edges: controller.bodyEdges(), selectedId, selectedIds: ti.actions.selected(), sketchFrame: (id: string) => controller.sketchFrameOf(id), refPlane: refSel, editing: editingId ? ((controller.document()?.features.find((f) => f.id === editingId) as { type?: string } | undefined)?.type ?? null) : null, tangentChain: tangentChainOn(), bodyRows: () => bodyRowsFor(false) }),
    create: (ops) => void createFeature(ops),
    holeOnFace: (face) => { holeSketchRef.current = true; startNewSketch({ kind: 'face', id: face }); },
    holePickFace: () => { if (sketchingRef.current || editingIdRef.current) return; beginPlanePick(); holeSketchRef.current = true; },   // the pick bar says "hole"; the picked face starts the hole sketch
    holeFlip: (sketchId) => controller.extrudeFlip(sketchId, 'cut'),
    addThread: (faces) => void addThread(faces),
    select: (names) => store.select(names),
    selectEdges: (keys) => { setMode('edge'); store.select(keys); },
    notify: (text, level) => store.notify(text, level),
  };
  const revealRef = useRef<{ canShow(): boolean; show(): void }>({ canShow: () => false, show: () => {} });   // filled by useRevealInTree below (the commands are built before the tree rows exist)
  const sheetUi = useSheet({
    controller, doc: controller.document(), editingId, draft, context: featureActions.context,
    create: (ops) => void createFeature(ops), startEditing: (id) => startEditing(id), redraw: () => redraw((n) => n + 1),
    notify: (text, level) => store.notify(text, level), save: (name, data, mime) => platform.saveFile(name, data, mime),
    selectFaces: (faces) => { store.mode.value = 'face'; store.select(faces); },
  });
  const commands = buildCommands({
    pie: { isOn: () => piePrefs.enabled, open: openPie },
    catalog: () => showCatalog(),
    shapes: { can: () => !!controller.document(), arm: (id) => catalog.arm(id) },
    variables: () => showVariables(),
    script: () => showScript(),
    propeller: () => openPropeller(),
    impeller: () => openImpeller(),
    knurl: () => openKnurl(),
    screw: () => openScrew(),
    washer: () => openWasher(),
    fastenHole: { can: () => fastenable().length > 0, open: () => openFasten(fastenable()) },
    teardropHole: { can: () => fastenable().length > 0, open: () => openTeardrop(fastenable()) },
    heatSetSeat: { can: () => fastenable().length > 0, open: () => openHeatSetSeat(fastenable()) },
    spring: () => openSpring(),
    caseBox: () => openCase(),
    plugins: () => openPlugins(),
    communityHub: () => setHubOpen(true),
    pluginGenerators: pluginRegistry.generators().filter((g) => !g.plugin.builtin).map((g) => ({ id: pluginCommandId(g.plugin.manifest.id, g.decl.id), label: g.decl.title, ...(g.decl.description ? { tip: g.decl.description } : {}), group: slotGroup(g.decl.slots), run: () => { openPlugins(); onPluginPick(g.plugin.manifest.id, g.decl.id); } })),
    tray: () => openTray(),
    nut: () => openFastener('nut'),
    standoff: () => openFastener('standoff'),
    insert: () => openFastener('insert'),
    bearing: () => openBearing(),
    bikeGears: () => openBike(),
    bikeFrame: () => openBikeFrame(),
    frame: () => openFrame(null),
    sketch3d: () => openSketch3d(null),
    cutList: () => void openCutList(),
    open: async () => { const f = await platform.openFile({ accept: OPEN_ACCEPT }); if (f) openByKind(f.name, async () => f.text, dropKind(f.name), async () => f.bytes ?? new Uint8Array()); },
    save: () => doSave(false),
    files: {
      saveAs: () => void doSave(true),
      embedOn: () => embedNow(),
      toggleEmbed: () => chooseEmbed(toggledEmbedMode(embedNow(), embedFor('auto'))),
      recover: () => setRecoverOpen(true),
      rotateSkp: () => rotateSkp(),
      recogniseFeatures: () => { if (lastStep.current) setRecogOpen(true); else store.notify(t('recog.none'), 'warn'); },
      hasStep: () => !!lastStep.current,
      meshToSolid: () => void meshSolid.start(app.meshOpen),
      hasSkp: () => !!skpShown.current && (skpShown.current.meshId ? meshesOf(controller.document()).some((m) => m.id === skpShown.current!.meshId) : !!controller.importedLook()),
      importSkpHidden: () => void (async () => { const f = await platform.openFile({ accept: ['.skp'] }); if (f && dropKind(f.name) === 'skp') setKindDlg({ kind: 'skp', name: f.name, bytes: f.bytes ?? new Uint8Array(), hidden: true }); })(),
      importStep: () => void (async () => { const f = await platform.openFile({ accept: IMPORT_ACCEPT }); if (f) openByKind(f.name, async () => f.text, ['step', 'stl', 'obj', 'glb', '3mf', 'sldprt', 'f3d', 'ipt', 'skp'].includes(dropKind(f.name)) ? dropKind(f.name) : 'unknown', async () => f.bytes ?? new TextEncoder().encode(f.text)); })(),
    },
    samples: async () => setSamples(await platform.listSamples()),
    undo: async () => { if (drawingOpen && drawingHistory.current) { drawingHistory.current.undo(); redraw((n) => n + 1); return; } await controller.undo(); redraw((n) => n + 1); },
    redo: async () => { if (drawingOpen && drawingHistory.current) { drawingHistory.current.redo(); redraw((n) => n + 1); return; } await controller.redo(); redraw((n) => n + 1); },
    palette: () => setPalette(true),
    shortcuts: () => setShortcutSheet(true),
    toggleDrawer,
    resetLayout: () => resetLayout(store),
    sketchHere,
    sketchHereTip,
    sketchPickPlane: beginPlanePick,
    toggleProjection,
    toggleUpAxis: () => changeNav({ upAxis: navPrefs.upAxis === 'y' ? 'z' : 'y' }),
    toggleLeftPanel,
    settings: () => setSettings(true),
    hasDocument: () => controller.document() !== null,
    canUndo: () => (drawingOpen && drawingHistory.current ? drawingHistory.current.canUndo() : controller.canUndo()), canRedo: () => (drawingOpen && drawingHistory.current ? drawingHistory.current.canRedo() : controller.canRedo()),
    newPart: async () => guarded(async () => { await load(JSON.stringify(blankPart(files.names.next()))); setRefSel(null); }),
    newSketch: (plane) => startNewSketch(plane),
    sketchOnFace: () => { const f = selectedFace(); if (f) startNewSketch({ kind: 'face', id: f }); },
    hasFaceSelection: () => selectedFace() !== null,
    addExtrude: (op, thin) => void addExtrude(op, thin),
    features: featureActions,
    sheet: sheetUi.actions,
    inspect: {
      toggleMeasure: () => inspect.toggleMeasure(), isMeasuring: () => inspect.measuring,
      massProps: () => { openInspect(); void inspect.runMass(); setTimeout(() => scrollMassIntoView(), 120); }, interference: () => { openInspect(); void inspect.runInterference(); }, intersection: () => { openInspect(); void inspect.runIntersection(); },
      toggleSection: inspect.toggleSection, isSectioned: () => inspect.sectionOn, hasSolid: () => controller.bodyBox() !== null,
      hasRefMesh: () => meshesOf(controller.document()).some((m) => m.visible),
    },
    assembly: {
      open: (sec) => showAssembly(sec), hasDocument: () => controller.document() !== null,
      isExploded: () => isExploded(asmState.explode.value), explodeSpread: () => asmState.explode.value.spread, setExplode: (patch) => asmState.setExplode(patch), hasComponents: () => (controller.document()?.features ?? []).some((f) => f.type === 'insertPart'),
    },
    motion: {
      open: () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setAsmSection('motion'); setLeftTab('Outliner'); setTab('Motion'); },
      hasDocument: () => controller.document() !== null,
      hasDrivers: () => (motionState.drivers.value?.length ?? 0) > 0 || (controller.document()?.features ?? []).some((f) => f.type === 'mate'),
      hasStudy: () => motionState.study() !== null && (motionState.drivers.value?.length ?? 0) > 0,
      isPlaying: () => motionState.playing.value,
      isAutoKey: () => motionState.autoKey.value,
      toggleAutoKey: () => motionState.setAutoKey(!motionState.autoKey.value),
      findLimits: () => { const ds = [...(motionState.drivers.value ?? [])]; void (async () => { for (const d of ds) await motionState.findLimits(d.mate); })(); },   // every driver, one after the other (it used to run for the first only)
      newStudy: () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setAsmSection('motion'); setLeftTab('Outliner'); setTab('Motion'); motionState.newStudy(); },   // a new study also shows the sliders: moving one is how you make the motion
      keyAll: () => { for (const d of motionState.drivers.value ?? []) motionState.addKey(d.mate); },
      togglePlay: () => { if (motionState.playing.value) motionState.pause(); else void motionState.play(); },
      exportClip: () => void motionState.exportClip('webm'),
    },
    tree: ti.actions,
    io: { importDxf: () => void importDxf(), sketchFromDxf: () => void sketchFromDxf(), importSvg: () => void importSvg(), sketchFromSvg: () => void sketchFromSvg(), isSketching: () => sketchingRef.current, exportAs: (k) => void exportAs(k), openExportMenu: () => setExportOpen(true), canExport, openPrintPlate: () => void openPrintPlate(), canPrintPlate: () => canExport('3mf'), openRender: () => void openRender() },
    codeEditor: (m: CodeMode) => { setCodeMode(m); if (m !== 'full') showScript(); },
    toggleTurntable: () => { if (app.viewport?.turntableRunning) app.viewport.stopTurntable(); else app.viewport?.turntable({ secondsPerRev: 12 }); },
    setView: (v) => app.viewport?.setView(v),
    fit: () => app.viewport?.fit(),
    setMode: (m) => setMode(m),
    select: {
      model: () => controller.selModel(), selection: () => store.selection.value, mode: () => store.mode.value, hasDocument: () => controller.document() !== null,
      apply: applySelection, clear: () => store.select([]), setMode: (m) => setMode(m), box: { isOn: () => boxOn, toggle: toggleBox },
      notify: (text, level) => store.notify(text, level ?? 'info'),
      revealInTree: { can: () => revealRef.current.canShow(), run: () => revealRef.current.show() },
    },
    selectBody: () => { store.mode.value = 'face'; app.viewport?.setPickMode('face'); store.select([BODY]); },
    triball: { toggle: () => triRef.current?.toggle(), isOn: () => triRef.current?.on ?? false, canToggle: () => triRef.current?.canToggle() ?? false },
    mode: () => store.mode.value,
    toggleLayer: (l) => store.setDisplay(l, !store.display.value[l]),
    layer: (l) => store.display.value[l],
    analysis: {
      mode: () => analysisStore.opts.value.mode, toggleMode: (m) => analysisStore.toggleMode(m),
      comb: () => analysisStore.opts.value.comb, toggleComb: () => analysisStore.toggleComb(),
      continuity: { on: () => continuityStore.on.value, toggle: () => continuityStore.toggle() },
      net: { on: () => netStore.on.value, toggle: () => { netStore.toggle(); if (netStore.on.value) { store.mode.value = 'face'; app.viewport?.setPickMode('face'); } } },
      hasBody: () => !!controller.bodyBox(),
    },
    look: {
      style: () => lookStore.look.value.style, setStyle: (style) => lookStore.set({ style }),
      light: () => lookStore.look.value.light, setLight: (light) => lookStore.set({ light }),
      background: () => lookStore.look.value.background, setBackground: (background) => lookStore.set({ background }),
      studioEdges: () => lookStore.look.value.studioEdges ?? 'none', setStudioEdges: (studioEdges) => lookStore.set({ studioEdges }),
      studio: () => lookStore.look.value.studio === true, setStudio: (studio) => lookStore.set({ studio }),
      photoPreview: { on: () => photoPreviewOn.value, toggle: () => { const next = !photoPreviewOn.value; if (next) { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Render'); } setPhotoPreview(next); }, enabled: () => controller.document() !== null },
      hideSelection: hideSelected, canHide: () => hideTarget().names.length > 0 || !!hideTarget().featureId,
      showAll: () => lookStore.showAll(), anyHidden: () => anyHidden(lookStore.hidden.value),
      panel: { open: () => displayPanel.value, toggle: toggleDisplayPanel },
      previous: { can: () => prevViews.current.length > 0, run: () => goPreviousView() },
      views: { count: () => savedViewsNow().length, name: (i) => savedViewsNow()[i]?.name ?? '', apply: (i) => { const v = savedViewsNow()[i]; if (v) applyView(v.id); }, saveCurrent: () => addCurrentView() },
      shader: { body: () => shaderStore.body.value, setBody: (id) => shaderStore.apply(id, lookStore, analysisStore, partName), sky: () => shaderStore.skyId(), toggleSky: (id) => shaderStore.toggleSky(id) },
      faceHistory: { on: () => faceHistoryStore.on.value, toggle: () => faceHistoryStore.toggle(), canOpen: () => !!singleSelectedFace(), open: () => openFaceHistory(singleSelectedFace()) },
    },
  });

  const dropFilesRef = useRef(dropFiles);
  dropFilesRef.current = dropFiles;
  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  // Tabs: Ctrl+Tab / Ctrl+Shift+Tab step through them (also from the Script box); Ctrl+Alt+1..9 jump to one (9 is the last), Ctrl+Alt+T opens a new part, Ctrl+Alt+W closes the active one
  const tabKeysRef = useRef<(e: KeyboardEvent) => boolean>(() => false);
  tabKeysRef.current = (e) => {
    if (!e.ctrlKey || e.metaKey) return false;
    const n = tabSet.count, at = tabSet.index(tabSet.activeId);
    let to: number | null = null;
    if (e.key === 'Tab' && !e.altKey) to = (at + (e.shiftKey ? -1 : 1) + n) % n;
    else if (e.altKey && /^Digit[1-9]$/.test(e.code)) { const d = +e.code.slice(5); to = d === 9 ? n - 1 : Math.min(d - 1, n - 1); }
    else if (e.altKey && e.code === 'KeyW') { void closeTab(tabSet.activeId); return true; }
    else if (e.altKey && e.code === 'KeyT') { void (async () => { if (await addTab()) await load(JSON.stringify(blankPart(files.names.next())), { file: null }); })(); return true; }
    if (to === null) return false;
    const target = tabSet.tabs[to];
    if (target && target.id !== tabSet.activeId) void switchTab(target.id);
    return true;
  };
  useEffect(() => {
    const onTabKey = (e: KeyboardEvent) => { if (tabKeysRef.current(e)) e.preventDefault(); };
    addEventListener('keydown', onTabKey);
    return () => removeEventListener('keydown', onTabKey);
  }, []);
  useEffect(() => {
    const onPress = (e: PointerEvent) => { lastPressOnCanvas.current = (e.target as HTMLElement | null)?.tagName === 'CANVAS'; };
    addEventListener('pointerdown', onPress, true);
    return () => removeEventListener('pointerdown', onPress, true);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (isTextEntry(t)) { if (t?.closest?.('.sketch-fields')) seedBufRef.current = ''; return; }   // a field or editor has the keys: nothing is waiting to be put into it
      // Script tab showing and focus not in the viewport (lost after a tab switch, Fit or a cancelled prompt): typed characters belong to the script box, never to the single-key shortcuts
      if (!sketchingRef.current && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.length === 1 && scriptOwnsKey(scriptTabRef.current && !!document.querySelector('.script-panel')?.getClientRects().length, t, lastPressOnCanvas.current)) { document.querySelector<HTMLTextAreaElement>('.script-panel textarea')?.focus({ preventScroll: true }); return; }
      const sheetKey = keyOf('sheet'); if (sheetKey && matchCombo(sheetKey, e)) { e.preventDefault(); setShortcutSheet(true); return; }   // the cheat sheet (not typed into a field: that returned above)
      // a key a focused control already used (an arrow moving through the Bodies list, which floats inside #vp) does not also turn the view
      const onCanvas = (!t || t === document.body || !!t.closest?.('#vp')) && !e.defaultPrevented;
      if (treeKeyRef.current(e, onCanvas)) { e.preventDefault(); return; }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey && sketchingRef.current && sketchUndoRef.current) { e.preventDefault(); sketchUndoRef.current(); return; }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && e.shiftKey && sketchingRef.current && sketchRedoRef.current) { e.preventDefault(); sketchRedoRef.current(); return; }
      // the common commands' keys (not while a sketch tool owns the letters, except Ctrl combinations)
      if (!sketchingRef.current || e.metaKey || e.ctrlKey) {
        const hit = matchShortcut(commandsRef.current, e);
        if (hit && (hit.enabled?.() ?? true)) { e.preventDefault(); hit.run(); return; }
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === 'a' || e.key === 'A') && sketchingRef.current && sketchKeyRef.current?.(e)) return;   // select all in a sketch
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (sketchKeyRef.current?.(e)) return;
      // the commands that also work while a sketch is open (the sketch tools took their letters above), by whatever keys they are bound to now
      const live = matchShortcut(commandsRef.current.filter((c) => SKETCH_LIVE_IDS(c.id)), e);
      if (live) { e.preventDefault(); if (live.id.startsWith('view-') && !viewKeysActive(!!editingIdRef.current)) return; live.run(); return; }   // a feature panel is open: a view key is not a view change
      if (e.key === 'Enter' && sketchConfirmRef.current) { e.preventDefault(); void sketchConfirmRef.current(); }
      // Enter with nothing in progress (no sketch, no feature being edited, no measuring, no dialog) runs the last command again
      else if (e.key === 'Enter' && onCanvas && !sketchingRef.current && !editingIdRef.current && !measureRef.current && !document.querySelector('dialog[open], [role="dialog"]')) {
        const again = commandsRef.current.find((c) => c.id === 'repeat-last');
        if (again && (again.enabled?.() ?? true)) { e.preventDefault(); again.run(); }
      }
      else if (e.key === 'Escape') {
        if (sketchCancelRef.current) { e.preventDefault(); void sketchCancelRef.current(true); return; }
        setPalette(false); setSettings(false); setSamples(null);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  // a body is called by its name from the Bodies list (a script / user name or its feature's), 'Body n' only when it has none
  let bodyRowsCache: BodyRow[] | null = null;
  const bodyNameOf = (n: string): string | null => { const r = rowOfName(bodyRowsCache ??= bodyRowsFor(false), n); return r?.named ? r.name : null; };
  const hoverLabel = (n: string | null) => (n && isBodyName(n) ? chipsOf([n], controller.selModel(), bodyNameOf)[0].label : n);
  const selModelNow = store.selection.value.length ? controller.selModel() : null;
  const selText = selModelNow ? summaryText(summarize(selModelNow, store.selection.value)) : '';
  useContinuity(controller, continuityStore, store.selection.value, (l) => app.viewport?.setContinuity(l), !!sketching);
  useNetEdit(controller, netStore, selectedFace(), () => app.viewport, analysisStore.opts.value.mode === 'gaussian' ? 'gaussian' : 'mean', !!sketching);
  const quickText = useQuickMeasure(controller, store.selection.value, selText, inspect.measuring || !!sketching);
  const doc = controller.document();
  // per-surface history: which features made or used each face (read only), the dots on the busy ones and the list behind a dot
  const fhOn = faceHistoryStore.on.value, fhOpen = faceHistoryStore.open.value;
  const fhData = useMemo(() => {
    const m = controller.bodyFaces();
    if ((!fhOn && !fhOpen) || !m || !doc) return null;
    const hist = buildFaceHistory(doc.features as never, m.faceIds);
    const anchors = anchorsOf(m, m.faceIds);
    return { hist, anchors, dots: dotsFor(hist, anchors) };
  }, [fhOn, !!fhOpen, controller.revision]);
  function singleSelectedFace(): string | null { const s = store.selection.value; const m = controller.bodyFaces(); return s.length === 1 && !s[0].includes('|') && !!m && m.faceIds.includes(s[0]) ? s[0] : null; }
  function openFaceHistory(face: string | null): void {
    if (!face) return;
    const a = controller.bodyFaces() ? anchorsOf(controller.bodyFaces()!, [face]).get(face) : undefined;
    const p = a ? app.viewport?.projectToClient(a.at) : null;
    faceHistoryStore.show(face, p?.x ?? innerWidth / 2, p?.y ?? innerHeight / 2);
  }

  const viewsLate = useRef<Partial<ViewsLate>>({});
  const {
    addCurrentView, applyView, goPreviousView, prevViews, rememberCurrentView, restoreRememberedView, viewRail,
    viewSaveTimer,
  } = useSavedViews({
    commands, inspect, lk, navPrefs, ortho, partName, setNavPrefs, setSettings, sketching, toggleProjection,
    late: viewsLate.current,
  });
  // look, shader, sky, edges and hidden-body changes do not move the camera: remember them too
  useEffect(() => { if (viewSaveTimer.current) clearTimeout(viewSaveTimer.current); viewSaveTimer.current = setTimeout(rememberCurrentView, 600); }, [lookStore.look.value, shaderStore.body.value, shaderStore.sky.value, store.display.value.edges, JSON.stringify((doc as unknown as { view?: { hiddenBodies?: unknown } } | null)?.view?.hiddenBodies ?? [])]);
  const subdNotes = useSubdNotes(controller, doc);
  const rows = doc ? featureRows(doc as never, subdNotes) : [];
  const rev = useRevealInTree(store.selection.value, rows.map((r) => r.id), doc ? insertIds(doc as never) : new Set<string>(), !sketching);
  revealRef.current = rev;
  const feature = doc && selectedId ? (doc.features.find((f) => f.id === selectedId) as unknown as Record<string, unknown> | undefined) ?? null : null;
  let pending: ReturnType<typeof setTimeout> | undefined;
  const records = controller.history();
  const entries = toEntries(records, rejections.value, editSummaries.value);
  const failures = store.featureStatus.value.filter((s) => !s.ok);
  const warnList = Object.entries(store.featureWarnings.value);
  // one entry per warning of the committed build, none for a suppressed or rolled-back feature (tree marker, Diagnostics tab, status chip)
  const allWarnEntries = warningEntries(store.featureWarnings.value, doc?.features ?? [], controller.rollbackCount());
  // a feature's own summary of what it did (the mesh conversion report) informs: it is listed as info and never counted as a warning
  const warnEntries = allWarnEntries.filter((e) => !INFO_WARNING.test(e.code));
  const infoEntries = allWarnEntries.filter((e) => INFO_WARNING.test(e.code));
  const facts = store.facts.value;

  const featureLate = useRef<Partial<FeatureLate>>({});
  const {
    diagFixes, editShapes, editingFeature, editorGone, groupIds, handleInject, handles, helixCircle, holeFix, holeLinked, holeWalls,
    hwOpts, isNewHelixNow, onCancel, onConfirm, onDraft, openCard, selectFailed, setHw, sketchCommandsRef, subdEdit, thinActions,
    threadCyl, threadExtent, threadInternal, tri,
  } = useFeatureEditor({
    commands, cornerSelRef, ctxMenuRef, doc, draft, draftRef, editingId, editingIdRef, onPreviewResult, pickingPath, previewDiag, redraw,
    selectedId, setDraft, setEditingId, setLeftTab, setPicked, setPickingPath, setPreviewDiag, setPreviewHint, setProblemPoke, setRefSel,
    setSelectedId, setTriPrefs, sketching, subdActiveRef, tab, triPrefs, triRef, ws,
    late: featureLate.current,
  });
  Object.assign(fileLate.current, { restoreRememberedView, selectFailed });

  const wizardsLate = useRef<Partial<WizardsLate>>({});
  const {
    addExtrude, addUnderlay, annotItems, applyDraft, applyMaterial, calibrateApply, cancelAskedRef, cancelSketch, changeUnderlay,
    checkEquation, closeMaterial, conRows, confirmSketch, createFeature, defineParam, deleteConstraint, dimEditEvent, dimTabKey, dragDim,
    dropDim, entityFieldEvent, fieldEvent, finishAnd, flipDim, fullyDefineNow, hoverConstraint, lookNormal, markMode, newFeatureRef,
    offerJunction, openMaterial, placeCornerHolesInSketch, placeTyped, resetActiveTool, runDimMenu, runSuggestion, runTool,
    selectConstraintTargets, selectEntity, selectTool, selectedEntityIds, selectedEquation, selectedText, setCalib, setMultiSelection,
    show, sketchDraftNow, sketchPlaneLabel, stNow, startDimEdit, startEditing, startNewSketch, startRedefinePlane, textEdit, toggleDriven,
    toggleFree, toggleSelectedConstruction, toggleShowConstraints, ulNow, underlayTile, writeUnderlays,
  } = useSketchSession({
    beginPlanePick, calibRef, conTipOver, constructionModeRef, cornerSelRef, defining, dimDragRef, dimEdit, dimMenu, dimTabRef, doc, draft,
    draftRef, dwellRef, editingId, editingIdRef, eqResultRef, freeSeq, freeState, holeSketchRef, hotConstraint, hoverFocus,
    hoverFocusTimer, hoverRef, lastOutRef, lastPointerTypeRef, lastPosRef, markDragRef, multiSelRef, onCancel, onConfirm, pendingTypedRef,
    planeLabel, prefsRef, projectSelRef, redefinePlaneRef, redraw, seedAtRef, seedBufRef, selConstraint, selEntityRef, selectedId,
    setBoxRect, setCalibState, setConTip, setCoordBox, setDefining, setDimEdit, setDimMenu, setDraft, setEditingId, setEditingMaterial,
    setEntityOut, setFieldSeed, setFreeState, setHoleCorner, setHotConstraint, setHoverFocus, setHoverTip, setLeftTab, setLookChip,
    setPicked, setPickingPath, setPlanePick, setPreviewDiag, setPreviewHint, setRefHover, setRefSel, setReportOpen, setSelConstraint,
    setSelectedId, setShowFree, setSketchHint, setSketchToolId, setSketching, setToolOut, setUnderlayOpen, setUseMatColour, showFree,
    sketchBoxRef, sketchCancelRef, sketchConfirmRef, sketchDoubleRef, sketchDragEndRef, sketchHoverRef, sketchKeyRef, sketchMoveRef,
    sketchPointerRef, sketchPrefs, sketchRedoRef, sketchSelectRef, sketchToolRef, sketchUndoRef, sketching, sketchingRef,
    startOnFeatureRef, startSketchRef, textPickKindRef, textPickRef, toolEntitiesRef, toolStateRef, toolTolRef, touchPlaceRef, touchRef,
    typedExprRef, underlayOpen, updatePrefs, viewTick,
    late: wizardsLate.current,
  });
  Object.assign(viewsLate.current, { lookNormal });
  Object.assign(featureLate.current, { newFeatureRef, offerJunction, startEditing, createFeature });
  Object.assign(fileLate.current, { confirmSketch, startNewSketch, startEditing, createFeature });

  const sketchControls: SketchControls | null = sketching ? {
    name: sketching.name, plane: sketching.plane ?? sketchPlaneLabel,
    onOk: () => void confirmSketch(),
    ...(holeSketchRef.current ? {} : { onExtrude: () => void finishAnd('extrude'), onRevolve: () => void finishAnd('revolve') }),
    onCancel: () => {
      // the red X throws the whole sketch away and Ctrl+Z cannot bring it back: with shapes in it, the first click asks and a second one within 5 s discards
      const now = Date.now();
      if (!escapeCancelsSketch(controller.sketchDraft()) && now - cancelAskedRef.current > 5000) { cancelAskedRef.current = now; store.notify(t('app.sketch.cancelAsk'), 'warn', undefined, { ttl: 5000 }); return; }
      cancelAskedRef.current = 0; for (const n of store.notices.value) if (n.text === t('app.sketch.cancelAsk')) store.alerts.dismiss(n.id);   // the question is answered: its warning goes
      void cancelSketch();
    },
    onImportDxf: () => void importDxf(), onImportSvg: () => void importSvg(), onUnderlay: underlayTile,
    onPlugins: () => openPlugins(),
    construction: constructionMode, onConstruction: () => setConstructionMode(!constructionMode),
    ...((entityOut && selEntityRef.current?.kind === 'entity' || multiSelRef.current.length > 1) && !sketchToolId ? { onToggleSelected: toggleSelectedConstruction } : {}),
    tool: sketchToolId, onLookNormal: lookNormal, lookChip, hint: sketchHint,
    status: stNow, empty: (sketchDraftNow?.entities.length ?? 0) === 0, busy: defining, prefs: sketchPrefs,
    onPrefs: updatePrefs,
    onFullyDefine: () => void fullyDefineNow(),
    showFree, onShowFree: toggleFree, showConstraints: markMode === 'always', onShowConstraints: toggleShowConstraints,
    onReport: () => setReportOpen((v) => !v), reportOpen,
    // the count stays up while a tool (Mirror, the patterns) holds the shapes it took from the selection; Clear then starts the tool over
    selected: selectedEntityIds().length > 1 ? selectedEntityIds().length : sketchToolId && toolEntitiesRef.current.length > 1 ? toolEntitiesRef.current.length : 0,
    onClearSelection: () => { if (sketchToolId && toolEntitiesRef.current.length && !selectedEntityIds().length) { toolEntitiesRef.current = []; resetActiveTool(); } else setMultiSelection([]); },
    list: <><SketchFreedomList items={showFree ? freeState?.items ?? null : null} suggestions={freeState?.suggestions ?? []} busy={defining} onRun={runSuggestion} onAnalyse={toggleFree} onSelectAll={setMultiSelection} /><SketchConstraintList collapsed={constraintsStartFolded(showFree ? freeState?.items?.length ?? 0 : 0)} rows={conRows} status={stNow} hot={hotConstraint} selected={selConstraint} onSelect={(id) => { selectEntity(null, 0, 0); setSelConstraint(id); }} onHover={hoverConstraint} onDelete={deleteConstraint} onEdit={startDimEdit} onToggleDriven={toggleDriven} /></>,
  } : null;
  const chrome = sketchChrome(ws, !!sketching);
  // the side panel and the tool column are drawn from rules over the workspace on every render (chromeModel.ts); nothing here is stored
  const sideHidden = navHidden(ws);
  const railKind = chrome.leftColumn === 'none' ? 'none' : railMode(ws, layout.value);
  // the editor card sits 12 px from the side panel (the same gap as everywhere else); a tool column or undo card between them is measured by its width
  const colEmpty = (railKind === 'none' || railKind === 'hidden') && !undoRedoVisible(layout.value);
  const editorCardLeft = ws.leftPanel === 'floating' && !ws.leftCollapsed ? ws.floatWidth + (colEmpty ? 24 : 82) : ws.leftCollapsed ? (colEmpty ? 12 : 60) : 12;
  const selIcons = ws.toolLabels === 'icons' || narrowTablet.value;
  const showToolsHandle = restoreHandles(ws, layout.value).includes('show-tools');
  // the floating pill is the fallback for ribbon off; with the ribbon on the Sketch tab carries every control and nothing covers the canvas
  const sketchBar = sketchControls && chrome.bar ? <SketchBar {...sketchControls} /> : null;
  /** A folder's button: pick every face the folder's features made. */
  const selectGroupFaces = (ids: string[]) => {
    const set = new Set(ids);
    const names = controller.pickableNames('face').filter((n) => { const o = faceOwner(n); return !!o && set.has(o); });
    if (!names.length) {
      // a surface feature (sweep, blend, extrude ...) makes sheets, which are not in the solid's face list: pick its surface bodies instead of saying there is nothing
      const keys = ids.flatMap((id) => bodiesOfFeature(id, bodyRowsFor(false)).map((r) => r.key));
      if (keys.length) { store.select(keys); return; }
      store.notify(t('select.group.none'), 'warn'); return;
    }
    store.mode.value = 'face'; app.viewport?.setPickMode('face');
    store.select(names);
  };
  selectGroupFacesRef.current = selectGroupFaces;
  /** A feature's menu item: pick the bodies it made or changed (the ones still in the result; a body it removed is not reported). */
  selectBodiesRef.current = (id) => {
    const keys = bodiesOfFeature(id, bodyRowsFor(false)).map((r) => r.key);
    if (!keys.length) { store.notify(t('select.bodies.none'), 'warn'); return; }
    store.select(keys);
  };
  // the right-click menu of a fixed row: a plane starts a sketch on it, the material row opens the material list
  refMenuRef.current = (id) => {
    if (isPlaneId(id)) return { items: [{ id: 'sketch', label: t('app.tree.menu.sketchOnPlane'), enabled: true }], run: () => startNewSketch(id) };
    if (id === 'material') return { items: [{ id: 'material', label: t('app.tree.menu.editMaterial'), enabled: true }], run: () => openMaterial() };
    return null;
  };
  const tree = (
    <PanelBoundary name="tree" resetKey={doc}>
    <HoverScope>{(hv) => (
    <FeatureTree rows={rows} partName={doc?.name}
      refs={doc ? [...refRows(doc as never, appearance.color), ...treeKnurlRows(doc as never), ...treeMeshRows(doc)] : []}
      selectedRef={refSel} onSelectRef={(id) => { setRefSel(id); if (id) { setSelectedId(null); store.select([]); } }} onHoverRef={setRefHover}
      onToggleRef={(id) => { if (id.startsWith('mesh:')) toggleMeshShown(id.slice(5)); }}
      onOpenRef={(id) => { if (id === 'material') openMaterial(); else if (id.startsWith('mesh:')) openMesh(id.slice(5)); else if (id.startsWith('knurl:')) openKnurlEdit({ cosmeticIndex: Number(id.slice(6)) }); else if (id === 'front' || id === 'top' || id === 'right') startNewSketch(id); }}
      status={store.featureStatus.value} warnings={warningTips(allWarnEntries)} selectedId={selectedId} onWarning={showWarning}
      hiddenIds={hid.ids} onToggleHide={toggleHideFeature} onHoverFeature={setTreeHover} onHoverFolder={setFolderHover} hoverId={hoverRowOf(hv)}
      {...ti.treeProps}
      reveal={rev.reveal} onSelectGroup={selectGroupFaces} onSelectFaces={(id) => selectGroupFaces([id])}
      onEdit={startEditing}
      onMove={(id, to) => edit([{ op: 'move', id, to }])} />
    )}</HoverScope>
    </PanelBoundary>
  );
  const showAssembly = (section: AsmSection) => {
    if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true });
    revealLeft();
    setAsmSection(section); setLeftTab('Outliner'); setTab('Assembly');
  };
  const asmErrors = new Map(store.featureStatus.value.filter((s) => !s.ok).map((s) => [s.id, s.code ?? 'error'] as const));
  const asmDof = new Map(controller.components().map((c) => [c.id, c.dof] as const));
  const asmHost: AsmHost = {
    doc: doc as never, dof: asmDof, components: controller.components(), errors: asmErrors, report: controller.assemblyExtra().report, featureErrors: controller.assemblyExtra().errors, hidden: asmState.hidden.value, explode: asmState.explode.value, selection: store.selection.value,
    hover: setTreeHover,
    faceNames: () => controller.bodyFaces()?.faceIds ?? [],
    bodyFaces: (n) => controller.selModel()?.bodyOfFace(n)?.faces ?? [n],
    select: (names) => { store.mode.value = 'face'; app.viewport?.setPickMode('face'); store.select(names); },
    frame: (names) => app.viewport?.frameNames(names),
    edit: async (ops) => { const r = await timed(() => controller.edit(ops)); redraw((n) => n + 1); return r.ok; },
    preview: async (ops) => { const r = await controller.preview(ops, 0); return { ok: r.ok, hint: r.hint }; },
    cancelPreview: async () => { await controller.cancelPreview(); redraw((n) => n + 1); },
    samples: () => platform.listSamples(),
    readUrl: async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status}`); return r.text(); },
    openFile: (opts) => platform.openFile(opts),
    saveFile: (name, data, mime) => platform.saveFile(name, data, mime),
    partVolume: async (part) => (await controller.partMass(part)).volume,
    notify: (text, level) => store.notify(text, level ?? 'info'),
    toggleHidden: (id) => asmState.toggleHidden(id),
    editPart: editComponent,
    setExplode: (patch) => asmState.setExplode(patch),
    motion: motionState,
    pluginJoints: (() => {
      const entries = readPluginJoints((doc as unknown as { pluginRuns?: Record<string, { meta?: Record<string, unknown> }> } | null)?.pluginRuns);
      return entries.length ? {
        entries,
        values: pluginJointValues.value,
        onChange: (id: string, value: number) => { pluginJointValues.value = { ...pluginJointValues.value, [id]: Number.isFinite(value) ? value : 0 }; },
        onReset: () => { pluginJointValues.value = {}; },
      } : undefined;
    })(),
    interference: { data: inspect.props.interference, stale: inspect.props.interferenceStale, busy: inspect.props.interferenceBusy, run: inspect.props.onInterference },
  };
  motionState.attach({
    docKey: motionDocKey((doc?.features ?? []) as never), kernel: askMotionKernel(), features: (doc?.features ?? []) as never, motion: (doc as { motion?: unknown } | null)?.motion,
    solve: (poses, o) => controller.solvePoses(poses, o), sweep: (req) => controller.sweepDriver(req), components: () => controller.components(),
    nameOf: (id) => String((doc?.features.find((f) => f.id === id) as { name?: string } | undefined)?.name ?? id),
    show: (ids) => { const ins = insertIds(doc as never); const names = (controller.bodyFaces()?.faceIds ?? []).filter((n) => ids.includes(componentOfName(n, ins) ?? '')); store.mode.value = 'face'; app.viewport?.setPickMode('face'); store.select(names); app.viewport?.frameNames(names); },
    clip: {
      // show a pose and draw it now (the clip export reads the canvas right after)
      show: (pose) => { motionState.set(pose); if (app.viewport && app.lastBody) { app.viewport.setHoldView(true); try { app.viewport.setBody(shownBody(app.lastBody)); app.viewport.setHighlight(hlNames()); } finally { app.viewport.setHoldView(false); } } },
      capture: () => (app.viewport ? app.viewport.captureFrame() : Promise.resolve(null)),
      supports: (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
      recorder: (mime) => {
        const stream = app.viewport?.recordStream(30);
        if (!stream || typeof MediaRecorder === 'undefined') return null;
        const r = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
        const out = { ondata: null as ((b: Blob) => void) | null, onstop: null as (() => void) | null, start: () => r.start(250), stop: () => r.stop() };
        r.ondataavailable = (ev) => { if (ev.data.size) out.ondata?.(ev.data); };
        r.onstop = () => out.onstop?.();
        return out;
      },
      save: (name, data, mime) => platform.saveFile(name, data, mime),
    },
    resolve: (expr) => valueOf(expr, scopeOf(doc as PartDoc | null)),
    copyToLimits: async (mate, min, max) => {
      const f = doc?.features.find((x) => x.id === mate) as { kind?: string; a?: string; b?: string } | undefined;
      if (!f?.a || !f.b || !(f.kind === 'distance' || f.kind === 'angle')) return t('motion.limitsFailed');
      const ok = await asmHost.edit([{ op: 'add', feature: { type: 'mate', kind: 'limits', of: f.kind === 'angle' ? 'angle' : 'distance', min, max, a: f.a, b: f.b } }]);
      if (ok) store.notify(t('motion.limitsAdded'), 'info');
      return ok ? null : t('motion.limitsFailed');
    },
    save: (m) => controller.setDocExtra('motion', m),
  });
  const outliner = (
    <div class="outliner">
      <AssemblyPanel host={asmHost} section={asmSection} onSection={setAsmSection} />
    </div>
  );
  const holeEntry = holeWalls.length ? (controller.threadsShown() as Array<{ id?: string; face?: string; modeled?: boolean }>).find((x) => x.face === holeWalls[0]) : undefined;
  const holeWallLength = holeWalls.length ? faceExtent(holeWalls[0], controller.bodyEdges(), controller.bodyFaces())?.length ?? null : null;
  const {
    addTeardrop, bearingEditor, bearingWiz, bikeEditor, bikeWiz, caseEditor, caseWiz, closeMeshPanel, commitMeshImport, cornerHolesEdit,
    fastenEditor, fastenWiz, fastenable, fastenerEditor, fastenerWiz, frameEditor, frameWiz, gearRec, groupFaces, holeFacesOfFeature,
    impWiz, impellerEditor, importStlBytes, knurlEditor, knurlWiz, meshDlg, meshEditor, meshPick, meshRec, meshWiz, moveDlg, onGearConfirm,
    onGearDraft, onPluginPick, openBearing, openBike, openBikeFrame, openCase, openCutList, openFasten, openFastener, openFrame,
    openHeatSetSeat, openImpeller, openKnurl, openKnurlEdit, openMesh, openPlugins, openPropeller, openScrew, openSketch3d, openSpring,
    openTeardrop, openTray, openWasher, pickMtlForDialog, pluginEditor, pluginPreview, pluginWiz, propEditor, propWiz, saveMeshes,
    screwEditor, screwWiz, scriptHostFor, setBearingWiz, setBikeWiz, setFrameWiz, setImpWiz, setKnurlWiz, setMeshDlg, setMoveDlg,
    setPluginWiz, setPropWiz, setScrewWiz, setSk3dWiz, setTeardrop, setWasherWiz, sk3dEditor, sk3dWiz, sketchOnMeshPlane, springEditor,
    springWiz, stopMeshPick, teardrop, toggleMeshShown, trayEditor, trayWiz, washerEditor, washerWiz,
  } = useWizards({
    autoPickRef, doc, draft, editingFeature, editingId, groupIds, meshSolid, onPreviewResult, pluginPickRef, pluginRegistry, previewHint,
    redraw, revealLeft, selEntityRef, selectedEntityIds, selectedFace, selectedId, selectedPlaneFeature, setDraft, setDrawingOpen,
    setEditingId, setEditingMaterial, setHubOpen, setLeftTab, setPicked, setPickingPath, setPluginTick, setPreviewHint, setSelectedId,
    sketching, startNewSketch, viewTick,
  });
  Object.assign(fileLate.current, { setPropWiz, setImpWiz, setMoveDlg, openPlugins, setPluginWiz, pluginPreview, saveMeshes, importStlBytes });
  Object.assign(wizardsLate.current, { setPropWiz, setImpWiz, openSketch3d, openFrame, openKnurlEdit });
  /** What the help key (F1, '?') explains: the wizard or editor on screen, else the sketch and its tool. */
  const helpContext = () => ({
    sketch3d: !!sk3dEditor,
    wizard: propEditor ? (propWiz?.marine ? 'marine' : 'propeller') : impellerEditor ? 'impeller' : knurlEditor ? 'knurl' : screwEditor ? 'screw' : washerEditor ? 'washer'
      : fastenEditor ? 'fasten' : springEditor ? 'spring' : caseEditor ? 'case' : trayEditor ? 'tray' : fastenerEditor ? fastenerWiz?.kind ?? null : bearingEditor ? 'bearing' : bikeEditor ? 'bike' : meshSolid.panel ? 'meshSolid' : meshEditor ? 'mesh' : gearRec && !frameEditor ? 'gear' : null,
    feature: frameEditor ? 'frame' : editingFeature?.type ? String(editingFeature.type) : null,
    sketching: !!sketching, tool: sketchToolId,
  });
  // what is wrong with the open editor, for every panel with a header (feature editors, wizards, gear, hole, thread...): one alert icon and flyout
  const editorProblems: Problem[] = (previewDiag ? previewDiag.d.roots.map((r) => { const m = composeMessage({ ...previewDiag.d, roots: [r] }, 'preview'); return { id: r.id + ':' + r.code, cause: withDetail(m.cause, r), action: (r === previewDiag.d.roots[0] ? (diagFixes() as { message?: string }).message : undefined) ?? m.action, details: problemDetails(r.code, r.label && r.label !== r.id ? r.label : t('diag.summary.editor.thing'), r), ...(Array.isArray(r.params?.fields) ? { fields: (r.params!.fields as unknown[]).filter((f): f is string => typeof f === 'string') } : {}) }; }) : previewHint && !neutralHint(previewHint) ? [{ id: 'hint', cause: previewHint }] : []);
  const featureEditor = propEditor ? propEditor : impellerEditor ? impellerEditor : knurlEditor ? knurlEditor : screwEditor ? screwEditor : washerEditor ? washerEditor : fastenEditor ? fastenEditor : springEditor ? springEditor : caseEditor ? caseEditor : pluginEditor ? pluginEditor : trayEditor ? trayEditor : fastenerEditor ? fastenerEditor : bearingEditor ? bearingEditor : bikeEditor ? bikeEditor : frameEditor ? frameEditor : sk3dEditor ? sk3dEditor : meshSolid.panel ? meshSolid.panel : meshEditor ? meshEditor : gearRec ? (
    <GearEditor key={editingId} params={gearRec.params} name={String(editingFeature?.name ?? '').replace(/ profile$/, '')} onDraft={onGearDraft} onConfirm={onGearConfirm} onCancel={onCancel} hint={previewHint} />
  ) : editingFeature?.type === 'thread' ? (
    <ThreadEditor key={editingId} feature={editingFeature} extent={threadExtent} entryModeled={(controller.threadsNow() as Array<{ id?: string; modeled?: boolean }>).find((x) => x.id === editingId)?.modeled} modeledMs={loadThreadPrefs().modeledMs ?? null} inject={handleInject} onDraft={onDraft} onConfirm={onConfirm} onCancel={onCancel} hint={previewHint}
      loadStandards={() => controller.threadStandards()} loadSizes={(std) => controller.threadSizes(std)}
      group={groupFaces ?? undefined} warnings={store.featureWarnings.value}
      faceDiameter={threadCyl ? threadCyl.radius * 2 : null} internal={threadInternal} warning={editingId ? store.featureWarnings.value[editingId] ?? null : null} />
  ) : editingFeature?.type === 'hole' ? (
    <>
    {cornerHolesEdit}
    <HoleEditor key={editingId} feature={editingFeature} onDraft={onDraft} onConfirm={onConfirm} onCancel={onCancel} hint={previewHint} fix={holeFix()} linked={holeLinked} inject={handleInject}
      threads={{
        loadStandards: () => controller.threadStandards(), loadSizes: (std) => controller.threadSizes(std), wallLength: holeWallLength,
        entryModeled: holeEntry?.modeled, modeledMs: loadThreadPrefs().modeledMs ?? null, warning: holeEntry?.id ? store.featureWarnings.value[holeEntry.id] ?? null : null,
      }} />
    </>
  ) : (
    <FeatureEditor
      compact={phone}
      headExtra={editingFeature?.type ? <HelpButton topic={'feature:' + String(editingFeature.type)} /> : null}
      feature={(editingFeature as { draftNew?: boolean } | null)?.draftNew ? (({ suppressed: _s, ...rest }) => rest)(editingFeature as unknown as Record<string, unknown>) as never : editingFeature}
      onDraft={onDraft}
      onConfirm={onConfirm}
      onCancel={onCancel}
      onPickRequest={(path) => {
        if (LIST_PATHS.has(path)) {   // edge and face lists: add the selection now, then each pick adds or takes out until Done
          if (pickingPath === path) { setPickingPath(null); return; }
          const id = editingId, sel = store.selection.value, shown = controller.shownEdges();
          setPickingPath(path);
          pickQueueRef.current = pickQueueRef.current.then(async () => {
            const r = await controller.pickIntoList(id, path, () => fieldNow(id, path), () => [], sel, tangentChainOn(), true, shown).catch(() => null);
            if (r && editingIdRef.current === id) { draftRef.current = { ...draftRef.current, [path]: r.value }; setPicked({ path, value: r.value }); }
          });
          return;
        }
        if (path === 'span') { flangeActions.current?.pickSpan(); return; }   // the two points that bound a partial edge flange
        if (path === 'corners') {   // corners are vertices: switch the view to vertex picking and let each click add one
          if (pickingPath === path) { setPickingPath(null); return; }
          cornerSelRef.current = []; store.select([]); store.mode.value = 'vertex'; setPickingPath(path);
          return;
        }
        setPickingPath(path); store.select([]);
      }}
      pickingPath={pickingPath}
      picked={picked}
      inject={handleInject}
      key={`${editingId}:${String(editingFeature?.type)}`}
      options={(a) => optionsFor(a, doc, thinActions)}
      featureName={(id) => { const f = (doc?.features ?? []).find((x) => x.id === id); return f ? featureLabel(doc as never, f as never) : undefined; }}
      onChipHover={(r) => lightRef(r)}
      onRefHover={(_path, r) => lightRef(r)}
      refBroken={(_path, r) => { const l = refLight(r, refWorld()); return l.kind === 'none' && l.broken; }}
      edgeRuns={editingFeature?.type === 'fillet' || editingFeature?.type === 'chamfer' ? (edges) => edgeRuns(edges, beforeRef.current?.id === editingId ? beforeRef.current.edges : null, tangentChainOn()) : undefined}
      hint={openCard ? null : previewHint}
      problems={editorProblems}
      checking={previewIsChecking}
      openProblems={problemPoke}
      hintTone={previewHint && neutralHint(previewHint) ? 'neutral' : undefined}
      diag={previewDiag ? <DiagnosticsCard diagnosis={previewDiag.d} variant="editor" onSelect={selectFailed} onCancel={onCancel} {...diagFixes()} /> : null}
      okBlocked={previewDiag?.fresh.length ? t('diag.okBlocked') : null}
      shapes={editShapes}
      extra={isNewHelixNow() ? (() => {
        const eff = { ...(editingFeature ?? {}), ...draft } as Record<string, unknown>;
        const circ = helixCircle(eff.sketch);
        const shape = circ ? helixShape(eff, circ.r) : null;
        return <HelixWirePanel options={hwOpts} shape={shape} defaultDiameter={shape ? defaultWireDiameter(shape.pitch, shape.radius) : null} onChange={setHw} />;
      })() : editingFeature?.type === 'insertPart' && (editingFeature as { part?: unknown }).part && !(editingFeature as { draftNew?: boolean }).draftNew ? (
        <div class="fedit-extra">
          <button type="button" class="btn primary" data-action="edit-part-features" onClick={() => { const id = String(editingId); onCancel(); editComponent(id); }}>{t('asm.part.editPartBtn')}</button>
          <small>{t('asm.part.editPartHint', { name: String((editingFeature as { name?: string }).name ?? '') })}</small>
        </div>
      ) : null}
      onShapeHover={(id) => {
        const ef = editingFeature as { sketch?: string } | null;
        const sk = ef?.sketch ? doc?.features.find((f) => f.id === ef.sketch) : null;
        const shape = id && sk ? sketchShapes(sk as never).find((s) => s.id === id) : null;
        app.viewport?.highlightSketchEntities(shape ? ef!.sketch! : null, shape?.entityIds ?? []);
      }}
    />
  );
  const materialEditor = editingMaterial && doc ? (
    <MaterialEditor key="material" current={doc.material} useColour={useMatColour} onApply={applyMaterial} onCancel={closeMaterial}
      loadVolume={async () => { const m = controller.hasSolid() ? await controller.massProps() : null; return typeof m?.volume === 'number' ? m.volume : null; }} />
  ) : null;
  const editorRaw = materialEditor ?? featureEditor;
  const editor = editorRaw ? <PanelBoundary name="editor" resetKey={editingId}>{editorRaw}</PanelBoundary> : editorRaw;
  const editingNow = (editingId && !editorGone && editingFeature) || editingMaterial || propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || caseWiz || pluginWiz || trayWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || (meshWiz && meshRec) || meshSolid.open;
  // On a desktop screen the editor of a feature (and the wizards) floats over the viewport as a card; the left panel keeps the tree. A phone and a narrow tablet keep one docked panel.
  const editorCard = !phone && !narrowTablet.value;
  const previewNodes = controller.previewTree();
  const leftBody = !doc ? <div class="empty">{t('app.left.empty')}</div>
    : editingNow && !editorCard ? editor : (
      <>
        {previewNodes ? <PreviewTree nodes={previewNodes} hiddenIds={hid.ids} onHover={setTreeHover} onShowAll={() => lookStore.showAll()}
          onSetHidden={(ids, hide) => { const h = lookStore.hidden.value; lookStore.hidden.value = { ...h, ids: hide ? [...new Set([...h.ids, ...ids])] : h.ids.filter((x) => !ids.includes(x)) }; }} /> : null}
        {tree}
      </>
    );
  const catalog = useCatalog({
    controller, viewport: () => app.viewport, notify: (text, level) => store.notify(text, level),
    placed: () => redraw((n) => n + 1),
    upAxis: () => navPrefs.upAxis,
    library: libraryRegistry(),
    hide: (ids) => { const h = lookStore.hidden.value; lookStore.hidden.value = { ...h, ids: [...new Set([...h.ids, ...ids])] }; },
  });
  // External parts libraries: Insert is one document patch (one undo step); the provenance goes in the document's `sources` field
  const thumbRenderer = useMemo(() => makeThumbRenderer(controller), []);
  const libraryActions: LibraryActions = {
    insert: async (data, lib) => {
      catalog.disarm();   // Insert puts the part in now: the click-to-place mode armed by clicking its card is over
      const r = await insertPart(controller, lib, data);
      if (!r.ok) { store.notify(t('library.insert.failed', { title: data.part.title, reason: r.errors.map((e) => `${e.feature}: ${e.code}`).join('; ') }), 'error'); return false; }
      if (r.meshes) refreshMeshes();   // the part's reference meshes came along
      redraw((n) => n + 1);
      store.notify(t('library.inserted', { title: data.part.title, licence: data.licence ?? t('library.licence.unknown') }), 'success');
      return true;
    },
    openNew: (data, lib) => guarded(async () => { await load(openText(lib, data), { file: null }); }),
    download: (data) => { void platform.saveFile(downloadName(data), new TextDecoder().decode(data.bytes), 'application/json'); },
    sources: () => liveSources(doc),
  };
  const catalogPanel = <CatalogPanel hasDoc={!!doc} hasSolid={controller.hasSolid()} onItemDown={catalog.onItemDown} onItemKey={catalog.onItemKey} upAxis={navPrefs.upAxis} onPropeller={openPropeller} onKnurl={openKnurl} onScrew={openScrew} onWasher={openWasher} onNut={() => openFastener('nut')} onStandoff={() => openFastener('standoff')} onInsert={() => openFastener('insert')} onCase={openCase} onTray={openTray} onSpring={openSpring} onBearing={openBearing} library={{ registry: libraryRegistry(), actions: libraryActions, notify: (text, level) => store.notify(text, level), renderThumb: thumbRenderer }} />;
  /** A short fingerprint of the feature list, kept with the script so a later variable edit can tell the model is still exactly what the script built. */
  const featureSig = (features: unknown): string => { const j = JSON.stringify(features ?? []); let h = 5381; for (let i = 0; i < j.length; i++) h = ((h * 33) ^ j.charCodeAt(i)) >>> 0; return h.toString(36) + ':' + j.length; };
  /** After a Variables-tab edit: a document made by a script is rebuilt from that script with the edited values, if nothing was changed by hand since. */
  const rerunScriptForVariables = async (): Promise<void> => {
    const d = controller.document() as unknown as { script?: string; scriptSig?: string; name?: string; features?: unknown[]; variables?: Array<{ name: string; expr: string }> } | null;
    const code = d?.script;
    if (!d || typeof code !== 'string' || !code) return;
    const declared = new Set(evaluateScript(code).state.varDefs.map((v) => v.name));
    if (!declared.size) return;   // this script has no variables to follow
    if (d.scriptSig !== featureSig(d.features)) { store.notify(t('script.varsStale'), 'warn'); return; }
    if (readCosmeticKnurls((d as unknown as Record<string, unknown>).cosmeticKnurls).length) { store.notify(t('script.varsKnurl'), 'warn'); return; }   // a display record is not a feature: the signature does not see it, and the rebuilt document has none
    const all = d.variables ?? [];
    const vars = Object.fromEntries(all.filter((v) => declared.has(v.name)).map((v) => [v.name, v.expr]));
    const extras = all.filter((v) => !declared.has(v.name));   // variables added by hand are kept
    store.busy.value = true; app.scriptRunning = true;
    try {
      // The runner opens the empty part and then adds the whole list in one edit; here the finished part is opened in ONE load instead,
      // so the screen never shows the empty part while the big rebuild runs.
      let shell: Record<string, unknown> | null = null;
      let opened = false;
      const openWhole = async (features: unknown[]): Promise<void> => {
        opened = true;
        const top = features.reduce<number>((m, f) => Math.max(m, Number(/^F(\d+)$/.exec(String((f as { id?: string }).id))?.[1] ?? 0)), 0);
        await load(JSON.stringify({ ...emptyPart(d.name ?? 'Part'), ...shell, name: d.name, features, seq: top + 1 }));
      };
      const host = { ...scriptHostFor(async (dd) => { shell = dd; }), edit: async (ops: Array<{ feature: unknown }>) => { await openWhole(ops.map((o) => o.feature)); return { ok: true } as never; } };
      const r = await runScript(code, host as never, extras.length ? { variables: extras } : {}, { vars });
      if (r.errors.length) { store.notify(r.errors[0].message, 'error'); return; }
      if (!opened && shell) await openWhole([]);
      controller.setDocExtra('script', code);
      controller.setDocExtra('scriptSig', featureSig(controller.document()?.features));
      store.notify(t('script.rebuilt'), 'success');
      setLeftTab('Variables');   // the load put the panel back on the feature tree: stay where the edit was made
    } finally { store.busy.value = false; app.scriptRunning = false; }
  };
  const variablesPanel = <VariablesPanel doc={doc} onApply={async (patch, reason) => { const r = await controller.applyDocPatch(patch, reason); if (r.ok && patch.variables) await rerunScriptForVariables(); const open = r.ok && patch.variables ? controller.sketchDraft() : null; if (open) await controller.applySketchDraft({ ...open }); /* an open sketch re-solves its linked dimensions now, not only after it is finished */ redraw((n) => n + 1); return r; }} />;
  // Bodies: view state kept in the document (no feature, no undo step); the viewport is told at once
  const setBodyField = (key: 'appearance' | 'bodyNames' | 'view', value: unknown | null): void => {
    controller.setDocExtra(key, value && typeof value === 'object' && Object.keys(value).length ? value : null);
    app.viewport?.setBodyView(bodyViewNow());
    redraw((n) => n + 1);
  };
  /** A body as an edit names it: by the name the document gives it, or by one of its faces. */
  const targetOf = (r: BodyRow): BodyTarget => ({ ...(r.docName ? { docName: r.docName } : {}), face: [...r.faces].sort()[0] });
  const editBodies = (ops: EditOp[]): void => {
    void timed(() => controller.commit(ops, 'bodies')).then((r) => {
      if (!r.ok) { const e = (r.errors?.[0] ?? null) as unknown; const code = Array.isArray(e) ? (e[1] as { code?: string } | undefined)?.code : (e as { code?: string } | null)?.code; const reason = code ? t('diag.reason.' + code) : ''; store.notify(t('bodies.failed', { why: reason && reason !== 'diag.reason.' + code ? reason : code ?? '' }), 'error'); }
      store.select([]);
      redraw((n) => n + 1);
    });
  };
  const setHiddenBodies = (keys: string[]): void => setBodyField('view', mergeViewField((controller.document() as unknown as { view?: unknown } | null)?.view, { hiddenBodies: keys }));
  Object.assign(viewsLate.current, { setBodyField, setHiddenBodies });
  // a view-only import has no features: the tree lists its bodies instead (name, solid or surface, faces), with the same eye, select and isolate as the Bodies tab
  const viewOnlyImp = !!doc && doc.features.length === 0 && controller.hasImportedBody() && !controller.previewTree();
  const bodyRows = leftTab === 'Bodies' || (leftTab === 'Features' && viewOnlyImp) ? bodyRowsFor(true, { committed: true }) : [];
  const bodyFields = readBodyFields(doc);
  const bodiesPanel = <BodiesPanel rows={bodyRows} kindLine={viewOnlyImp} library={{ enabled: online.value.enabled, onEnable: () => setOnlineEnabled(true), list: () => onlineLibrary.list('wood') }}
    madeBy={(o) => { const f = (controller.document()?.features ?? []).find((x) => x.id === o.split('@')[0]) as { name?: string; type?: string } | undefined; return f ? f.name || f.type || o : null; }}
    selected={[...new Set(store.selection.value.map((n) => rowOfName(bodyRows, n)?.key).filter((k): k is string => !!k))]}
    onSelect={(key, add) => store.select([key], add)}
    onToggleHidden={(key) => setHiddenBodies(setHidden(bodyFields, key, !bodyRows.find((r) => r.key === key)?.hidden, bodyRows))}
    onSolo={(key) => {   // isolate also hides the other components, in the same click; Show All brings both back
      const d = controller.document();
      const ins = d ? insertIds(d as never) : new Set<string>();
      const r = soloAll(bodyRows, key, [...ins], (row) => componentOfName(row.faces[0] ?? '', ins), asmState.hidden.value);
      asmState.hidden.value = r.components;
      setHiddenBodies(r.bodies);
    }}
    onShowAll={() => { asmState.hidden.value = []; setHiddenBodies(showAll()); }}
    isolated={app.isolateKeep ? app.isolateKeep.filter((k) => bodyRows.some((r) => r.key === k)).length : 0}
    onIsolate={() => {
      const keys = store.selection.value.map((n) => rowOfName(bodyRows, n)?.key).filter((k): k is string => !!k);
      if (!keys.length) { store.notify(t('bodies.isolate.none'), 'info'); return; }
      app.isolateKeep = [...new Set(keys)]; app.viewport?.setBodyView(bodyViewNow()); app.viewport?.setHighlight(hlNames()); redraw((n) => n + 1);
    }}
    onExitIsolate={() => { app.isolateKeep = null; app.viewport?.setBodyView(bodyViewNow()); app.viewport?.setHighlight(hlNames()); redraw((n) => n + 1); }}
    onHideOthers={() => setHiddenBodies(hideOthers(bodyRows, store.selection.value.map((n) => rowOfName(bodyRows, n)?.key).filter((k): k is string => !!k)))}
    onRename={(key, name) => {
      const row = bodyRows.find((r) => r.key === key);
      if (!row?.docName) { setBodyField('bodyNames', withName(bodyFields, key, name)); return; }
      // a body the document names is renamed in the document, in every feature that refers to it
      const ops = renameBodyOps((controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>, row.docName, name);
      if (!ops) { if (name.trim() && name.trim() !== row.docName) store.notify(t('bodies.nameTaken', { name: name.trim() }), 'error'); return; }
      if (bodyFields.bodyNames?.[key]) setBodyField('bodyNames', withName(bodyFields, key, ''));
      editBodies(ops);
    }}
    onCopy={(key) => { const r = bodyRows.find((x) => x.key === key); if (!r) return; const used = usedBodyNames((controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>, controller.lumps.flatMap((l) => (l.name ? [l.name] : []))); editBodies(copyBodyOps(targetOf(r), freeBodyName(used, r.named ? r.name : r.name))); }}
    onRemove={(keys) => { const ts = keys.flatMap((k) => { const r = bodyRows.find((x) => x.key === k); return r ? [targetOf(r)] : []; }); if (ts.length) editBodies(removeBodyOps(ts)); }}
    onCombine={(op, keys) => { const ts = keys.flatMap((k) => { const r = bodyRows.find((x) => x.key === k); return r ? [targetOf(r)] : []; }); if (ts.length >= 2) editBodies(combineBodyOps(op as CombineOp, ts[0], ts.slice(1), false, op === 'divide' ? freeBodyName(usedBodyNames((controller.document()?.features ?? []) as unknown as Array<Record<string, unknown>>, controller.lumps.flatMap((l) => (l.name ? [l.name] : []))), 'Divided') : undefined)); }}
    onLook={(key, patch) => {
      // a change to a selected body goes to every selected body; to an unselected one, to it alone
      const sel = new Set(store.selection.value.map((n) => rowOfName(bodyRows, n)?.key).filter((k): k is string => !!k));
      const rows = bodyRows.filter((r) => (sel.has(key) ? sel.has(r.key) : r.key === key));
      if (rows.length) setBodyField('appearance', withLooks(bodyFields, rows, patch as Partial<Record<keyof BodyLookSpec, never>>));
    }} />;
  const showVariables = () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Variables'); };
  const showChat = () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Chat'); };
  const showScript = () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Script'); };
  /** The tab the last Run of the Script panel built into: Run again updates that part instead of opening another tab. */
  const scriptTab = useRef<number | null>(null);
  const scriptReport = useRef<{ errors: import('@kit/script').ScriptError[]; checks: import('@kit/script').ScriptCheck[]; ran: number | null } | undefined>(undefined);
  /** A Python CAD program (Sand3D) run from the editor: the first run builds the part; a run after that applies only what changed against the last run (the kernel rebuilds from the first changed feature on). */
  const runPython = async (code: string): Promise<{ errors: import('@kit/script').ScriptError[]; features?: number }> => {
    const d = controller.document() as unknown as ({ features?: Feat[]; name?: string } & Record<string, unknown>) | null;
    const own = !!d && d.scriptLang === 'sand3d' && typeof d.script === 'string';   // this part came from a program: edit it in place
    const run = runPyCadLive(code, partNameOf(String(d?.name ?? 'program')), own ? (d!.features as Feat[]) : null);
    if (!run.ok) return { errors: run.errors };
    const part = run.part as Record<string, unknown>;
    const nFeat = (part.features as unknown[]).length;
    const extras = () => { for (const [k, v] of Object.entries(run.extras)) controller.setDocExtra(k, v as never); controller.setDocExtra('script', code); controller.setDocExtra('scriptLang', 'sand3d'); };
    (window as unknown as { __pycadLines?: Record<string, number> }).__pycadLines = run.result?.lines;
    if (!own || !run.diff) {
      store.busy.value = true;
      try { await load(JSON.stringify({ ...emptyPart(files.names.next()), ...part, name: part.name ?? files.names.next() }), {}); extras(); }
      finally { store.busy.value = false; }
      redraw((n) => n + 1);
      return { errors: [], features: nFeat };
    }
    if (run.diff.changed) {
      store.busy.value = true;
      let res;
      try { res = await controller.edit(run.diff.ops as unknown as EditOp[], 'script'); } finally { store.busy.value = false; }
      if (!res.ok) {
        const lines = run.result?.lines ?? {};
        const errs = (res.errors ?? []).map(([id, e]) => ({ line: lines[id] ?? 0, message: `${id}: ${e.code}`, feature: id }));
        return { errors: errs.length ? errs : [{ line: 0, message: res.schemaError ?? 'the kernel could not build the changed program' }] };
      }
    }
    extras();
    redraw((n) => n + 1);
    return { errors: [], features: nFeat };
  };
  const scriptPanel = <ScriptPanel initial={scriptReport.current} onReport={(r) => { scriptReport.current = r; }} saved={String((doc as unknown as { script?: string } | null)?.script ?? '')} name={doc?.name} mode={codeMode} onMode={setCodeMode} onRun={(code, run) => detectScriptLang(code) === 'sand3d' ? runPython(code) : detectScriptLang(code) === 'build123d' ? Promise.resolve({ errors: [{ line: 1, message: t('script.build123d') }] }) : new Promise((resolve) => {
    const build = async (inPlace: boolean) => {
      // while it runs: busy (the autosave waits), and the part that is open stays as it is until the finished list is opened in one step
      store.busy.value = true; app.scriptRunning = true;
      try {
        const loadOpts = inPlace ? { keep: true, keepView: true } : {};
        const r = await runScript(code, scriptHostFor((d) => load(JSON.stringify({ ...emptyPart(files.names.next()), ...d }), loadOpts)), {}, { ...run, ...(new URLSearchParams(location.search).has('legacyScript') ? { batched: false } : {}) });
        if (r.cancelled) { store.notify(t('script.cancelled')); resolve({ errors: [] }); return; }
        scriptTab.current = tabSet.activeId;
        scriptReport.current = { errors: r.errors, checks: r.checks ?? [], ran: r.errors.length ? null : r.ops.length };
        controller.setDocExtra('script', code);
        controller.setDocExtra('scriptSig', featureSig(controller.document()?.features));
        redraw((n) => n + 1);
        setLeftTab('Script');
        if (!r.errors.length) store.notify(t('script.done', { count: r.ops.length }), 'success');
        for (const w of r.warnings ?? []) store.notify(`${w.line ? `Line ${w.line}: ` : ''}${w.message}`, 'warn');
        resolve({ errors: r.errors, checks: r.checks ?? [], features: r.ops.length });
      } finally { store.busy.value = false; app.scriptRunning = false; }
    };
    void (async () => {
      const d = controller.document() as unknown as { script?: string; name?: string } | null;
      const last = scriptTab.current !== null && tabSet.get(scriptTab.current) ? scriptTab.current : null;
      let scriptPartName: string | null = null;
      if (d?.script && last !== tabSet.activeId) { try { scriptPartName = evaluateScript(code).state.parts.at(-1)?.name ?? null; } catch { /* the run reports the error */ } }
      if (d && runsInPlace({ activeTabId: tabSet.activeId, lastRunTabId: last, docScript: d.script, docName: d.name, scriptPartName })) {
        if (!(await settleSketch())) { resolve({ errors: [] }); return; }
        await build(true);
      } else guarded(() => build(false));   // another part: a NEW untitled part; the current one stays open in its tab
    })();
  })} />;
  const showCatalog = () => { if (!store.workspace.value.leftTabs) store.setWorkspace({ leftTabs: true }); revealLeft(); setLeftTab('Catalog'); };
  // after a catalog drop the new shape is the selection: its tree row and its size box
  useEffect(() => setShapeSelector((id) => { selectShapeFeature(id); }), []);
  const chatPanel = <ChatPanel session={chatSession} link={agentLink} />;
  const inspector = (
    <PanelBoundary name="inspector" resetKey={selectedId}>
      <Inspector feature={feature} warnings={selectedId ? (store.featureWarnings.value[selectedId]?.all ?? (store.featureWarnings.value[selectedId] ? [store.featureWarnings.value[selectedId]] : [])) : []} onSet={(path, value) => {
        clearTimeout(pending);
        pending = setTimeout(() => edit([{ op: 'set', id: selectedId!, path, value }]), 150);
      }} />
    </PanelBoundary>
  );
  const left = ws.leftPanel === 'hidden' && !phone ? null : (
    <div class={'tree-wrap ' + (phone ? 'sheeted' : ws.leftPanel) + (ws.leftTabs ? ' tabbed' : '')} {...(!phone && ws.leftPanel === 'floating' ? { 'data-ovr-reserve': 'left' } : {})}>
      {ws.leftTabs ? (
        <>
          <div class="ptabs">
            {(['Outliner', 'Features', 'Editor', 'Catalog', 'Variables', 'Script', 'Bodies', 'Chat', 'Render'] as const).filter((id) => !((phone || editorCard) && id === 'Editor')).map((id) => {   // on a phone the editor is the properties sheet
              const label = t('app.leftTab.' + id);
              const icon = { Outliner: 'feature-part', Features: 'add-extrude', Catalog: 'open-catalog', Editor: 'edit', Variables: 'open-variables', Script: 'open-script', Bodies: 'sel-body', Chat: 'chat', Render: 'photo-preview' }[id];
              const cmdId = { Catalog: 'open-catalog', Variables: 'open-variables', Script: 'open-script' }[id as string];
              const keys = cmdId ? commands.find((c) => c.id === cmdId)?.keys : undefined;
              const dot = id === 'Chat' && leftTab !== 'Chat' ? chatDot(agentLink.state.value) : null;   // the link's state stays visible while another tab is open
              return <Tip key={id} label={label} keys={keys} side="bottom"><button class="pt" data-testid={'left-tab-' + id} aria-selected={leftTab === id} aria-label={label} onClick={() => setLeftTab(id)}><Icon name={icon} size={18} />{dot ? <span class="pt-dot" data-state={dot} aria-hidden="true" /> : null}{leftTab === id ? <span class="pt-label">{label}</span> : null}</button></Tip>;
            })}
          </div>
          <div class="ptab-body">
          {leftTab === 'Outliner' ? outliner : leftTab === 'Features' ? (viewOnlyImp && bodyRows.length && !(editingNow && !editorCard) ? <><div class="bodies-hint" role="note">{t('bodies.viewOnly')}</div>{bodiesPanel}</> : phone ? (doc ? tree : leftBody) : leftBody)
            : leftTab === 'Catalog' ? catalogPanel
            : leftTab === 'Variables' ? variablesPanel
            : leftTab === 'Script' ? (codeMode === 'full' && !phone ? <div class="script-moved" style="padding:12px;display:flex;flex-direction:column;gap:8px"><div>{t('script.moved')}</div><button class="btn" onClick={() => setCodeMode('tab')}>{t('script.back')}</button></div> : scriptPanel)
            : leftTab === 'Bodies' ? bodiesPanel
            : leftTab === 'Chat' ? chatPanel
            : leftTab === 'Render' ? <RenderPanel />
            : editorCard ? outliner : narrowTablet.value && !editingNow && feature ? <div class="insp-wrap">{inspector}</div> : editor}   {/* one docked panel on a narrow tablet: the properties are the Editor tab */}
          </div>
        </>
      ) : leftBody}
    </div>
  );
  // the properties panel only exists while there is a feature to show: no empty column, nothing to close
  const rightMode = feature ? ws.rightPanel : 'off';
  const right = rightMode === 'off' ? null : <div class={'insp-wrap ' + rightMode}>{inspector}</div>;
  // phone: the editor while a feature (or material, or wizard) is being edited, else the properties of the selected feature
  const emptySheet = (key: string) => <div class="sheet-empty">{t(key)}</div>;
  const propsBody = !doc ? emptySheet('app.left.empty') : editingNow ? editor : feature ? <div class="insp-wrap">{inspector}</div> : emptySheet('app.sheet.props.empty');
  const wasEditing = useRef(false);
  useEffect(() => {   // an editor that starts opens the properties sheet; when it ends, so does the sheet it filled
    if (!phone) return;
    if (editingNow) {
      setSheet('props');
      if (!wasEditing.current) setSheetSnap('half');   // a third of the screen: the model stays in view and the first few values show
      // the first number (Depth ...) is what is usually edited: bring it into the sheet's small window
      setTimeout(() => document.querySelector('.sheet .fedit-fld .expr-field input')?.scrollIntoView?.({ block: 'nearest' }), 300);
    } else if (wasEditing.current) setSheet((cur) => (cur === 'props' ? null : cur));
    wasEditing.current = !!editingNow;
  }, [phone, !!editingNow]);

  // reference planes: all three for an empty part, otherwise the one chosen or hovered in the tree
  const planeIds = viewPlaneIds();
  // the Start here card: only on an open document with nothing in the viewport (startContent.ts lists every source); the X dismisses it for this tab
  const startSources = {
    doc, meshes: doc ? meshesOf(doc).length : 0, hasSolid: controller.hasSolid(), hasImportedBody: controller.hasImportedBody(), sketching: !!sketching,
    panelOpen: !!(editingId || propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || caseWiz || pluginWiz || trayWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || meshWiz || meshSolid.open || meshDlg || meshPick || kindDlg),
    drawingOpen,
  };
  const startDismissedNow = isStartDismissed(tabSet.activeId);
  const emptyPart1 = showStartCard(startSources, startDismissedNow);   // also lights the three planes as pick targets
  const refPlane = (id: string | null) => (isPlaneId(id) ? id : null);
  const catPlane = catalogPlane.value, catActive = catalogActive.value;   // a catalog drag shows the planes as drop targets and lights the one under the pointer
  useEffect(() => {
    app.viewport?.setRefPlanes(
      emptyPart1 || catActive || planePick ? [...planeIds] : [],
      sketching ? null : catPlane ?? refPlane(refHover) ?? refPlane(refSel),
      Object.fromEntries(PLANE_IDS.map((id) => [id, planeName(id) + ' (' + planeTag(id) + ')'])) as Record<PlaneId, string>,
    );
  }, [emptyPart1, sketching, refHover, refSel, !!doc, catPlane, catActive, planePick, navPrefs.upAxis]);
  useEffect(() => { app.viewport?.setRefPlanePick(planePick); return () => app.viewport?.setRefPlanePick(false); }, [planePick]);
  useEffect(() => {   // Escape gives up picking a plane
    if (!planePick) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPlanePick(false); holeSketchRef.current = false; redefinePlaneRef.current = null; } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [planePick]);
  const pickedFace = planePick ? selectedFace() : null;
  useEffect(() => { if (pickedFace) startNewSketch({ kind: 'face', id: pickedFace }); }, [pickedFace]);   // a flat face clicked while picking starts the sketch on it
  useEffect(() => { if (!controller.document()) void (async () => { app.viewport?.requestFit(); await controller.load(blankPart(files.names.next())); markClean(); redraw((n) => n + 1); })(); }, []);
  useEffect(() => installDismissGuard(), []);   // the click that closes a menu must not also start a sketch point
  // autosave: a changed part is written 400 ms after the last change, and at once when the page is hidden
  const autoPayload = (includeClean = false) => {
    // every changed part (a tab opened from an assembly is not one: it is written back or dropped), as one stored session
    const omitted: string[] = [];
    let used = 0;
    const parts = tabSet.tabs.filter((tb) => !tb.parent && (tabDirty(tb) || (includeClean && !(tb.id === tabSet.activeId ? files.snapshot().fileName : tb.file.fileName)))).flatMap((tb) => {
      const d = tb.controller.document();
      if (!d) return [];
      const name = (tb.id === tabSet.activeId ? files.partName : tb.file.partName) ?? d.name;
      // imported meshes and STEP text go in packed (files/assets.ts); meshes past the browser storage budget are left out and said once
      const packed = packDocCached(d, Math.max(0, AUTOSAVE_ASSET_BUDGET - used));
      omitted.push(...packed.omitted);
      const sz = assetSize(packed.doc); used += sz.meshes + sz.blobs;
      return [{ name, doc: name !== d.name ? { ...packed.doc, name } : packed.doc, active: tb.id === tabSet.activeId, whole: d }];
    });
    if (!parts.length) return null;
    for (const x of parts) void snapshots.note(packDocCached(x.whole).doc as PartDoc, x.name, 'auto');
    const stored = parts.map(({ whole: _w, ...rest }) => rest);
    if (stored.length === 1) {
      const only = stored[0];
      // the stored copy is about to be replaced by a part with far fewer features: keep the stored one first
      const prev = readAutosave(browserKV(), slotKey(tabId));
      if (prev && !isTabs(prev.doc) && featureCount(prev.doc) >= 4 && (only.doc as PartDoc).features.length < featureCount(prev.doc) / 2) void snapshots.note(prev.doc, prev.name, 'drop');
      return { name: only.name, doc: only.doc, omitted };
    }
    return { name: stored.map((x) => x.name).join(', '), doc: { format: 'cad-tabs', tabs: stored } satisfies AutosaveTabs, omitted };
  };
  const cleanRewrite = useRef<string | null>(null);   // the state of the clean part whose recovery copy was already rewritten: once per state, not once per render
  useEffect(() => {
    if (anyDirty()) { cleanRewrite.current = null; autosaver.schedule(autoPayload, (controller.document()?.features.length ?? 0) > 200 ? 5000 : undefined); return; }
    // Undo (or Redo) brought the part back to its clean state after a copy was written: a saved file needs no copy, a part that was only restored does, and it must be the part as it is now
    if (autosaver.wrote()) {
      if (files.snapshot().fileName) autosaver.clear();
      else { const key = tabSet.activeId + ':' + controller.history().length + ':' + (controller.document()?.features.length ?? 0); if (cleanRewrite.current !== key) { cleanRewrite.current = key; autosaver.schedule(() => autoPayload(true)); } }
    }
  });
  useEffect(() => {
    const hide = () => { if (anyDirty()) autosaver.flush(autoPayload); };
    const gone = () => { hide(); dropBeat(browserKV(), tabId); };   // this tab's slot is free to offer at once
    const back = () => touchBeat(browserKV(), tabId);               // restored from the back/forward cache
    const beat = setInterval(back, BEAT_EVERY);
    addEventListener('pagehide', gone); addEventListener('pageshow', back);
    const vis = () => { if (document.visibilityState === 'hidden') hide(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(beat); removeEventListener('pagehide', gone); removeEventListener('pageshow', back); document.removeEventListener('visibilitychange', vis); };
  }, []);
  // drag and drop of files onto the window
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => { if (!dragHasFiles(e.dataTransfer)) return; e.preventDefault(); depth++; setDragging(true); };
    const over = (e: DragEvent) => { if (dragHasFiles(e.dataTransfer)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (!dragHasFiles(e.dataTransfer)) return; depth = Math.max(0, depth - 1); if (depth === 0) setDragging(false); };
    const drop = (e: DragEvent) => { if (!dragHasFiles(e.dataTransfer)) return; e.preventDefault(); depth = 0; setDragging(false); dropFilesRef.current(Array.from(e.dataTransfer?.files ?? [])); };
    addEventListener('dragenter', enter); addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop);
    // an installed PWA opened with a .ckpart (the manifest's file_handlers): the same path as a dropped file
    const lq = (window as unknown as { launchQueue?: { setConsumer(f: (p: { files: { getFile(): Promise<File> }[] }) => void): void } }).launchQueue;
    if (lq) lq.setConsumer((p) => { if (p.files.length) void Promise.all(p.files.map((h) => h.getFile())).then((fs) => dropFilesRef.current(fs)); });
    // automation on a loopback page: window.ckOpenFile(blob, name) and ?open=<url> (openHook.ts); never on a published page
    installOpenHook({ loc: location, open: (fs) => dropFilesRef.current(fs), fetch: (u) => fetch(u), replaceUrl: (u) => history.replaceState(null, '', u), target: window as never, onError: (m) => store.notify(t('io.openUrlFailed', { message: m }), 'warn') });
    return () => { removeEventListener('dragenter', enter); removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop); };
  }, []);
  const [autoUpdate, setAutoUpdate] = useState(loadAutoUpdate);
  const changeAutoUpdate = (v: boolean) => { setAutoUpdate(v); saveAutoUpdate(v); };
  // "Updated to <version>" after a reload for an update (the note was left in sessionStorage by the page that reloaded)
  useEffect(() => { const u = takeUpdated(); if (u) store.notify(u.version ? t('app.update.done', { version: u.version }) : t('app.update.done.generic')); }, []);
  // anything the user is in the middle of: an edit, a sketch, a wizard or panel, a dialog, or a touch since the app came to the foreground
  const busyRef = useRef(false);
  busyRef.current = !!(editingId || sketching || propWiz || impWiz || knurlWiz || screwWiz || washerWiz || springWiz || caseWiz || pluginWiz || fastenWiz || fastenerWiz || bearingWiz || bikeWiz || frameWiz || sk3dWiz || meshWiz || meshSolid.open || meshDlg || guard || settings);
  const touched = useRef(false);
  useEffect(() => {
    const mark = () => { touched.current = true; };
    const opts = { capture: true, passive: true } as const;
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, mark, opts);
    const vis = () => { if (document.visibilityState === 'visible') touched.current = false; };
    document.addEventListener('visibilitychange', vis);
    return () => { for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) removeEventListener(ev, mark, opts); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => {
    if (!shouldWatch(location)) return;   // localhost, a dev server, the desktop app (its installer updates it)
    let reloading = false;
    const w = watchForUpdate({
      current: runningBundle(),
      fetchHtml: async () => (await fetch(location.origin + location.pathname, { cache: 'no-store' })).text(),
      getVersion: () => fetchVersion((u, i) => fetch(u, i), document.baseURI),
      onStale: setUpdate,
      onResume: updateServiceWorker,
      onForeground: ({ hiddenMs, result }) => {
        if (reloading || result.state !== 'newer') return;
        const dialogOpen = !!document.querySelector('dialog[open], [role="dialog"]');
        const act = decideUpdate({ stale: true, dirty: anyDirtyRef.current(), editing: busyRef.current || touched.current || dialogOpen, hiddenMs, autoOn: loadAutoUpdate() });
        if (act !== 'reload') return;
        reloading = true;
        rememberUpdated(result.version);
        location.reload();
      } });
    updateWatch.current = w;
    return () => { w.stop(); updateWatch.current = null; };
  }, []);
  useEffect(() => {
    if (runsInstalled()) return;
    return watchInstall({ onAvailable: (ev) => setInstallEv(ev), onInstalled: () => setInstallEv(null) });
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (shouldWarnOnUnload(anyDirty(), location.search)) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);

  // the contextual ribbon: a sketch replaces the tabs by the Sketch tab; an open feature editor greys the model commands; an assembly opens on its tab
  const fileIds = new Set(commands.filter((c) => isFileCommand(c.id)).map((c) => c.id));
  const ribbonCommands = editingId ? commands.map((c) => (idleDuringEdit(c.id) ? { ...c, enabled: () => false } : c)) : commands;
  const installedGens = pluginRegistry.generators().filter((g) => !g.plugin.builtin);
  const baseLayout = withPluginSlots(withGearIds(RIBBON_LAYOUT, installedGens.map((g) => pluginCommandId(g.plugin.manifest.id, g.decl.id))), installedGens.filter((g) => g.decl.slots?.length).map((g) => ({ plugin: g.plugin.manifest.name, id: pluginCommandId(g.plugin.manifest.id, g.decl.id), slots: g.decl.slots! })));
  const ribbonLayout = sketching
    ? { ...baseLayout, [SKETCH_TAB]: sketchRibbonGroups({ active: sketchToolId, onPick: selectTool, labels: phone || ws.toolLabels !== 'icons', ...(sketchControls ? { controls: sketchControls } : {}) }).filter((g) => !(phone && g.id === 'Finish')) }   // a phone names its tools, and its action bar carries OK and Cancel
    : baseLayout;
  const kindRef = useRef<DocKind | null>(null);
  const kindNow = docKindOf(doc as never);
  useEffect(() => {
    const next = tabForKindChange(kindRef.current, kindNow, tab);
    kindRef.current = kindNow;
    if (next !== tab) setTab(next);
  }, [kindNow]);
  // a part that gets its first sheet metal plate opens on the Sheet tab; one that loses it leaves that tab
  const sheetRef = useRef<boolean | null>(null);
  useEffect(() => {
    const next = tabForSheetChange(sheetRef.current, sheetUi.isSheet, tab);
    sheetRef.current = sheetUi.isSheet;
    if (next !== tab && kindNow === 'part') setTab(next);
  }, [sheetUi.isSheet]);
  // Every action of the sketch bar and every sketch tool is also a command in the F search while a sketch is open (not on the ribbon: the bar and the Sketch tab carry them there)
  const sketchSetShow = (k: 'dimensions' | 'relations') => { const next = { ...sketchPrefs, show: { ...sketchPrefs.show, [k]: !sketchPrefs.show[k] } }; setSketchPrefs(next); saveSketchPrefs(next); };
  const sketchCommands: Command[] = sketching ? [
    { id: 'sketch-ok', label: t('app.sketch.confirm'), tab: 'Sketch', group: 'Finish', run: () => void confirmSketch() },
    { id: 'sketch-cancel', label: t('app.sketch.cancel'), tab: 'Sketch', group: 'Finish', run: () => void cancelSketch() },
    { id: 'sketch-redefine-plane', label: t('app.sketch.redefinePlane'), tip: t('app.sketch.redefinePlane.tip'), tab: 'Sketch', group: 'Sketch', run: () => sketching && startRedefinePlane(sketching.id) },
    { id: 'sketch-fully-define', label: t('app.sketch.fullyDefine'), tip: t('app.sketch.fullyDefine.tip'), tab: 'Sketch', group: 'Sketch', run: () => void fullyDefineNow() },
    { id: 'sketch-construction', label: t('app.sketch.constructionMode'), tip: t('app.sketch.constructionMode.tip'), tab: 'Sketch', group: 'Sketch', pressed: () => constructionMode, run: () => setConstructionMode(!constructionMode) },
    { id: 'sketch-show-freedom', label: t('app.sketch.free.button'), tip: t('app.sketch.free.button.tip'), tab: 'Sketch', group: 'Sketch', pressed: () => showFree, run: () => toggleFree() },
    { id: 'sketch-show-constraints', label: markMode === 'always' ? t('app.sketch.hideConstraints') : t('app.sketch.showConstraints'), tip: markMode === 'always' ? t('app.sketch.hideConstraints.tip') : t('app.sketch.showConstraints.tip'), tab: 'Sketch', group: 'Sketch', keys: 'Shift+C', pressed: () => markMode === 'always', run: () => toggleShowConstraints() },
    { id: 'sketch-report', label: t('app.sketch.report'), tip: t('app.sketch.report.tip'), tab: 'Sketch', group: 'Sketch', pressed: () => reportOpen, run: () => setReportOpen((v) => !v) },
    { id: 'sketch-look-normal', label: t('app.sketch.lookNormal'), tab: 'Sketch', group: 'Sketch', keys: 'N', run: () => lookNormal() },
    { id: 'sketch-show-dimensions', label: t('app.sketch.show.dimensions'), tab: 'Sketch', group: 'Sketch', pressed: () => sketchPrefs.show.dimensions, run: () => sketchSetShow('dimensions') },
    { id: 'sketch-show-relations', label: t('app.sketch.show.relations'), tab: 'Sketch', group: 'Sketch', pressed: () => sketchPrefs.show.relations, run: () => sketchSetShow('relations') },
    { id: 'sketch-select', label: t('app.sketch.select'), tab: 'Sketch', group: 'Sketch', run: () => selectTool(null) },
    ...sketchTools().map((x) => ({ id: 'sketch-tool-' + x.id, label: t('app.sketch.tool.' + x.id), ...(x.key ? { keys: x.key.toUpperCase() } : {}), tab: 'Sketch', group: t('app.sketch.group.' + x.group), run: () => selectTool(x.id) })),
  ] : [];
  applyKeymap(sketchCommands);
  sketchCommandsRef.current = sketchCommands;
  const drawerEl = () => (   // a function: the tabs are built only when the drawer or its sheet is open
    <Drawer active={drawerTab} onTab={setDrawerTab} onClose={toggleDrawer}
      tabs={[
        { id: 'history', label: t('app.drawer.history'), badge: entries.length, content: <HistoryLog entries={entries} here={records.length} filter={histFilter} onFilter={setHistFilter} onGoto={gotoStep} onSelectFeature={selectFailed} /> },
        { id: 'diagnostics', label: t('app.drawer.diagnostics'), badge: failures.length || (controller.rejection() ? 1 : 0) || warnEntries.length, bad: failures.length > 0 || !!controller.rejection(), content: <>{(() => {
          const dg = controller.diagnosis(); const rej = controller.rejection();
          if (dg.roots.length) return <DiagnosticsCard diagnosis={dg} onSelect={selectFailed} onUndo={records.length ? () => { void controller.undo().then(() => redraw((n) => n + 1)); } : undefined} />;
          if (rej) return <DiagnosticsCard diagnosis={rej.diagnosis} onSelect={selectFailed} note={t('diag.rejected')} />;
          return failures.length ? (
            <div>{failures.map((f) => <div key={f.id} class="issue"><b>{f.code ?? t('app.diagnostics.error')}</b> {t('app.diagnostics.on')} {f.id}<div class="why">{f.hint}</div><button class="btn" onClick={() => selectFailed(f.id)}>{t('app.diagnostics.show')}</button></div>)}</div>
          ) : warnEntries.length || infoEntries.length ? null : <div class="empty">{t('app.diagnostics.none')}</div>;
        })()}{warnEntries.length ? <h4 class="warn-head">{t('app.diagnostics.warnings', { n: warnEntries.length })}</h4> : null}{warnList.flatMap(([id, w]) => (w.all ?? [w]).filter((x) => x.code === 'importStepParts').map((x) => [id, x] as const)).map(([id, w]) => {
          // an import with parts that are not solids: "needs repair", the import report and Repair
          const parts = w.code === 'importStepParts' ? parseParts(w.params?.parts) : [];
          const repair = parts.length && needsRepair(parts) ? () => void repairImport(id) : null;
          return <div key={'w' + id} class="issue warn" data-warning={w.code}><b>{w.code}</b> {t('app.diagnostics.on')} {id}<div class="why">{parts.length ? t('import.needsRepair', { n: parts.filter((x) => x.outcome === 'surface').length }) + ' ' + importSummary(parts, t) : w.hint}</div><button class="btn" onClick={() => selectFailed(id)}>{t('app.diagnostics.show')}</button>{parts.length ? <button class="btn" onClick={() => setImportReport({ name: id, parts, viewOnly: false, repair: () => { setImportReport(null); repair?.(); } })}>{t('import.report.open')}</button> : null}{repair ? <button class="btn" title={t('import.report.repair.tip')} onClick={repair}>{t('import.report.repair')}</button> : null}</div>;
        })}<DiagnosticsWarnings entries={warnEntries.filter((e) => e.code !== 'importStepParts')} onSelect={selectFailed} /><DiagnosticsWarnings info entries={infoEntries} onSelect={selectFailed} /></> },
        { id: 'inspect', label: t('app.drawer.inspect'), content: <InspectPanel {...inspect.props} /> },
        { id: 'check', label: t('app.drawer.check'), badge: check.badge, bad: check.badge > 0, content: <CheckPanel {...check.props} /> },
        { id: 'console', label: t('app.drawer.console'), content: (
          <pre class="log">{[...(progress.value ? [`info  ${progressText(t, progress.value)}`] : []), ...store.notices.value.map((n) => `${n.level.padEnd(5)} ${n.text}`)].join('\n') || t('app.console.none')}</pre>
        ) },
      ]} />
  );
  const lay = layoutHandles(store, ws);
  const cmd = (id: string) => commands.find((c) => c.id === id);
  const toggleAlerts = () => setAlertsOpen((o) => !o);
  const fileItems = ['new-part', 'open', 'save', 'save-as', 'samples', ...EXPORT_KINDS.map((k) => `export-${k}`), 'print-plate', 'export-render', 'import-step', 'embed-geometry', 'recover-versions'].flatMap((id) => { const c = cmd(id); return c ? [commandToItem(c)] : []; });
  const docTabs = tabSet.tabs.map((tb): TabInfo => ({ id: tb.id, name: (tb.id === tabSet.activeId ? files.partName : tb.file.partName) ?? ((tb.id === tabSet.activeId ? files.fileName : tb.file.fileName) ? partNameOf((tb.id === tabSet.activeId ? files.fileName : tb.file.fileName)!) : null) ?? tb.controller.document()?.name ?? (tb.id === tabSet.activeId && (store.busy.value || importing.value) && (!importing.value || app.importTab === tb.id) ? t('app.opening') : t('app.noPart')), dirty: tabDirty(tb), active: tb.id === tabSet.activeId, busy: !!importing.value && app.importTab === tb.id }));
  const moreItems = [
    { id: 'search', icon: 'search', label: t('app.search'), keys: 'F', run: () => setPalette(true) },
    { id: 'mode-part', icon: 'feature-part', label: t('drawing.tab.part'), pressed: () => !drawingOpen, run: () => setDrawingOpen(false) },
    { id: 'mode-drawing', icon: 'export-dxf-views', label: t('drawing.tab.drawing'), enabled: () => !!doc, pressed: () => drawingOpen, run: () => setDrawingOpen(true) },
    { id: 'rename', icon: 'rename', label: t('cmd.rename'), enabled: () => !!doc, run: () => { if (doc) ti.topRename.begin(); } },
    ...(installEv ? [{ id: 'install', icon: 'save', label: t('app.install.action'), run: () => { const ev = installEv; setInstallEv(null); void ev.prompt().then(() => ev.userChoice).catch(() => { /* closed without choosing */ }); } }] : []),
    { id: 'alerts', icon: 'feature-generic', label: t('ui.alert.history'), enabled: () => store.alerts.history.value.length > 0, run: () => toggleAlerts() },
    ...(shouldWatch(location) ? [{ id: 'check-update', icon: 'feature-generic', label: t('app.update.check'), run: () => {
      const w = updateWatch.current;
      if (!w) return;
      void w.check(true).then((r) => store.notify(r.state === 'latest' ? t('app.update.latest', { version: appVersion.value ?? '' }) : r.state === 'newer' ? t('app.update.found') : t('app.update.unknown'), r.state === 'unknown' ? 'warn' : 'info'));
    } }] : []),
    { id: 'settings', icon: 'settings', label: t('app.settings.title'), run: () => setSettings(true) },
    ...(cmd('reset-layout') ? [commandToItem(cmd('reset-layout')!)] : []),
    // the published site's floating Licences and Documentation links are hidden on a phone (they printed over the bottom bar); they are here instead
    ...(document.getElementById('licences-link') ? [{ id: 'licences', icon: 'feature-generic', label: t('app.more.licences'), run: () => { window.open((document.getElementById('licences-link') as HTMLAnchorElement).href, '_blank', 'noopener'); } }] : []),
    ...(document.getElementById('docs-link') ? [{ id: 'docs', icon: 'feature-generic', label: t('app.more.docs'), run: () => { window.open((document.getElementById('docs-link') as HTMLAnchorElement).href, '_blank', 'noopener'); } }] : []),
  ];
  const phoneCats = visibleCategories(new Set(commands.map((c) => c.id)));
  const phoneBar = (
    <div class="topbar phone-bar">
      <Slot id="phone-file" variant="icon" side="bottom" menu icon="menu" title={t('app.phone.menu')} items={fileItems} />
      {ti.topRename.active && doc
        ? <InlineName class="doc-name" value={doc.name} onCommit={ti.topRename.commit} onCancel={ti.topRename.end} />
        : <DocSwitcher tabs={docTabs} title={files.partName ?? doc?.name ?? t('app.noPart')} dirty={isDirty()} open={docList} onOpen={setDocList}
            onSwitch={(id) => void switchTab(id)} onClose={(id) => void closeTab(id)}
            onNew={() => void (async () => { if (await addTab()) await load(JSON.stringify(blankPart(files.names.next())), { file: null }); })()} />}
      <Tip label={t('app.nav.tree')} side="bottom"><button class={'rb-btn tb-icon' + (sheet === 'tree' ? ' on' : '')} data-testid="phone-tree" aria-label={t('app.nav.tree')} aria-pressed={sheet === 'tree'} onClick={() => toggleSheet('tree')}><Icon name="folder" size={22} /></button></Tip>
      <Tip label={t('app.nav.props')} side="bottom"><button class={'rb-btn tb-icon' + (sheet === 'props' ? ' on' : '')} data-testid="phone-props" aria-label={t('app.nav.props')} aria-pressed={sheet === 'props'} onClick={() => toggleSheet('props')}><Icon name="edit" size={22} /></button></Tip>
      {failures.length || controller.rejection() || warnEntries.length ? (
        <Tip label={t('app.nav.diag')} side="bottom"><button class={'rb-btn tb-icon tb-diag' + (failures.length > 0 || controller.rejection() ? ' bad' : '')} data-testid="phone-diag" aria-label={t('app.nav.diag')} aria-pressed={sheet === 'diag'} onClick={() => toggleSheet('diag')}>
          <Icon name="drawer" size={22} /><span class="bn-badge">{failures.length || (controller.rejection() ? 1 : 0) || warnEntries.length}</span></button></Tip>
      ) : null}
      <Slot id="phone-more" variant="icon" side="bottom" menu icon="more" title={t('app.phone.more')} items={moreItems} />
      {update ? <UpdateNotice version={update.version} dirty={anyDirty()} onReload={() => reloadGuarded({ anyDirty, guard: (go) => guardedAll(go), reload: () => { rememberUpdated(update.version); location.reload(); } })} onLater={() => setUpdate(null)} /> : null}
    </div>
  );
  // the document tabs: in the top bar on a desktop (one row less of chrome), a row of their own on a tablet
  const tabsInTop = layout.value === 'desktop';
  const tabStrip = phone ? null : <TabStrip
    tabs={tabSet.tabs.map((tb): TabInfo => ({ id: tb.id, name: (tb.id === tabSet.activeId ? files.partName : tb.file.partName) ?? ((tb.id === tabSet.activeId ? files.fileName : tb.file.fileName) ? partNameOf((tb.id === tabSet.activeId ? files.fileName : tb.file.fileName)!) : null) ?? tb.controller.document()?.name ?? (tb.id === tabSet.activeId && (store.busy.value || importing.value) && (!importing.value || app.importTab === tb.id) ? t('app.opening') : t('app.noPart')), dirty: tabDirty(tb), active: tb.id === tabSet.activeId, busy: !!importing.value && app.importTab === tb.id }))}
    onSwitch={(id) => void switchTab(id)}
    onClose={(id) => void closeTab(id)}
    onMove={(id, to) => { tabSet.move(id, to); redraw((n) => n + 1); }}
    onRename={() => { if (doc) ti.topRename.begin(); }}
    onCloseOthers={(keep) => void (async () => { for (const tb of [...tabSet.tabs]) if (tb.id !== keep && !tabDirty(tb)) await closeTab(tb.id); })()}
    onNew={() => void (async () => { if (await addTab()) await load(JSON.stringify(blankPart(files.names.next())), { file: null }); })()}
  />;
  const problemsCtx = { problems: editorProblems, checking: previewIsChecking, openSignal: problemPoke, isNeutralHint: neutralHint };
  return (
    <VarsContext.Provider value={scopeOf(doc)}>
    <ProblemsContext.Provider value={problemsCtx}>
    <div id="app" style={layoutStyle(ws)} data-layout={layout.value} data-narrow={narrowTablet.value ? '1' : undefined} data-sketching={sketching ? '1' : undefined} data-tray={phone && tray ? '1' : undefined} data-ribbon={ws.ribbon} data-left={ws.leftPanel} data-code={codeMode !== 'tab' && !phone ? codeMode : undefined} data-right={rightMode} data-drawer={ws.drawerOpen} data-rail={ws.toolRail} data-lcol={ws.leftCollapsed} data-railmode={railKind} data-nav={sideHidden ? 'hidden' : 'open'}>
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
      <div id="vp" ref={host}>
        <PhotoPreview host={host} matColour={useMatColour} />
        {handles.menuEl}{ti.menu ? <ContextMenu x={ti.menu.x} y={ti.menu.y} items={ti.menu.items} onRun={ti.runMenu} onClose={ti.closeMenu} /> : null}{handles.fieldsEl}{tri.menuEl}{tri.dialogEl}{tri.statusEl}
        {ws.leftPanel === 'floating' ? left : null}
        {rightMode === 'floating' ? right : null}
        {lay.floating}
        {phone && editingFeature && !editorGone && !sketching ? <CmdHint name={t('feature.' + String(editingFeature.type), undefined, String(editingFeature.type))} picking={!!pickingPath} /> : null}
        {subdEdit.panel ? <div class="editor-card" data-testid="editor-card" style={{ left: editorCardLeft }}>{subdEdit.panel}</div> : null}
        {editorCard && editingNow ? <div class="editor-card" data-testid="editor-card" style={{ left: editorCardLeft }}>{editor}</div> : null}
        {!sketching ? <SelectionList selection={store.selection.value} model={controller.selModel()} onClear={() => store.select([])}
          onRemove={(n) => store.select(store.selection.value.filter((x) => x !== n))} onHover={(n) => app.viewport?.setHover(n, true)}
          onBodyName={bodyNameOf} onReveal={(n) => rev.show(n)} canReveal={(n) => rev.canShow(n)} hidden={!!pickingPath} /> : null}
        <AnalysisLegend legend={analysisStore.legend.value} />
        {fhOn && fhData && !sketching ? <FaceDots dots={fhData.dots} place={(d) => { const p = app.viewport?.projectToClient(d.at, d.normal); return p ? { x: p.x, y: p.y, show: p.facing } : null; }} subscribe={(fn) => app.viewport?.onFrame(fn) ?? (() => {})} onOpen={(face, x, y) => faceHistoryStore.show(face, x, y)} featureName={(f) => f} /> : null}
        {fhOpen && fhData && !sketching ? <FaceHistoryPopover face={fhOpen.face} entries={fhData.hist.get(fhOpen.face) ?? []} x={fhOpen.x} y={fhOpen.y} kindLabel={(ty) => t('feature.' + ty, undefined, ty)} onJump={(id) => startEditing(id)} onClose={() => faceHistoryStore.close()} /> : null}
        {netStore.on.value && !sketching ? <NetBar view={netStore.view.value} onReset={() => netStore.putBack()} onClose={() => netStore.close()} /> : null}
        {continuityStore.on.value && !sketching ? <ContinuityBar view={continuityStore.view.value} required={continuityStore.required.value} whole={continuityStore.whole.value} onRequired={(l) => { continuityStore.required.value = l; }} onWhole={(on) => { continuityStore.whole.value = on; }} onClose={() => continuityStore.close()} /> : null}
        <DisplayMenu projection={{ ortho, onChange: (o) => { if (o !== ortho) toggleProjection(); } }} groundGrid={{ spacing: groundSpacing, onSpacing: changeGroundSpacing }} display={store.display.value} onToggle={(l, on) => store.setDisplay(l, on)} {...(sketching ? { sketch: { show: sketchPrefs.show, onToggle: (k, on) => updatePrefs({ show: { ...sketchPrefs.show, [k]: on } }), dimDisplay: sketchPrefs.dimDisplay, onDimDisplay: (v) => updatePrefs({ dimDisplay: v }), typedAngleDims: sketchPrefs.typedAngleDims, rightAngleSquare: sketchPrefs.rightAngleSquare, onFlag: (k, on) => updatePrefs({ [k]: on }) } } : {})} analysis={{ opts: an, onChange: (patch) => analysisStore.set(patch) }} look={{
          style: lk.style, ghostOpacity: lk.ghostOpacity, light: lk.light, background: lk.background, intensity: lk.intensity, reflections: lk.reflections, edgeWidth: lk.edgeWidth, silhouette: lk.silhouette, appearance: selComp ? (compAppearances.get(selComp.id) ?? appearance) : appearance,
          ...(lk.environment ? { environment: lk.environment } : {}), onEnvironment: (e) => lookStore.set(e ? { environment: e } : { environment: undefined as never }), onLook: (patch) => lookStore.set(patch), onAppearance: (patch) => lookStore.setAppearance(selComp ? componentKey(partName, selComp.id) : partName || 'part', patch),
          library: { enabled: online.value.enabled, onEnable: () => setOnlineEnabled(true), list: () => onlineLibrary.list('wood'), listHdris: () => onlineLibrary.listHdris() },
          componentName: selComp?.name,
          target: displayPanel.value && !selComp ? appearanceTarget(bodyRowsFor(true, { committed: true }), store.selection.value) : { keys: [], count: 0, color: undefined, finish: undefined, opacity: undefined, roughness: undefined },
          onBodyLook: (keys, patch) => { const rows = bodyRowsFor(true, { committed: true }).filter((r) => keys.includes(r.key)); if (rows.length) setBodyField('appearance', withLooks(readBodyFields(controller.document()), rows, patch as Partial<Record<keyof BodyLookSpec, never>>)); },
          shader: { body: shaderStore.body.value, sky: shaderStore.skyId(), onBody: (id) => shaderStore.apply(id, lookStore, analysisStore, partName), onSky: (id) => shaderStore.toggleSky(id) },
          seeThrough: { count: seeThrough(readBodyFields(controller.document())).length, onClear: () => setBodyField('appearance', withoutOpacity(readBodyFields(controller.document()))) },
          anyHidden: anyHidden(hid), onShowAll: () => lookStore.showAll(),
        }}>
          {sectionChipShown({ sketching: !!sketching, editing: !!editingId, sectionOn: inspect.sectionOn, hasBody: !!controller.bodyBox() }) ? <SectionBar section={inspect.section} range={inspect.sectionRange} sketchPlane={sketchSectionPlane((doc?.features ?? []) as never, editingFeature as never)} onToggle={inspect.toggleSection} onPlane={inspect.cutPlane} onChange={inspect.setSection} /> : null}
        </DisplayMenu>
        {sketching && holeSketchRef.current && holeCorner ? <CornerHolesPanel floating value={holeCorner.rec} plate={holeCorner.plate} holeDiameter={holeDiameter(newHole(sketching.id, false, loadHolePrefs()))} onPlace={placeCornerHolesInSketch} /> : null}
        {boxRect ? <div class={'sketch-box' + (boxRect.crossing ? ' crossing' : '')} style={{ left: Math.min(boxRect.x0, boxRect.x1) + 'px', top: Math.min(boxRect.y0, boxRect.y1) + 'px', width: Math.abs(boxRect.x1 - boxRect.x0) + 'px', height: Math.abs(boxRect.y1 - boxRect.y0) + 'px' }} title={boxRect.crossing ? t('app.sketch.box.crossing') : t('app.sketch.box.window')} /> : null}
        {sketching && !sketchToolId && !entityOut && conTip ? (() => {
          const d = controller.sketchDraft(), st = controller.sketchStatus();
          const items = d ? tooltipItems(d, st, conTip.target) : [];
          return items.length ? (
            <div class="sketch-contip" data-testid="sketch-contip" ref={placeConTip} style={{ left: conTip.x + 'px', top: conTip.y + 'px' }}
              onPointerEnter={() => { conTipOver.current = true; if (hoverFocusTimer.current) { clearTimeout(hoverFocusTimer.current); hoverFocusTimer.current = null; } }}
              onPointerLeave={() => { conTipOver.current = false; hoverRef.current = { ...hoverRef.current, constraint: undefined }; setHotConstraint(null); setConTip(null); }}>
              {items.map((it) => (
                <button key={it.id} class={(selConstraint === it.id ? 'sel ' : '') + (it.blame === 'conflict' ? 'bad' : it.blame === 'redundant' ? 'warn' : '')} data-id={it.id} title={t('app.sketch.contip.tip')}
                  onPointerEnter={() => hoverConstraint(it.id)} onPointerLeave={() => hoverConstraint(null)}
                  onClick={() => { selectEntity(null, 0, 0); setSelConstraint(it.id); }}>
                  <span>{tooltipText(it)}</span><small>{it.driving ? t('app.sketch.contip.driving') : t('app.sketch.contip.reference')}</small>
                </button>
              ))}
            </div>
          ) : null;
        })() : null}
        {sketching && sketchToolId === 'trim' ? <div class="sketch-prompt" role="status"><label class="sketch-prompt-opt"><input type="checkbox" data-sketch-flag="trimAxes" checked={sketchPrefs.trimAxes} onChange={(e) => updatePrefs({ trimAxes: (e.currentTarget as HTMLInputElement).checked })} /> <span>{t('app.sketch.trimAxes')}</span></label></div> : null}
        {sketching && sketchToolId === 'mirror' && sketchHint ? <div class="sketch-prompt" role="status">{sketchHint}{(toolStateRef.current as { phase?: string; selected?: unknown[] } | null)?.phase === 'select' && ((toolStateRef.current as { selected?: unknown[] } | null)?.selected?.length ?? 0) > 0 ? <button type="button" class="rb-btn" data-action="mirror-next" onClick={() => runTool({ type: 'key', key: 'Enter' })}>{t('app.sketch.prompt.next')}</button> : null}</div> : null}
        {sketching && !sketchToolId && !entityOut && hoverTip && !conTip ? <div class="sketch-tip" style={{ left: hoverTip.x + 'px', top: hoverTip.y + 'px' }}>{hoverTip.text}</div> : null}
        {sketching ? <SketchAnnotations items={annotItems} hot={hotConstraint} touch={layout.value !== 'desktop'} selected={selConstraint} inert={!!sketchToolId} onSelect={(id) => { setSelConstraint(id); selectEntity(null, 0, 0); }} onEdit={startDimEdit} onHover={hoverConstraint} onToggleDriven={toggleDriven} onFlip={flipDim} onDragDim={dragDim} onDropDim={dropDim} onResetMark={(id) => { const d = controller.sketchDraft(); if (d && markOffsetsOf(d)[id]) applyDraft(resetMarkOffset(d, id)); }} onMenu={(a, x, y) => setDimMenu({ id: a.id, type: a.type ?? '', driven: !!a.driven, placed: !!(sketchDraftNow && (placementsOf(sketchDraftNow)[a.id] || markOffsetsOf(sketchDraftNow)[a.id])), x, y })} /> : null}
        {mateMenu ? <ContextMenu passive x={mateMenu.x} y={mateMenu.y} showReasons items={mateMenu.kinds.map((k) => { const why = mateMenu.blocked[k]; return { id: k, label: t('asm.mate.suggest', { kind: t('asm.mate.kind.' + k) }), enabled: !why, ...(why ? { reason: t(why) } : {}) }; })} onRun={runMateMenu} onClose={() => setMateMenu(null)} /> : null}
        {sketching && dimMenu ? <ContextMenu x={dimMenu.x} y={dimMenu.y} items={dimensionMenu(dimMenu.type, dimMenu.driven, dimMenu.placed)} onRun={runDimMenu} onClose={() => setDimMenu(null)} /> : null}
        {sketching && dimEdit ? <SketchFields cls="dimedit" fields={[{ id: 'value', label: 'app.sketch.field.value', value: dimEdit.value, locked: true, unit: 'length', ...(dimEdit.expr ? { expr: dimEdit.expr } : {}) }]} x={dimEdit.x} y={dimEdit.y} onField={dimEditEvent} onTab={dimTabKey} onDefine={defineParam} /> : null}
        {chrome.rightPalette ? <SketchToolStrip layout="palette" active={sketchToolId} onPick={selectTool} labels={ws.toolLabels} /> : null}
        <ViewNav onTurn={(d, step) => app.viewport?.turnView(d, step)} onRoll={(d, step) => app.viewport?.rollView(d, step)} />
        {viewRail()}
        {sketching && reportOpen && !phoneOrTablet && sketchDraftNow ? <SketchReportWindow report={sketchReport(sketchDraftNow, stNow)} onSelect={selectConstraintTargets} onClose={() => setReportOpen(false)} /> : null}
        {sketching && !sketchToolId && entityOut && entityOut.fields.length ? <SketchFields fields={entityOut.fields} x={entityOut.x} y={entityOut.y} onField={entityFieldEvent} onDefine={defineParam} /> : null}
        {sketching && !sketchToolId && selectedText() ? (() => {
          const d = controller.sketchDraft()!; const id = selectedText()!; const f = textFields(d, id); const e = d.entities.find((x) => x.id === id)!;
          return f ? <TextPanel fields={f} notes={textNotes(textOutlineOf(d, e))} picking={textPickRef.current === id && textPickKindRef.current === 'centre'} fonts={fontsApi}
            onPatch={textEdit} onDone={() => selectEntity(null, 0, 0)}
            onDelete={() => { void controller.applySketchDraft(deleteEntity(d, id)).then(() => selectEntity(null, 0, 0)); }}
            onPickCentre={() => { textPickKindRef.current = 'centre'; textPickRef.current = textPickRef.current === id ? null : id; viewTick((n) => n + 1); }}
            pickingPath={textPickRef.current === id && textPickKindRef.current === 'path'}
            onPickPath={() => { const on = textPickRef.current === id && textPickKindRef.current === 'path'; textPickKindRef.current = 'path'; textPickRef.current = on ? null : id; viewTick((n) => n + 1); }} /> : null;
        })() : null}
        {sketching && !sketchToolId && selectedEquation() ? (() => {
          const d = controller.sketchDraft()!; const id = selectedEquation()!; const f = equationFields(d, id);
          if (!f) return null;
          checkEquation(id, f, false);
          const k = eqResultRef.current;
          return <EquationPanel fields={f} result={k.key.startsWith(id + ' ') ? k.r : null} onChange={(next) => checkEquation(id, next, true)}
            onDone={() => selectEntity(null, 0, 0)}
            onDelete={() => { void controller.applySketchDraft(deleteEntity(d, id)).then(() => selectEntity(null, 0, 0)); }} />;
        })() : null}
        {sketching && ulNow && underlayOpen ? <UnderlayPanel u={ulNow} calibration={calib} {...(calib?.step === 'dist' ? { measured: Math.hypot(calib.b.x - calib.a.x, calib.b.y - calib.a.y) } : {})}
          onChange={changeUnderlay} onCalibrate={() => setCalib({ step: 'a' })} onCalibrateCancel={() => setCalib(null)} onCalibrateApply={calibrateApply}
          onReplace={() => void addUnderlay()} onRemove={() => { writeUnderlays(withoutUnderlay(underlaysOf(controller.document()), ulNow.id)); setCalib(null); store.notify(t('ul.removed')); }} onClose={() => { setCalib(null); setUnderlayOpen(false); }} /> : null}
        {sketching && toolOut?.panel ? <PatternPanel panel={toolOut.panel} onField={fieldEvent} onKey={(key) => runTool({ type: 'key', key })} onCancel={() => selectTool(null)} /> : null}
        {sketching ? <KeyboardPrimer /> : null}
        {sketching && coordBox && sketchToolId ? <CoordBox initial={coordBox.initial} x={lastPosRef.current.x} y={lastPosRef.current.y} onSubmit={placeTyped} onCancel={() => setCoordBox(null)} /> : null}
        {sketching && toolOut ? <SketchFields fields={toolOut.fields} x={toolOut.x} y={toolOut.y} onField={fieldEvent} onDefine={defineParam} onKey={(key) => runTool({ type: 'key', key })} onEnter={() => { if (sketchToolRef.current === 'point') runTool({ type: 'key', key: 'Enter' }); }} seed={fieldSeed} /> : null}
        {sketching && toolOut && (toolOut.pending?.length || toolOut.snapLabel) ? <div class={'sketch-pending' + (toolOut.snapModel ? ' model' : '')} style={{ left: toolOut.x + 16 + 'px', top: toolOut.y - 8 + 'px' }}>{[...(toolOut.pending ?? []), toolOut.snapLabel].filter(Boolean).join(' · ')}</div> : null}
        {/* the canvas-left column: the undo card on a touch layout, then the tool column; it sits against the side panel and moves with it */}
        <div class="ovr-left" data-ovr-reserve="left" data-testid="left-column">
          {phone && !sketching ? (
            <div class="phone-pill" role="toolbar" aria-label={t('app.phonePill')} data-testid="phone-pill">
              {(['measure', 'section-view'] as const).map((id) => { const c = commands.find((x) => x.id === id); return c ? (
                <button key={id} type="button" class={'pp-btn' + (c.pressed?.() ? ' on' : '')} data-cmd={id} aria-pressed={c.pressed ? !!c.pressed() : undefined} disabled={c.enabled ? !c.enabled() : false} onClick={() => c.run()}>
                  <Icon name={c.icon ?? c.id} size={20} /><span>{t('app.phonePill.' + id)}</span></button>
              ) : null; })}
            </div>
          ) : null}
          {undoRedoVisible(layout.value) ? (
            <div class="undo-card" role="toolbar" aria-label={t('app.undoRedo')}>
              <Tip label={t('cmd.undo')} side="right"><button class="uc-btn" data-act="undo" aria-label={t('cmd.undo')} disabled={!controller.canUndo()} onClick={() => commands.find((c) => c.id === 'undo')!.run()}><Icon name="undo" size={22} /></button></Tip>
              <Tip label={t('cmd.redo')} side="right"><button class="uc-btn" data-act="redo" aria-label={t('cmd.redo')} disabled={!controller.canRedo()} onClick={() => commands.find((c) => c.id === 'redo')!.run()}><Icon name="redo" size={22} /></button></Tip>
            </div>
          ) : null}
          {railKind !== 'none' && railKind !== 'hidden' ? (
            <ToolRail compact={railKind === 'compact'} {...(undoRedoVisible(layout.value) ? { skip: ['undo', 'redo'] } : {})} commands={commands} kind={selectionKind(store.selection.value, store.mode.value)} labels={ws.toolLabels !== 'icons' && railKind === 'full'} caption={(c) => t('rb.' + c.id, undefined, c.label)}
              {...(chrome.leftColumn === 'model' ? {} : { only: ['history'] })}
              {...(chrome.leftColumn === 'sketch' ? { after: <SketchRailSections active={sketchToolId} onPick={selectTool} labels={ws.toolLabels !== 'icons' && railKind === 'full'} /> } : {})} />
          ) : null}
        </div>
        {tab === 'Motion' && doc && !sketching && !phone ? <MotionTimeline store={motionState} hasClip /> : null}
        <div id="vp-layer">
          {sketching ? <CursorLabel enabled={sketchPrefs.cursorLabel} /> : null}
          <SignKey />
        </div>
        <OverlayHost
          top={<>
          {/* notices first: a long sketch bar scrolls inside the region, a busy pill is never the one pushed out of sight */}
          {planePick ? (
            <div class="busy-overlay plane-pick-bar" role="status" data-testid="plane-pick-bar">
              <span>{t(holeSketchRef.current ? 'app.hole.pickFace' : redefinePlaneRef.current !== null ? 'app.sketch.pickNewPlane' : 'app.sketch.pickPlane')}</span>
              <button class="busy-cancel" onClick={() => { setPlanePick(false); holeSketchRef.current = false; redefinePlaneRef.current = null; }}>{t('app.sketch.pickPlane.cancel')}</button>
            </div>
          ) : null}
          {importing.value && app.importTab === tabSet.activeId ? (() => { const il = importLine(t, importing.value, progress.value); return <BusyOverlay busy delayMs={0} showElapsed since={importing.value.startedAt} cancelable={importing.value.phase !== 'building' && !importing.value.sldprt} label={il.label} fraction={il.fraction} hint={t(importing.value.sldprt ? 'files.sldprt.hint' : 'files.solidcraft.hint')} onCancel={() => importing.value?.abort()} />; })()
            : <BusyOverlay busy={store.busy.value && !(importing.value && app.importTab !== tabSet.activeId)} label={busyNote.value ?? (progress.value ? progressText(t, progress.value) : undefined)} fraction={busyNote.value === null && progress.value ? progressFraction(progress.value) : undefined} showElapsed={busyNote.value !== null} onCancel={async () => { await controller.cancel(); redraw((n) => n + 1); }} />}
          {pyPreview.value && (store.cached.value || pyPreview.value.failed) ? (
            <div class="busy-overlay" role="status" data-testid="py-preview-bar">
              <span>{t(pyPreview.value.failed ? 'files.pycad.preview.bannerFailed' : 'files.pycad.preview.banner', { name: pyPreview.value.name, seconds: Math.max(0, Math.round((Date.now() - pyPreview.value.startedAt) / 1000)) })}</span>
            </div>
          ) : null}
          {tabSet.active?.parent ? (
            <div class="busy-overlay" role="status" data-testid="edit-part-bar">
              <span>{t('asm.editpart.banner', { part: tabSet.active.parent.part, asm: tabSet.active.parent.asm })}</span>
              <button class="busy-cancel" onClick={() => void finishEditingPart(true)}>{t('asm.editpart.done')}</button>
              <button class="busy-cancel" onClick={() => void finishEditingPart(false)}>{t('asm.editpart.cancel')}</button>
            </div>
          ) : null}
        {ws.selectionBar && !sketching ? (
          <div class="selmodes" role="toolbar" aria-label={t('app.selectionMode')}>
            <Tip label={t('cmd.sel-auto-tip')}>
              <button aria-pressed={autoPick} onClick={() => chooseAutoPick(!autoPick)}>{t('cmd.sel-auto')}</button>
            </Tip>
            {([['face', 'cmd.sel-face', 'Q'], ['edge', 'cmd.sel-edge', 'E'], ['vertex', 'cmd.sel-vertex', 'V'], ['body', 'cmd.sel-body', 'B']] as const).map(([m, l, k]) => (
              <Tip key={m} label={t(l)} keys={k}>
                <button aria-pressed={!autoPick && store.mode.value === m} disabled={!store.filters.value[MODE_FILTER[m]]} aria-label={selIcons ? t(l) : undefined} onClick={() => setMode(m)}>
                  <Icon name={'sel-' + m} size={selIcons ? 20 : 16} />
                  {selIcons ? null : <><kbd>{k}</kbd>{t(l)}</>}
                </button>
              </Tip>
            ))}
            <span class="sel-sep" />
            <Tip label={t('cmd.select-box')} keys="X">
              <button aria-pressed={boxOn} aria-label={t('cmd.select-box')} onClick={toggleBox}><Icon name="sel-box" size={selIcons ? 20 : 16} />{selIcons ? null : <kbd>X</kbd>}</button>
            </Tip>
            <FilterMenu filters={store.filters.value} onChange={setFilter} />
          </div>
        ) : null}
        {!sketching && !selectedFace() && selectedPlaneFeature() ? <button class="face-sketch-chip" data-act="sketch-on-plane" onClick={() => { const p = selectedPlaneFeature(); if (p) startNewSketch({ kind: 'feature', id: p.id }); }}>{t('app.sketch.onPlane')}</button> : null}
        {!sketching && selectedFace() ? (
          <div class="face-sketch-chips">
            <button class="face-sketch-chip" onClick={() => { const f = selectedFace(); if (f) startNewSketch({ kind: 'face', id: f }); }}>{t('app.sketch.onFace')}</button>
            <button class="face-sketch-chip alt" data-act="sketch-offset" aria-expanded={offsetFace !== null} onClick={() => setOffsetFace(offsetFace ? null : selectedFace())}>{t('app.sketch.atOffset')}</button>
            {offsetFace ? (
              <form class="face-offset" data-testid="face-offset" onSubmit={(e) => { e.preventDefault(); const v = offsetDistance(offsetVal); if (v !== null) sketchAtOffset(offsetFace, v); }}>
                <label><span>{t('app.sketch.offsetLabel')}</span><input type="text" inputMode="decimal" value={offsetVal} autoFocus onInput={(e) => setOffsetVal(e.currentTarget.value)} aria-label={t('app.sketch.offsetLabel')} /><span class="unit">mm</span></label>
                <div class="hint">{t('app.sketch.offsetHint')}</div>
                <button type="submit" class="face-sketch-chip" disabled={offsetDistance(offsetVal) === null}>{t('app.sketch.offsetGo')}</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {sketchBar}
          </>}
          bottom={<>
        {handles.askEl}
        {handles.hintEl}
        {emptyPart1 && !store.busy.value ? <SafeStartCard active={refPlane(refSel)} onHover={setRefHover} onSketch={startNewSketch} onClose={() => dismissStart(tabSet.activeId)} /> : null}
          </>}
          status={<>
        <div class="vp-notes">{handles.aboutEl}<QuickMeasure lines={quickText} /></div>
          </>} />
      </div>
      {rightMode === 'docked' ? right : null}
      {ws.drawerOpen ? drawerEl() : null}
      {drawingOpen && doc ? (() => {
        const h = makeDrawingHost(controller, { save: (n, d, m) => platform.saveFile(n, d, m), notify: (x, l) => store.notify(x, l ?? 'info'), changed: () => redraw((n) => n + 1), close: () => setDrawingOpen(false) });
        return h ? <DrawingWorkspace host={h} /> : null;
      })() : null}
      <Toast notices={store.notices.value} onDismiss={store.alerts.dismiss} />
      {alertsOpen ? <NotificationHistory history={store.alerts.history.value} onClose={() => setAlertsOpen(false)} onClear={() => { store.alerts.clearHistory(); setAlertsOpen(false); }} /> : null}
      <HelpHost context={() => helpContext()} />
      <PieHost commands={() => commandsRef.current} />
      <WhatsNewCallout />
      <div class="status-wrap">
        <HoverScope>{(hv) => (
        <StatusBar help={<HelpButton topic="guide" />} links={siteLinks()} alerts={{ total: store.alerts.history.value.filter((n) => n.level === 'warning' || n.level === 'error').length, unread: store.alerts.unread.value, unreadErrors: store.alerts.unreadErrors.value, open: alertsOpen, onToggle: toggleAlerts }} hover={hoverLabel(hv)} busy={(store.busy.value && !(importing.value && app.importTab !== tabSet.activeId)) || store.cached.value} busyText={store.cached.value && !store.busy.value ? t('app.status.rebuilding') : undefined}
          sketch={sketching ? <><SketchReadout snapOn={sketchPrefs.snapOn} gridOn={sketchPrefs.gridSnap} gridBase={sketchPrefs.gridSpacing}
            onSnap={(on) => updatePrefs({ snapOn: on })} onGrid={(on) => updatePrefs({ gridSnap: on })} onSpacing={(mm) => updatePrefs({ gridSpacing: mm })} onZoom={(pct) => app.viewport?.setSketchZoom(uppForPercent(pct))} />
            {sketchControls && !chrome.bar ? <SketchNotes hint={sketchControls.hint} selected={sketchControls.selected} onClearSelection={sketchControls.onClearSelection} /> : null}</> : <ModelReadout />}
          items={[
            ...(selText ? [{ label: t('app.status.selection'), value: selText }] : []),
            ...(warnEntries.length ? [{ label: t('app.status.warnings'), value: String(warnEntries.length), tone: 'warn' as const, title: t('app.status.warnings.tip'), onClick: () => { setDrawerTab('diagnostics'); openDrawer(); } }] : []),
            { low: true, label: t('app.status.features'), value: String(rows.length) },
            { low: true, label: t('app.status.faces'), value: String(facts.faces) },
            { low: true, label: t('app.status.triangles'), value: String(facts.triangles) },
            ...(cachedChip(store.cached.value, pyPreview.value) ? [cachedChip(store.cached.value, pyPreview.value)!] : []),
            ...(agentLink.state.value.state === 'connected' ? [{ label: t('agent.chip'), value: t(agentLink.allowEdit.value ? 'agent.chip.edit' : 'agent.chip.view'), tone: agentLink.allowEdit.value ? 'warn' as const : 'ok' as const, title: t('agent.chip.tip'), onClick: () => setSettings(true) }] : []),
            ...(check.chip ? [check.chip] : []),
            ...(kernelRouter.prefs.value.mode === 'local' ? [{ label: t('app.status.kernel'), ...chipOf(kernelRouter.status.value), title: t('app.status.kernel.tip'),
              onClick: () => { try { localStorage.setItem('cad.settingsTab', 'kernel'); } catch { /* private window */ } setSettings(true); } }] : []),
            ...(facts.rebuildMs !== null && !store.cached.value ? [{ low: true, label: t('app.status.lastRebuild'), value: t('app.status.secondsUnit', { value: (facts.rebuildMs / 1000).toFixed(1) }) }] : []),
            { label: t('app.status.errors'), value: String(failures.filter((f) => !f.blockedBy).length) + (failures.some((f) => f.blockedBy) ? ' ' + t('app.status.blocked', { n: failures.filter((f) => f.blockedBy).length }) : ''), tone: failures.length ? ('err' as const) : ('ok' as const) },
          ]}
          drawerOpen={phone ? sheet === 'diag' : ws.drawerOpen} onToggleDrawer={toggleDrawer} />
        )}</HoverScope>
      </div>
      {phone && sketching ? (
        <div class="sketch-actions" role="toolbar" aria-label={t('app.sketch.act.label')}>
          <button class="sa-btn sa-done" data-act="done" onClick={() => void confirmSketch()}><Icon name="check" size={22} /><span>{t('app.sketch.act.done')}</span></button>
          <button class="sa-btn" data-act="cancel-shape" onClick={() => sketchKeyRef.current?.({ key: 'Escape', preventDefault() { /* a button, not a key */ } } as KeyboardEvent)}><Icon name="close" size={22} /><span>{t('app.sketch.act.cancelShape')}</span></button>
          <button class="sa-btn" data-act="undo" onClick={() => sketchUndoRef.current?.()}><Icon name="undo" size={22} /><span>{t('app.sketch.act.undo')}</span></button>
          <button class="sa-btn" data-act="delete" disabled={!entityOut && !multiSelRef.current.length} onClick={() => sketchKeyRef.current?.({ key: 'Delete', preventDefault() { /* a button, not a key */ } } as KeyboardEvent)}><Icon name="trash" size={22} /><span>{t('app.sketch.act.delete')}</span></button>
        </div>
      ) : null}
      {phone ? (
        <div class="nav-wrap">
        {tray ? <ToolTray commands={ribbonCommands} activeTab={activeRibbonTab(tab, !!sketching)} onTab={setTab} layout={ribbonLayout} hidden={fileIds} onlyTab={sketching ? SKETCH_TAB : undefined}
          tabLabel={(x) => (x === SKETCH_TAB && sketching ? t('app.sketch.editing', { name: sketching.name }) : undefined)} caption={(c) => t('rb.' + c.id, undefined, c.label)} onDone={() => setTray(false)} /> : null}
        {phoneCat && !sketching && !(editingFeature && !editorGone) ? <ToolGrid category={phoneCats.find((c) => c.id === phoneCat) ?? phoneCats[0]} commands={commands} onDone={() => setPhoneCat(null)} notify={(x) => store.notify(x, 'info')} /> : null}
        {editingFeature && !editorGone && !sketching ? <PhoneEditBar />
          : sketching ? <BottomNav items={[
          { id: 'tools', label: t('app.nav.tools'), icon: <Icon name="tools" size={22} />, pressed: tray },
          { id: 'tree', label: t('app.nav.tree'), icon: <Icon name="folder" size={22} />, pressed: sheet === 'tree' },
          { id: 'props', label: t('app.nav.props'), icon: <Icon name="edit" size={22} />, pressed: sheet === 'props' },
          { id: 'diag', label: t('app.nav.diag'), icon: <Icon name="drawer" size={22} />, pressed: sheet === 'diag', badge: failures.length || (controller.rejection() ? 1 : 0) || warnEntries.length, bad: failures.length > 0 || !!controller.rejection() },
        ]} onPick={(id) => { if (id === 'tools') { setSheet(null); setTray((v) => !v); } else toggleSheet(id as 'tree' | 'props' | 'diag'); }} /> : <BottomNav items={phoneCats.map((c) => ({ id: 'cat:' + c.id, label: t('rail.' + c.id, undefined, c.id), icon: <Icon name={c.icon} size={22} />, pressed: phoneCat === c.id }))}
          onPick={(id) => { setSheet(null); setTray(false); const k = id.slice(4); setPhoneCat((cur) => (cur === k ? null : k)); }} />}
        </div>
      ) : null}
      {phone ? (
        <Sheet open={sheet !== null} onClose={() => setSheet(null)} snap={sheetSnap} onSnap={setSheetSnap} docked fractions={sheet === 'props' ? SPLIT_FRACTION : BROWSE_FRACTION} modal={sheetSnap === 'full' && sheet !== 'props'} bottom={navH} class={sheet === 'props' && editingNow ? 'editing' : undefined}
          title={sheet === 'props' ? (editingFeature && editingNow ? t('feature.' + String(editingFeature.type), undefined, String(editingFeature.type)) : t('app.nav.props')) : sheet === 'diag' ? t('app.nav.diag') : sheet === 'motion' ? t('motion.study.title') : t('app.nav.tree')}>
          {sheet === 'tree' ? left : sheet === 'props' ? propsBody : sheet === 'diag' ? drawerEl() : sheet === 'motion' ? <MotionTimeline store={motionState} hasClip embedded /> : null}
        </Sheet>
      ) : null}
      {sketching && reportOpen && phoneOrTablet && sketchDraftNow ? <SketchReportSheet report={sketchReport(sketchDraftNow, stNow)} onSelect={selectConstraintTargets} onClose={() => setReportOpen(false)} snap={reportSnap} onSnap={setReportSnap} bottom={phone ? navH : 0} /> : null}
      {shortcutSheet ? <ShortcutSheet commands={commands} onClose={() => setShortcutSheet(false)} /> : null}
      {palette ? <CommandPalette commands={sketchCommands.length ? [...commands, ...sketchCommands] : commands} pinned={['view-iso', 'fit', 'undo', 'redo', 'samples', 'settings']} onClose={() => setPalette(false)} /> : null}
      {samples ? <LibraryDialog samples={samples} thumbBase={base} registry={libraryRegistry()} onOpenPart={(data, lib) => { setSamples(null); libraryActions.openNew(data, lib); }} canInsert={!!doc} onInsertPart={(e) => { setSamples(null); catalog.onItemKey(partItem(e)); }} onWizard={(id) => { setSamples(null); if (id === 'screw') openScrew(); else openBearing(); }} onOpenHub={() => { setSamples(null); setHubOpen(true); }} onClose={() => setSamples(null)} recent={files.recent()} recentThumbs={files.recentThumbs()} onPickRecent={openRecent}
        onPick={(s) => { setSamples(null); guarded(async () => { const r = await fetch(s.url); await load(await r.text(), { file: null }); files.noteSample(s.id, s.title, s.url); }); }} /> : null}
      {hubOpen ? <HubDialog store={hubStore} libraryRegistry={libraryRegistry()} pluginManager={pluginManager} onPluginInstalled={() => setPluginTick((n) => n + 1)} onClose={() => setHubOpen(false)} /> : null}
      {moveDlg ? <MoveGroupDialog name={moveDlg.name} count={moveDlg.refs.length} onChange={(v) => { if (v.every((x) => x === 0)) void controller.cancelPreview(); else void controller.preview(moveDelta(moveDlg.refs, v), 250).then(onPreviewResult); }} onCancel={() => { void controller.cancelPreview(); setMoveDlg(null); }} onMove={async (v) => { const d = moveDlg; await controller.cancelPreview(); const c = await timed(() => controller.commit(moveDelta(d.refs, v), 'move folder')); setMoveDlg(null); if (!c.ok) store.notify(c.hints?.map((h) => h.hint).join('; ') || 'move failed'); redraw((n) => n + 1); }} /> : null}
      {teardrop ? <TeardropDialog hole={teardrop.hole} others={teardrop.others} up={docUpAxis(doc as never) ?? loadNavPrefs().upAxis} onAdd={(c) => void addTeardrop(c)} onClose={() => setTeardrop(null)} /> : null}
      {renderDlg ? <RenderDialog input={renderDlg} onSave={(name, png) => { void platform.saveFile(name, png, 'image/png'); }} onClose={() => setRenderDlg(null)} /> : null}
      {printPlateDlg ? (
        <PrintPlateDialog
          bodies={printPlateDlg.bodies}
          partName={printPlateDlg.partName}
          detectSlicers={() => (platform.detectSlicers ? platform.detectSlicers() : Promise.resolve([]))}
          onExportPlate={async (layout: PlateLayoutResult) => {
            const r = await exportPrintPlate3mf(layout, printPlateDlg.partName);
            if (r.file) await platform.saveFile(r.file.name, r.file.data, r.file.mime);
            showNotices(r.notices);
          }}
          onSendToSlicer={async (slicerId: string, slicerName: string, layout: PlateLayoutResult) => {
            const r = await exportPrintPlate3mf(layout, printPlateDlg.partName);
            if (!r.file) { showNotices(r.notices); return; }
            const bytes = r.file.data as Uint8Array;
            if (platform.openInSlicer) {
              const res = await platform.openInSlicer(slicerId, bytes, r.file.name);
              if (res.mode === 'launched') store.notify(t('printPlate.sent', { file: r.file.name, slicer: slicerName || slicerId }), 'info');
              else if (res.mode === 'downloaded') store.notify(t('printPlate.browserHint'), 'info');
              else store.notify(t('printPlate.slicerFailed', { message: res.message }), 'error');
            } else {
              await platform.saveFile(r.file.name, bytes, r.file.mime);
              store.notify(t('printPlate.browserHint'), 'info');
            }
          }}
          onShared={(outcome, message) => { if (outcome === 'shared') store.notify(t('printPlate.shared'), 'info'); else if (outcome === 'failed') store.notify(t('printPlate.shareFailed', { message: message ?? '' }), 'error'); }}
          onClose={() => setPrintPlateDlg(null)}
        />
      ) : null}
      {recogOpen ? <RecogniseDialog name={lastStep.current?.name ?? ''} run={runRecognise} onOpen={openRecognised} onCopy={(code) => { void navigator.clipboard?.writeText(code); store.notify(t('recog.copied')); }} onClose={() => setRecogOpen(false)} /> : null}
      {kindDlg ? <ImportKindDialog kind={kindDlg.kind} name={kindDlg.name} initial={readChoice(kindDlg.kind)} hidden={kindDlg.hidden} onCancel={() => setKindDlg(null)} onImport={(choice, hidden) => { const d = kindDlg; setKindDlg(null); if (d.kind === 'skp') { if (choice === 'saved') void importSkpMesh(d.bytes!, d.name, hidden); else importSkpBytes(d.bytes!, d.name, hidden); } else if (choice === 'saved') importStepFeature(d.text!, d.name); else importStepText(d.text!, d.name); }} /> : null}
      {meshDlg ? <MeshImportDialog name={meshDlg.name} kind={meshDlg.kind} probe={meshDlg.probe} unit={meshDlg.unit} onImport={commitMeshImport} onCancel={() => setMeshDlg(null)} onPickMtl={meshDlg.kind === 'obj' ? pickMtlForDialog : undefined} /> : null}
      {meshPick ? (
        <div class="mesh-pick-chip" data-testid="mesh-pick" role="group" aria-label={t('mesh.pick.hint')}>
          <span class="mesh-pick-text">{meshPick.stage === 'aim' ? t('mesh.pick.hint') : t('mesh.pick.plane')}</span>
          {meshPick.stage === 'plane' ? (['normal', 'front', 'top', 'right'] as PlaneKind[]).map((k) => (
            <button key={k} type="button" class={'rb-btn' + (k === 'normal' ? ' ok' : '')} data-plane={k} onClick={() => void sketchOnMeshPlane(k)}>{t('mesh.pick.' + k)}</button>
          )) : null}
          <button type="button" class="rb-btn" data-act="mesh-pick-cancel" onClick={stopMeshPick}>{t('mesh.pick.cancel')}</button>
        </div>
      ) : null}
      {pyNotes ? <PyImportNotesDialog notes={pyNotes} onClose={() => setPyNotes(null)} /> : null}
      {importReport ? <ImportReportDialog name={importReport.name} parts={importReport.parts} viewOnly={importReport.viewOnly} onRepair={importReport.repair} onClose={() => setImportReport(null)} /> : null}
      {recoverOpen ? <RecoverDialog load={() => snapshots.list()} onClose={() => setRecoverOpen(false)} onRestore={(sn) => { setRecoverOpen(false); void load(JSON.stringify(sn.doc), { restored: true }); }} /> : null}
      {restore ? <RestoreDialog name={restore.name} savedAt={restore.savedAt}
        onVersions={() => { setRestore(null); setRecoverOpen(true); }}
        onNew={() => { clearAutosave(browserKV(), restore.key); setRestore(null); }}
        onRestore={() => { const a = restore; setRestore(null); void restoreSession(a).then(() => clearAutosave(browserKV(), a.key)); }} /> : null}
      {saveAsOpen ? <SaveAsDialog initial={files.partName ?? doc?.name ?? 'Part1'} geometry={embedNow()} onCancel={() => setSaveAsOpen(false)}
        onSave={async (fileName, o) => { setSaveAsOpen(false); chooseEmbed(embedModeAfterSaveAs(embedMode, embedNow(), o.geometry)); const d = controller.document(), v = controller.viewData(); if (d) { const out = withViewUp(d); finishSave(await files.save(out, { saveAs: true, fileName, thumbnail: await saveThumbs.forSave(d), ...embedOpt(o.geometry, v) }), d, out); } }} /> : null}
      {dragging ? <DropOverlay /> : null}
      <CatalogGhost hasSolid={controller.hasSolid()} />
      {guard ? <DiscardDialog name={doc?.name ?? ''} onCancel={() => { setGuard(null); setGuardSave(null); }}
        onDiscard={() => { const go = guard; setGuard(null); setGuardSave(null); void go(); }}
        onSave={async () => { const go = guard, sv = guardSave; setGuard(null); setGuardSave(null); if (sv) { await sv(); return; } await commands.find((c) => c.id === 'save')!.run(); if (!isDirty()) void go(); }} /> : null}
      {sheetUi.nodes}
      {knurlAsk ? <KnurlExportAsk count={knurlAsk.count} onAnswer={answerKnurl} /> : null}
      {knurlFail ? <KnurlExportFailed reason={knurlFail.reason} message={knurlFail.message} onChoose={chooseKnurl} /> : null}
      {settings ? <SettingsDialog workspace={stored} layoutPref={layoutPref.value} onLayoutPref={(v) => { layoutPref.value = v; write(LAYOUT_KEY, v); }} onChange={(p: Partial<Workspace>) => store.setWorkspace(p)} onPreset={(n) => store.applyPreset(n)} onResetLayout={() => resetLayout(store)} onCheckUpdate={updateWatch.current ? () => updateWatch.current!.check(true) : undefined} autoUpdate={updateWatch.current ? { on: autoUpdate, onChange: changeAutoUpdate } : undefined} onClose={() => setSettings(false)}
        locale={localeSignal.value} locales={[...availableLocales(), ...(import.meta.env.DEV ? [PSEUDO] : [])]} pseudo={PSEUDO}
        onLocale={(c) => { setLocale(c); write('cad.locale', c); }}
        navPrefs={navPrefs} onNavPrefs={changeNav}
        piePrefs={piePrefs} onPiePrefs={changePie}
        massPrefs={massPrefs} onMassPrefs={changeMass}
        online={{ enabled: online.value.enabled, cacheBytes: cacheSize.value, onEnabled: setOnlineEnabled, onClear: () => { void clearOnlineCache(); } }}
        exportPrefs={exportPrefs} onExportPrefs={changeExport}
        agent={{ state: agentLink.state.value, allowEdit: agentLink.allowEdit.value, onConnect: agentLink.connect, onDisconnect: agentLink.disconnect, onAllowEdit: agentLink.setAllowEdit }}
        kernel={{ prefs: kernelRouter.prefs.value, status: kernelRouter.status.value, onChange: (patch) => kernelRouter.setPrefs(patch), onTest: (v) => kernelRouter.test(v), onRetry: () => kernelRouter.retry() }}
        triPrefs={triPrefs} onTriPrefs={(patch) => { const next = { ...triPrefs, ...patch }; setTriPrefs(next); saveTriPrefs(next); }}
        sketchPrefs={sketchPrefs} onSketchPrefs={(patch) => { const next = { ...sketchPrefs, ...patch }; setSketchPrefs(next); saveSketchPrefs(next); }}
        iconSet={iconSet} onIconSet={(v) => { setIconSetState(v); chooseIconSet(v); }}
        theme={theme} onTheme={(v) => { setTheme(v); applyTheme(v); write('cad.theme', v); app.viewport?.refreshTheme(); }} /> : null}
    </div>
    </ProblemsContext.Provider>
    </VarsContext.Provider>
  );
}

render(<PanelBoundary name="app"><App /></PanelBoundary>, document.getElementById('root')!);
registerServiceWorker(layout.value !== 'desktop');   // a phone or tablet leaves the kernel wasm out of the install
