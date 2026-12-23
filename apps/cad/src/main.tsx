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
  errorText, PanelBoundary, BusyOverlay, CommandPalette, type Command, Drawer, FeatureEditor, FeatureTree, HistoryLog, Icon, InlineName, Inspector, Ribbon, Slot, commandToItem, StatusBar, Tip, Toast, NotificationHistory, VarsContext, MakeVarContext, Sheet, BottomNav,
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
import { defineVariable, readVars, scopeOf } from './variables';
import { appMakeVar } from './makeVar';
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
import { usePanels } from './usePanels';
import { SafeStartCard, HoverScope } from './appChrome';
import { useTreePanel, type TreePanelLate } from './useTreePanel';
import { useShellLayout } from './useShellLayout';
import { useEditorView } from './useEditorView';
import { useSelectionSummary } from './useSelectionSummary';
import { ViewportArea } from './ViewportArea';
import { useCommands, type CommandsLate } from './useCommands';
import { useAppState, type AppStateLate } from './useAppState';
import { TopBar } from './TopBar';
import { WorkspaceDialogs } from './WorkspaceDialogs';
function App() {
  const appStateLate = useRef<Partial<AppStateLate>>({});
  const {
    host, tab, setTab, theme, setTheme, iconSet, setIconSetState, guard, setGuard, guardSave, setGuardSave, update, setUpdate, updateWatch,
    anyDirtyRef, alertsOpen, setAlertsOpen, installEv, setInstallEv, cleanSig, sigCache, saveThumbs, refSel, setRefSel, refHover, setRefHover, ortho,
    setOrthoState, codeMode, setCodeMode, leftTab, setLeftTabState, asmSection, setAsmSection, drawerTab, setDrawerTab, sheet, setSheet, sheetSnap,
    setSheetSnap, navH, tray, setTray, phoneCat, setPhoneCat, docList, setDocList, skpOrient, skpShown, lastStep, recogOpen, setRecogOpen, kindDlg,
    setKindDlg, measureRef, histFilter, setHistFilter, selectedId, setSelectedId, autoPick, setAutoPickState, autoPickRef, startSketchRef,
    subdActiveRef, editingIdRef, editingId, setEditingId, pluginRegistry, hubOpen, setHubOpen, setPluginTick, meshSolid, pickingPath, setPickingPath,
    holeCorner, setHoleCorner, holeSketchRef, picked, setPicked, draft, setDraft, draftRef, pluginPickRef, cornerSelRef, pickQueueRef, beforeRef,
    previewHint, previewDiag, setPreviewDiag, neutralHint, problemPoke, setProblemPoke, previewIsChecking, setPreviewHint, onPreviewResult,
    sketching, setSketching, offsetFace, setOffsetFace, offsetVal, setOffsetVal, lookChip, setLookChip, sketchHint, setSketchHint, constructionMode,
    setConstructionMode, constructionModeRef, projectSelRef, toolTolRef, sketchMoveRef, sketchDragEndRef, sketchConfirmRef, sketchingRef,
    lastPressOnCanvas, scriptTabRef, ctxMenuRef, sketchCancelRef, sketchToolId, setSketchToolId, toolOut, setToolOut, dwellRef, sketchToolRef,
    seedBufRef, seedAtRef, coordBox, setCoordBox, underlayOpen, setUnderlayOpen, underlayMoveRef, calib, setCalibState, calibRef, pendingTypedRef, typedExprRef,
    lastPointerTypeRef, fieldSeed, setFieldSeed, textPickRef, textPickKindRef, eqResultRef, entityOut, setEntityOut, selEntityRef, hoverRef,
    sketchPrefs, setSketchPrefs, triPrefs, setTriPrefs, navPrefs, setNavPrefs, piePrefs, changePie, massPrefs, changeMass, exportPrefs, changeExport,
    knurlAsk, setKnurlAsk, knurlFail, setKnurlFail, groundSpacing, changeGroundSpacing, changeNav, blankPart, withViewUp, showDocUpAxis, triRef,
    updatePrefs, prefsRef, hotConstraint, setHotConstraint, hoverFocus, setHoverFocus, hoverFocusTimer, selConstraint, setSelConstraint, showFree,
    setShowFree, freeState, setFreeState, freeSeq, conTip, setConTip, placeConTip, conTipOver, reportOpen, setReportOpen, planePick, setPlanePick,
    redefinePlaneRef, startOnFeatureRef, reportSnap, setReportSnap, hoverTip, setHoverTip, dimMenu, setDimMenu, dimDragRef, markDragRef, dimEdit,
    setDimEdit, dimTabRef, viewTick, multiSelRef, toolEntitiesRef, boxRect, setBoxRect, defining, setDefining, sketchBoxRef, exportOpen,
    setExportOpen, printPlateDlg, setPrintPlateDlg, renderDlg, setRenderDlg, exportVisible, setExportVisible, exportQuality, setExportQuality,
    exportRefMeshes, exportRefMeshesRef, setExportRefMeshes, exportChord, setExportChord, bodyDoubleRef, treeKeyRef, sketchHoverRef, sketchDoubleRef,
    sketchSelectRef, toolStateRef, lastOutRef, lastPosRef, sketchPointerRef, sketchKeyRef, sketchUndoRef, sketchRedoRef, touchRef, touchPlaceRef,
    samples, setSamples, restore, setRestore, recoverOpen, setRecoverOpen, pyNotes, setPyNotes, importReport, setImportReport, saveAsOpen,
    setSaveAsOpen, dragging, setDragging, palette, setPalette, shortcutSheet, setShortcutSheet, settings, setSettings, drawingOpen, setDrawingOpen,
    redraw, stored, phone, phoneOrTablet, ws, fieldNow, lk, hid, partName, useMatColour, setUseMatColour, editingMaterial, setEditingMaterial,
    appearance, setTreeHover, setFolderHover, compAppearances, selComp, refWorld, lightRef, hoverRowOf, mateMenu, setMateMenu, runMateMenu,
    toggleHideFeature, an,
  } = useAppState({ late: appStateLate.current });


  const fileLate = useRef<Partial<FileLate>>({});
  const {
    addTab, addThread, answerKnurl, anyDirty, applySelection, beginPlanePick, boxOn, canExport, check, chooseAutoPick, chooseEmbed,
    chooseKnurl, closeTab, doSave, dropFiles, edit, editComponent, editFolderRun, embedFor, embedMode, embedNow, embedOpt, exportAs,
    exportFolder, extractFolder, finishEditingPart, finishSave, folderRun, gotoStep, guarded, guardedAll, hideSelected, hideTarget,
    importDxf, importSkpBytes, importSkpMesh, importStepFeature, importStepText, importSvg, inspect, isDirty, load, markClean, moveDelta,
    moveFolder, moveFolderDrag, openByKind, openSeveral, openDrawer, openInspect, openPrintPlate, openRecent, openRecognised, openRender, planeLabel,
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
  Object.assign(appStateLate.current, { revealLeft, setLeftTab });

  const commandsLate = useRef<Partial<CommandsLate>>({});
  const {
    commands, commandsRef, dropFilesRef, refMenuRef, revealRef, selectBodiesRef, selectGroupFacesRef, sheetUi, ti,
  } = useCommands({
    addTab, addThread, applySelection, beginPlanePick, blankPart, bodyDoubleRef, boxOn, canExport, changeNav, chooseEmbed, closeTab, doSave, draft,
    drawingOpen, dropFiles, edit, editFolderRun, editingId, editingIdRef, embedFor, embedNow, exportAs, exportFolder, extractFolder, folderRun,
    guarded, hid, hideSelected, hideTarget, holeSketchRef, importDxf, importSvg, inspect, lastPressOnCanvas, lastStep, load, measureRef, meshSolid,
    moveFolder, moveFolderDrag, navPrefs, openByKind, openSeveral, openInspect, openPrintPlate, openRender, partName, piePrefs, pluginRegistry, redraw, refSel,
    revealLeft, rotateSkp, scriptTabRef, seedBufRef, selectedFace, selectedId, setAsmSection, setCodeMode, setExportOpen, setHubOpen, setKindDlg,
    setLeftTab, setMode, setPalette, setRecogOpen, setRecoverOpen, setRefSel, setSamples, setSelectedId, setSettings, setShortcutSheet, setTab,
    sketchCancelRef, sketchConfirmRef, sketchFromDxf, sketchFromSvg, sketchHere, sketchHereTip, sketchKeyRef, sketchRedoRef, sketchUndoRef,
    sketchingRef, skpShown, switchTab, toggleBox, toggleDrawer, toggleHideFeature, toggleLeftPanel, toggleProjection, treeKeyRef, triRef,
    late: commandsLate.current,
  });


  const {
    bodyNameOf, doc, fhData, fhOn, fhOpen, hoverLabel, openFaceHistory, quickText, selText, singleSelectedFace,
  } = useSelectionSummary({
    inspect, selectedFace, sketching,
  });
  Object.assign(appStateLate.current, { doc });
  Object.assign(commandsLate.current, { singleSelectedFace, openFaceHistory });

  const viewsLate = useRef<Partial<ViewsLate>>({});
  const {
    addCurrentView, applyView, goPreviousView, prevViews, rememberCurrentView, restoreRememberedView, viewRail,
    viewSaveTimer,
  } = useSavedViews({
    commands, inspect, lk, navPrefs, ortho, partName, setNavPrefs, setSettings, sketching, toggleProjection,
    late: viewsLate.current,
  });
  Object.assign(commandsLate.current, { prevViews, goPreviousView, applyView, addCurrentView });
  // look, shader, sky, edges and hidden-body changes do not move the camera: remember them too
  useEffect(() => { if (viewSaveTimer.current) clearTimeout(viewSaveTimer.current); viewSaveTimer.current = setTimeout(rememberCurrentView, 600); }, [lookStore.look.value, shaderStore.body.value, shaderStore.sky.value, store.display.value.edges, JSON.stringify((doc as unknown as { view?: { hiddenBodies?: unknown } } | null)?.view?.hiddenBodies ?? [])]);
  const subdNotes = useSubdNotes(controller, doc);
  const rows = doc ? featureRows(doc as never, subdNotes) : [];
  Object.assign(commandsLate.current, { rows });
  const rev = useRevealInTree(store.selection.value, rows.map((r) => r.id), doc ? insertIds(doc as never) : new Set<string>(), !sketching);
  revealRef.current = rev;
  const feature = doc && selectedId ? (doc.features.find((f) => f.id === selectedId) as unknown as Record<string, unknown> | undefined) ?? null : null;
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
    toggleFree, toggleSelectedConstruction, toggleShowConstraints, ulNow, underlayActions, underlayTile, writeUnderlays,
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
    sketchPointerRef, sketchPrefs, sketchRedoRef, sketchSelectRef, sketchToolId, sketchToolRef, sketchUndoRef, sketching, sketchingRef,
    startOnFeatureRef, startSketchRef, textPickKindRef, textPickRef, toolEntitiesRef, toolStateRef, toolTolRef, touchPlaceRef, touchRef,
    typedExprRef, underlayMoveRef, underlayOpen, updatePrefs, viewTick,
    late: wizardsLate.current,
  });
  Object.assign(commandsLate.current, { startEditing, startRedefinePlane, createFeature, startNewSketch, addExtrude });
  Object.assign(viewsLate.current, { lookNormal });
  Object.assign(featureLate.current, { newFeatureRef, offerJunction, startEditing, createFeature, addExtrude });
  Object.assign(fileLate.current, { confirmSketch, startNewSketch, startEditing, createFeature });

  const treeLate = useRef<Partial<TreePanelLate>>({});
  const {
    chrome, editorCardLeft, holeEntry, holeWallLength, outliner, railKind, selIcons, showAssembly, showToolsHandle, sideHidden, sketchBar,
    sketchControls, tree,
  } = useTreePanel({
    allWarnEntries, appearance, asmSection, cancelAskedRef, cancelSketch, conRows, confirmSketch, constructionMode, defining,
    deleteConstraint, doc, edit, editComponent, entityOut, finishAnd, freeState, fullyDefineNow, hid, holeSketchRef, holeWalls,
    hotConstraint, hoverConstraint, hoverRowOf, importDxf, importSvg, inspect, lookChip, lookNormal, markMode, multiSelRef, openMaterial,
    redraw, refMenuRef, refSel, reportOpen, resetActiveTool, rev, revealLeft, rows, runSuggestion, selConstraint, selEntityRef,
    selectBodiesRef, selectEntity, selectGroupFacesRef, selectedEntityIds, selectedId, setAsmSection, setConstructionMode, setFolderHover,
    setLeftTab, setMultiSelection, setRefHover, setRefSel, setReportOpen, setSelConstraint, setSelectedId, setTab, setTreeHover, showFree,
    showWarning, sketchDraftNow, sketchHint, sketchPlaneLabel, sketchPrefs, sketchToolId, sketching, stNow, startDimEdit, startEditing,
    startNewSketch, ti, toggleDriven, toggleFree, toggleHideFeature, toggleSelectedConstruction, toggleShowConstraints, toolEntitiesRef,
    underlayActions, underlayTile, updatePrefs, ws,
    late: treeLate.current,
  });
  Object.assign(commandsLate.current, { showAssembly });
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
  Object.assign(appStateLate.current, { closeMeshPanel, saveMeshes, setBearingWiz, setBikeWiz, setFrameWiz, setImpWiz, setKnurlWiz, setPropWiz, setScrewWiz, setSk3dWiz, setWasherWiz });
  Object.assign(commandsLate.current, { holeFacesOfFeature, openFasten, openPropeller, openImpeller, openKnurl, openScrew, openWasher, fastenable, openTeardrop, openHeatSetSeat, openSpring, openCase, openPlugins, onPluginPick, openTray, openFastener, openBearing, openBike, openBikeFrame, openFrame, openSketch3d, openCutList });
  Object.assign(treeLate.current, { openPlugins, toggleMeshShown, openMesh, openKnurlEdit });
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
  const {
    editingNow, editor, editorCard, editorProblems, leftBody,
  } = useEditorView({
    applyMaterial, bearingEditor, bearingWiz, beforeRef, bikeEditor, bikeWiz, caseEditor, caseWiz, closeMaterial, cornerHolesEdit,
    cornerSelRef, diagFixes, doc, draft, draftRef, editComponent, editShapes, editingFeature, editingId, editingIdRef, editingMaterial,
    editorGone, fastenEditor, fastenWiz, fastenerEditor, fastenerWiz, fieldNow, frameEditor, frameWiz, gearRec, groupFaces, handleInject,
    helixCircle, hid, holeEntry, holeFix, holeLinked, holeWallLength, hwOpts, impWiz, impellerEditor, isNewHelixNow, knurlEditor, knurlWiz,
    lightRef, meshEditor, meshRec, meshSolid, meshWiz, neutralHint, onCancel, onConfirm, onDraft, onGearConfirm, onGearDraft, openCard,
    phone, pickQueueRef, picked, pickingPath, pluginEditor, pluginWiz, previewDiag, previewHint, previewIsChecking, problemPoke,
    propEditor, propWiz, refWorld, screwEditor, screwWiz, selectFailed, setHw, setPicked, setPickingPath, setTreeHover, sk3dEditor,
    sk3dWiz, springEditor, springWiz, thinActions, threadCyl, threadExtent, threadInternal, trayEditor, trayWiz, tree, useMatColour,
    washerEditor, washerWiz,
  });
  const {
    bodiesPanel, bodyRows, catalog, catalogPanel, chatPanel, inspector, libraryActions, scriptPanel, setBodyField, setHiddenBodies,
    showCatalog, showChat, showScript, showVariables, variablesPanel, viewOnlyImp,
  } = usePanels({
    codeMode, doc, edit, feature, guarded, leftTab, load, navPrefs, openBearing, openCase, openFastener, openKnurl, openPropeller,
    openScrew, openSpring, openTray, openWasher, redraw, revealLeft, scriptHostFor, selectedId, setCodeMode, setLeftTab, settleSketch,
  });
  Object.assign(commandsLate.current, { showCatalog, catalog, showVariables, showScript });
  Object.assign(viewsLate.current, { setBodyField, setHiddenBodies });
  const {
    autoUpdate, changeAutoUpdate, drawerEl, emptyPart1, fileIds, lay, left, phoneBar, phoneCats, problemsCtx, propsBody, refPlane,
    ribbonCommands, ribbonLayout, right, rightMode, sketchCommands, tabStrip, tabsInTop, toggleAlerts,
  } = useShellLayout({
    addTab, anyDirty, anyDirtyRef, bearingWiz, bikeWiz, blankPart, bodiesPanel, bodyRows, cancelSketch, caseWiz, catalogPanel, chatPanel,
    check, closeTab, codeMode, commands, confirmSketch, constructionMode, doc, docList, drawerTab, drawingOpen, dropFilesRef, editingId,
    editingNow, editor, editorCard, editorProblems, entries, failures, fastenWiz, fastenerWiz, feature, frameWiz, fullyDefineNow, gotoStep,
    guard, guardedAll, histFilter, holeSketchRef, impWiz, infoEntries, inspect, inspector, installEv, isDirty, kindDlg, knurlWiz, leftBody,
    leftTab, load, lookNormal, markClean, markMode, meshDlg, meshPick, meshSolid, meshWiz, navPrefs, neutralHint, outliner, phone,
    planePick, pluginRegistry, pluginWiz, previewIsChecking, problemPoke, propWiz, records, redefinePlaneRef, redraw, refHover, refSel,
    repairImport, reportOpen, screwWiz, scriptPanel, selectFailed, selectTool, selectedFace, setAlertsOpen, setCodeMode,
    setConstructionMode, setDocList, setDragging, setDrawerTab, setDrawingOpen, setHistFilter, setImportReport, setInstallEv, setLeftTab,
    setPalette, setPlanePick, setReportOpen, setSettings, setSheet, setSheetSnap, setSketchPrefs, setTab, setUpdate, settings, sheet,
    sheetUi, showFree, sk3dWiz, sketchCommandsRef, sketchControls, sketchPrefs, sketchToolId, sketching, springWiz, startNewSketch,
    startRedefinePlane, switchTab, tab, tabDirty, ti, toggleDrawer, toggleFree, toggleSheet, toggleShowConstraints, trayWiz, tree, update,
    updateWatch, variablesPanel, viewOnlyImp, warnEntries, warnList, washerWiz, ws,
  });


  return (
    <VarsContext.Provider value={scopeOf(doc)}><MakeVarContext.Provider value={appMakeVar}>
    <ProblemsContext.Provider value={problemsCtx}>
    <div id="app" style={layoutStyle(ws)} data-layout={layout.value} data-narrow={narrowTablet.value ? '1' : undefined} data-sketching={sketching ? '1' : undefined} data-tray={phone && tray ? '1' : undefined} data-ribbon={ws.ribbon} data-left={ws.leftPanel} data-code={codeMode !== 'tab' && !phone ? codeMode : undefined} data-right={rightMode} data-drawer={ws.drawerOpen} data-rail={ws.toolRail} data-lcol={ws.leftCollapsed} data-railmode={railKind} data-nav={sideHidden ? 'hidden' : 'open'}>
      <TopBar {...{
        anyDirty, codeMode, commands, doc, drawingOpen, exportChord, exportOpen, exportQuality, exportRefMeshes, exportVisible, fileIds, guardedAll,
        installEv, isDirty, lay, left, phone, phoneBar, ribbonCommands, ribbonLayout, scriptPanel, setDrawingOpen, setExportChord, setExportOpen,
        setExportQuality, setExportRefMeshes, setExportVisible, setInstallEv, setPalette, setSettings, setTab, setUpdate, showChat, showToolsHandle,
        sideHidden, sketching, tab, tabStrip, tabsInTop, ti, toggleLeftPanel, update, ws,
      }} />
      <ViewportArea {...{
        addUnderlay, an, annotItems, appearance, applyDraft, autoPick, bodyNameOf, boxOn, boxRect, calib, calibrateApply, changeGroundSpacing,
        changeUnderlay, checkEquation, chooseAutoPick, chrome, commands, compAppearances, conTip, conTipOver, coordBox, defineParam, dimEdit,
        dimEditEvent, dimMenu, dimTabKey, doc, dragDim, dropDim, editingFeature, editingId, editingNow, editor, editorCard, editorCardLeft,
        editorGone, emptyPart1, entityFieldEvent, entityOut, eqResultRef, fhData, fhOn, fhOpen, fieldEvent, fieldSeed, finishEditingPart, flipDim,
        groundSpacing, handles, hid, holeCorner, holeSketchRef, host, hotConstraint, hoverConstraint, hoverFocusTimer, hoverRef, hoverTip, inspect,
        lastPosRef, lay, left, lk, mateMenu, offsetFace, offsetVal, ortho, partName, phone, phoneOrTablet, pickingPath, placeConTip,
        placeCornerHolesInSketch, placeTyped, planePick, quickText, railKind, redefinePlaneRef, redraw, refPlane, refSel, reportOpen, rev, right,
        rightMode, runDimMenu, runMateMenu, runTool, selComp, selConstraint, selIcons, selectConstraintTargets, selectEntity, selectTool,
        selectedEquation, selectedFace, selectedPlaneFeature, selectedText, setBodyField, setCalib, setConTip, setCoordBox, setDimMenu, setFilter,
        setHotConstraint, setMateMenu, setMode, setOffsetFace, setOffsetVal, setPlanePick, setRefHover, setReportOpen, setSelConstraint,
        setUnderlayOpen, sketchAtOffset, sketchBar, sketchDraftNow, sketchHint, sketchPrefs, sketchToolId, sketchToolRef, sketching, stNow,
        startDimEdit, startEditing, startNewSketch, subdEdit, tab, textEdit, textPickKindRef, textPickRef, ti, toggleBox, toggleDriven,
        toggleProjection, toolOut, toolStateRef, tri, ulNow, underlayOpen, updatePrefs, useMatColour, viewRail, viewTick, writeUnderlays, ws,
      }} />
      <WorkspaceDialogs {...{
        addTeardrop, alertsOpen, answerKnurl, autoUpdate, catalog, changeAutoUpdate, changeExport, changeMass, changeNav, changePie, check,
        chooseEmbed, chooseKnurl, chrome, commands, commandsRef, commitMeshImport, confirmSketch, doc, dragging, drawerEl, drawingOpen,
        editingFeature, editingNow, editorGone, embedMode, embedNow, embedOpt, entityOut, exportPrefs, facts, failures, fileIds, finishSave, guard,
        guardSave, guarded, helpContext, hoverLabel, hubOpen, iconSet, importReport, importSkpBytes, importSkpMesh, importStepFeature,
        importStepText, isDirty, kindDlg, knurlAsk, knurlFail, lastStep, left, libraryActions, load, massPrefs, meshDlg, meshPick, moveDelta,
        moveDlg, multiSelRef, navH, navPrefs, onPreviewResult, openBearing, openDrawer, openRecent, openRecognised, openScrew, palette, phone,
        phoneCat, phoneCats, phoneOrTablet, pickMtlForDialog, piePrefs, printPlateDlg, propsBody, pyNotes, recogOpen, recoverOpen, redraw, renderDlg,
        reportOpen, reportSnap, restore, restoreSession, ribbonCommands, ribbonLayout, right, rightMode, rows, runRecognise, samples, saveAsOpen,
        saveThumbs, selText, selectConstraintTargets, setAlertsOpen, setDrawerTab, setDrawingOpen, setGuard, setGuardSave, setHubOpen,
        setIconSetState, setImportReport, setKindDlg, setMeshDlg, setMoveDlg, setPalette, setPhoneCat, setPluginTick, setPrintPlateDlg, setPyNotes,
        setRecogOpen, setRecoverOpen, setRenderDlg, setReportOpen, setReportSnap, setRestore, setSamples, setSaveAsOpen, setSettings, setSheet,
        setSheetSnap, setShortcutSheet, setSketchPrefs, setTab, setTeardrop, setTheme, setTray, setTriPrefs, settings, sheet, sheetSnap, sheetUi,
        shortcutSheet, showNotices, sketchCommands, sketchControls, sketchDraftNow, sketchKeyRef, sketchOnMeshPlane, sketchPrefs, sketchUndoRef,
        sketching, stNow, stopMeshPick, stored, tab, teardrop, theme, toggleAlerts, toggleDrawer, toggleSheet, tray, triPrefs, updatePrefs,
        updateWatch, warnEntries, withViewUp, ws,
      }} />
    </div>
    </ProblemsContext.Provider>
    </MakeVarContext.Provider></VarsContext.Provider>
  );
}

render(<PanelBoundary name="app"><App /></PanelBoundary>, document.getElementById('root')!);
registerServiceWorker(layout.value !== 'desktop');   // a phone or tablet leaves the kernel wasm out of the install
